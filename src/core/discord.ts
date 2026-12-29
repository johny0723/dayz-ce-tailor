import { readFile } from 'node:fs/promises';
import { assertNoLink } from './paths';
import type { DeploymentJournal } from './deployment';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import type { ProjectState, ScheduleWindow } from './model';
import { recordEvent,type RotationEvent } from './activity';

const directory=path.join(process.env.LOCALAPPDATA || os.homedir(),'CE-Tailor','Discord');
const file=path.join(directory,'reports.sqlite');
const key=(project:string)=>createHash('sha256').update(path.resolve(project).toLowerCase()).digest('hex');
type Plan=Pick<ProjectState,'name'|'schedule'> & {sets:{id:string,name:string}[]};
type Channel={baseline:Plan,revision:number,credential:string,attachments?:boolean,deploy:boolean,plans:boolean,paused:boolean,failure?:string,last?:string,since:string,target:string,workspace:string};
type Job={revision:string,id:number,kind:string,mission:string,body:string,attempts:number,lease:string};

function transaction<T>(work:(db:DatabaseSync)=>T){
  mkdirSync(directory,{recursive:true});
  const db=new DatabaseSync(file);
  try{
    db.exec('PRAGMA busy_timeout=3000; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS channels(mission TEXT PRIMARY KEY,data TEXT); CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY,mission TEXT,kind TEXT,revision TEXT,body TEXT,due INTEGER DEFAULT 0,attempts INTEGER DEFAULT 0,lease TEXT,held INTEGER DEFAULT 0, UNIQUE(mission,kind,revision))');
    // Older versions queued every click even when credential retrieval failed.
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='one_pending_test'").get()){
      db.exec("UPDATE jobs SET body=NULL WHERE kind='test' AND body IS NOT NULL; CREATE UNIQUE INDEX one_pending_test ON jobs(mission) WHERE kind='test' AND body IS NOT NULL");
    }
    db.exec('CREATE TABLE IF NOT EXISTS attachments(job INTEGER PRIMARY KEY,cycle TEXT,workspace TEXT)');
    const result=work(db);
    db.exec('COMMIT');
    return result;
  }finally{db.close();}
}
function channel(db:DatabaseSync,id:string):Channel|undefined{
  const row=db.prepare('SELECT data FROM channels WHERE mission=?').get(id);
  if(row)return JSON.parse(String(row.data));
}
function save(db:DatabaseSync,id:string,c:Channel){
  db.prepare('INSERT OR REPLACE INTO channels VALUES (?,?)').run(id,JSON.stringify(c));
}
function clean(name:string){
  return name.replace(/(?:https?:\/\/|[a-z]:[\\/]|\\\\|\/)\S*/gi,'…').replace(/[\r\n]/g,' ').slice(0,160);
}
function enqueue(db:DatabaseSync,id:string,kind:string,revision:string,body:string){
  return db.prepare('INSERT OR IGNORE INTO jobs(mission,kind,revision,body) VALUES(?,?,?,?)').run(id,kind,revision,body);
}
export function changes(before:Plan,after:Plan){
  const lines:string[]=[];
  const name=(p:Plan,id?:string)=>clean(p.sets.find(s=>s.id===id)?.name??'brak');
  const diff=(label:string,a:string,b:string)=>lines.push(label+' '+a+' → '+b);
  const a=before.schedule,b=after.schedule;
  if(a.timezone!==b.timezone)diff('Strefa',a.timezone,b.timezone);
  if(a.fallback!==b.fallback)diff('Zestaw domyślny',name(before,a.fallback),name(after,b.fallback));
  function describe(p:Plan,w:ScheduleWindow){
    const days=[...w.days].sort().map(d=>['nd','pon','wt','śr','czw','pt','sob'][d]);
    return [name(p,w.setId),days.join(', '),w.start+'–'+w.end,'priorytet '+w.priority,w.dateFrom??'…',w.dateTo??'…'].join(' · ');
  }
  for(const w of b.windows){
    const old=a.windows.find(v=>v.id===w.id);
    if(!old)lines.push('Dodano '+describe(after,w));
    else if(old.setId!==w.setId || describe({...before,sets:after.sets},old)!==describe(after,w))
      diff('Okno',describe(before,old),describe(after,w));
  }
  for(const w of a.windows)if(!b.windows.some(v=>v.id===w.id))lines.push('Usunięto '+describe(before,w));
  const common=(x:typeof a,y:typeof b)=>x.windows.map(w=>w.id).filter(id=>y.windows.some(w=>w.id===id));
  if(JSON.stringify(common(a,b))!==JSON.stringify(common(b,a)))lines.push('Zmieniono kolejność okien');
  return lines;
}
export function recordPlan(project:string,revision:number,state:ProjectState){
  try{
    if(!existsSync(file))return;
    const id=key(project);
    transaction(db=>{
      const c=channel(db,id);
      if(!c||revision<=c.revision)return;
      const lines=changes(c.baseline,state);
      if(lines.length&&c.plans){
        let body='📅 **Zmieniono plan rotacji**\n🗺️ Misja: **'+clean(state.name)+'** · rewizja '+revision+'\n🕒 Strefa: '+state.schedule.timezone+'\n';
        for(const [i,line] of lines.entries()){
          if(body.length+line.length>1830){body+='\nPominięte zmiany: '+(lines.length-i);break;}
          body+='\n'+line;
        }
        enqueue(db,id,'plan',String(revision),body+'\n✅ Plan zapisany.');
      }
      c.revision=revision;
      c.baseline={name:state.name,schedule:state.schedule,sets:state.sets.map(({id,name})=>({id,name}))};
      save(db,id,c);
    });
  }catch{console.error('Discord: błąd kolejki planu');}
}
export function recordDeployment(project:string,event:RotationEvent){
  recordBatch(project,[event]);
}
export function recordBatch(project:string,events:RotationEvent[]){
  try{
    if(!existsSync(file))return;
    const id=key(project);
    transaction(db=>{
      const c=channel(db,id);
      if(!c?.deploy)return;
      for(const event of events){
        if(event.kind!=='manual'&&event.kind!=='scheduled')continue;
        const release=event.release;
        if(!release||!event.setName||event.at<c.since||path.resolve(event.target).toLowerCase()!==c.target)continue;
        const time=Math.floor(Date.parse(event.at)/1000);
        const message=[
          '✅ **Zaktualizowano pliki CE** (misja: **'+clean(c.baseline.name)+'**)',
          '📦 Zestaw: **'+clean(event.setName)+'**',
          '🕒 Czas zapisu: '+(Number.isFinite(time)?'<t:'+time+':f>':'brak danych'),

        ];
        const inserted=enqueue(db,id,'xml',release,message.join('\n'));
        if(inserted.changes&&c.attachments&&event.cycle)
          db.prepare('INSERT INTO attachments VALUES(?,?,?)').run(inserted.lastInsertRowid,event.cycle,c.workspace);
      }
    });
  }catch{console.error('Discord: błąd kolejki XML');}
}

function vault(account:string,url?:string):Promise<string>{
  const script='$ErrorActionPreference="Stop"; $v=[Windows.Security.Credentials.PasswordVault]::new(); '+(url?
    '$v.Add([Windows.Security.Credentials.PasswordCredential]::new("CE-Tailor","'+account+'",[Console]::ReadLine()))':
    '$p=$v.Retrieve("CE-Tailor","'+account+'");$p.RetrievePassword();$p.Password');
  return new Promise((resolve,reject)=>{
    const child=execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command','[Windows.Security.Credentials.PasswordVault,Windows.Security.Credentials,ContentType=WindowsRuntime] | Out-Null;[Windows.Security.Credentials.PasswordCredential,Windows.Security.Credentials,ContentType=WindowsRuntime] | Out-Null; '+script],{windowsHide:true,timeout:10000},(error,out)=>error?reject(Error('Błąd magazynu Windows')):resolve(out.trim()));
    child.stdin?.on('error',()=>{});
    child.stdin?.end(url?url+'\n':undefined);
  });
}
export function valid(url:string){
  return /^https:\/\/discord\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+$/.test(url)&&!/\s/.test(url);
}
export async function configure(project:string,target:string,workspace:string,action:string,url=''){
  const id=key(project);
  if(action==='connect'){
    if(!valid(url))throw Error('Nieprawidłowy webhook Discord');
    const credential=randomUUID();
    await vault(credential,url);
    const db=new DatabaseSync(path.join(project,'project.sqlite'),{readOnly:true});
    try{
      const meta=(k:string)=>db.prepare('SELECT value FROM metadata WHERE key=?').get(k)?.value;
      const state:ProjectState=JSON.parse(String(meta('state')));
      transaction(local=>{
        const old=channel(local,id);
        local.prepare('UPDATE jobs SET body=NULL WHERE mission=? AND body IS NOT NULL').run(id);
        save(local,id,{credential,target:path.resolve(target).toLowerCase(),workspace,revision:Number(meta('revision')??0),baseline:{name:state.name,schedule:state.schedule,sets:state.sets.map(({id,name})=>({id,name}))},attachments:old?.attachments??false,plans:old?.plans??true,deploy:old?.deploy??false,since:new Date().toISOString(),paused:false});
      });
    }finally{db.close();}
  }
  if(action==='status'&&!existsSync(file))return;
  const result=transaction(db=>{
    const c=channel(db,id);
    if(!c)return;
    if(action==='attachments')c.attachments=!c.attachments;
    if(action==='plans')c.plans=!c.plans;
    if(action==='deploy'){c.deploy=!c.deploy;c.since=new Date().toISOString();}
    db.prepare('UPDATE jobs SET body=NULL WHERE mission=? AND body IS NOT NULL AND held=1').run(id);
    if(action==='test'&&!c.paused&&!db.prepare("SELECT id FROM jobs WHERE mission=? AND kind='test' AND body IS NOT NULL").get(id)){

      enqueue(db,id,'test',randomUUID(),'✅ **Test powiadomień Discord**\n🗺️ Misja: **'+clean(c.baseline.name)+'**');
    }


    if(action==='retry')db.prepare('UPDATE jobs SET attempts=0,due=0 WHERE mission=? AND attempts>=5').run(id);
    if(action!=='status')save(db,id,c);
    const count=(condition:string)=>Number(db.prepare('SELECT count(*) n FROM jobs WHERE mission=? AND body IS NOT NULL AND '+condition).get(id)?.n);
    return {attachments:!!c.attachments,plans:c.plans,deploy:c.deploy,last:c.last,paused:c.paused,failure:c.failure,failed:count('attempts>=5'),pending:count('1')};
  });
  if(result&&action==='test')await recordEvent({workspace,target},{kind:'discord',message:result.paused?'Discord · wysyłka wstrzymana':'Discord · zlecono test'});
  return result;
}
async function xmlFiles(workspace:string,cycle:string,release:string){
  const digest=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex');
  const journalPath=path.join(workspace,'cycles',digest(cycle)+'.json');
  await assertNoLink(journalPath);
  const journal:DeploymentJournal=JSON.parse(await readFile(journalPath,'utf8'));
  if(journal.status!=='committed'||journal.cycle!==cycle||journal.release!==release||
    digest(JSON.stringify(Object.entries(journal.files).sort()))!==release)throw Error();
  const files:File[]=[];
  let size=0;
  for(const change of journal.changes){
    if(!/\.xml$/i.test(change.path))continue;
    if(!/^[a-f0-9]{64}$/.test(change.after)||journal.files[change.path]!==change.after)throw Error();
    const source=path.join(workspace,'objects',change.after);
    await assertNoLink(source);
    const bytes=await readFile(source);
    if(digest(bytes)!==change.after)throw Error();
    size+=bytes.length;
    if(size>9*1024*1024||files.length>=10)throw Error();
    files.push(new File([new Uint8Array(bytes)],(files.length+1)+'-'+path.basename(change.path),{type:'application/xml'}));
  }
  return files;
}
export async function deliver(request=fetch,read=vault){
  if(!existsSync(file))return;
  const lease=randomUUID();
  const job=transaction(db=>{
    const row=db.prepare("UPDATE jobs SET lease=?,due=? WHERE id=(SELECT j.id FROM jobs j JOIN channels c ON j.mission=c.mission WHERE body IS NOT NULL AND held=0 AND due<=? AND json_extract(data,'$.paused')=0 AND NOT EXISTS(SELECT 1 FROM jobs p WHERE p.mission=j.mission AND p.body IS NOT NULL AND p.held=0 AND p.id<j.id) ORDER BY id LIMIT 1) RETURNING *").get(lease,Date.now()+45000,Date.now()) as unknown as Job;
    if(row)return {...row,channel:channel(db,row.mission)!,attachment:db.prepare('SELECT cycle,workspace FROM attachments WHERE job=?').get(row.id)};
  });
  if(!job)return;
  let failure='Błąd odczytu webhooka z magazynu Windows';
  let status=0,delay=Math.min(3600000,5000*2**job.attempts);
  try{
    const url=await read(job.channel.credential);
    if(!valid(url))throw Error();
    let content=job.body.slice(0,1900);
    const files:File[]=[];
    if(job.attachment&&job.channel.attachments){
      try{
        files.push(...await xmlFiles(String(job.attachment.workspace),String(job.attachment.cycle),job.revision));
        if(!files.length)content+='\nBrak zmienionych plików XML.';
      }catch{content+='\n⚠️ Załączniki XML niedostępne lub przekraczają limit.';}
    }
    const payload=JSON.stringify({content,allowed_mentions:{parse:[]}});
    const form=new FormData();
    form.set('payload_json',payload);
    files.forEach((file,i)=>form.set('files['+i+']',file));
    failure='Błąd połączenia z Discordem';
    const response=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:files.length?undefined:{'Content-Type':'application/json'},body:files.length?form:payload});
    status=response.status;
    failure='Discord HTTP '+status;
    if(status===429)delay=1000*(Number(response.headers.get('retry-after')??(await response.json()).retry_after)||5);
    else await response.body?.cancel();
  }catch{ /* Never expose request diagnostics! */ }
  const outcome=transaction(db=>{
    const c=channel(db,job.mission)!;
    if(c.credential!==job.channel.credential)return;
    const ok=status>=200&&status<300;
    if(!db.prepare('UPDATE jobs SET body=?,attempts=attempts+1,due=?,lease=NULL WHERE id=? AND lease=?').run(ok?null:job.body,Date.now()+delay,job.id,lease).changes)return;
    c.failure=ok?undefined:failure;
    if(ok)c.last=new Date().toISOString();
    if([401,403,404].includes(status))c.paused=true;
    save(db,job.mission,c);
    const label=job.kind==='test'?'Test':job.kind==='xml'?'Zapis XML':'Zmiana planu';
    const result=ok?'wysłano':failure+(c.paused?' · wysyłka wstrzymana':' · ponowienie za '+Math.ceil(delay/1000)+' s');
    return {workspace:c.workspace,target:c.target,message:'Discord · '+label+' · '+result};
  });
  if(outcome)await recordEvent(outcome,{kind:'discord',message:outcome.message});
}
export function startSender(){
  const sender=typeof __dirname==='string'?path.join(__dirname,'sender.cjs'):path.resolve('dist/main/sender.cjs');
  if(!existsSync(sender))return;
  const child=spawn(process.execPath,['-e',"require(process.argv[1])",sender],{cwd:os.tmpdir(),env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},windowsHide:true,stdio:['pipe','ignore','ignore']});
  child.on('error',()=>{});
  child.unref();
  (child.stdin as import('node:net').Socket)?.unref();
}
