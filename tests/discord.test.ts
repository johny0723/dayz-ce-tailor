import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import type {ProjectState} from '../src/core/model';

test('Discord groups changes, persists throttling and leases a release once',async t=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'reports-'));
  const previous=process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA=dir;
  t.after(()=>{
    if(previous)process.env.LOCALAPPDATA=previous;
    else delete process.env.LOCALAPPDATA;
    db.close();
    rmSync(dir,{recursive:true});
  });
  const {configure,deliver,recordPlan,recordDeployment,valid}=await import('../src/core/discord');
  const url='https://discord.com/api/webhooks/123/fake_secret';
  assert(!valid(url+'?redirect'));
  await configure(dir,dir,dir,'init');
  const db=new DatabaseSync(path.join(dir,'CE-Tailor','Discord','reports.sqlite'));

  const id=createHash('sha256').update(dir.toLowerCase()).digest('hex');
  const baseline={name:'Misja',sets:[],schedule:{timezone:'UTC',windows:[]}};
  db.prepare('INSERT INTO channels VALUES(?,?)').run(id,JSON.stringify({baseline,workspace:dir,revision:0,plans:true,deploy:true,target:dir.toLowerCase(),since:'',credential:'fake',paused:false}));
  const state={...baseline,sets:[{name:'a'.repeat(3000),id:'s'}],schedule:{timezone:'UTC',fallback:'s',windows:Array.from({length:30},(_,i)=>({id:String(i),days:[2,1],setId:'s',priority:2,start:'10:00',end:'11:00'}))}} as unknown as ProjectState;
  recordPlan(dir,1,state);
  recordPlan(dir,2,state);
  const event={kind:'manual' as const,target:dir,at:new Date().toISOString(),release:'42',setName:'Las',message:''};
  recordDeployment(dir,event);
  recordDeployment(dir,event);
  assert.equal((await configure(dir,dir,dir,'status'))?.pending,2);
  const bodies:string[]=[];
  const read=async()=>url;
  const mock:typeof fetch=async (_,options)=>{
    const payload=JSON.parse(String(options?.body));
    assert.deepEqual(payload.allowed_mentions.parse,[]);
    bodies.push(payload.content);
    return new Response(null,{status:204});
  };
  await deliver(async()=>new Response(null,{status:429,headers:{'retry-after':'60'}}),read);
  await deliver(mock,read);
  assert.equal(bodies.length,0);
  db.exec('UPDATE jobs SET due=0');
  await Promise.all([deliver(mock,read),deliver(mock,read)]);
  assert.equal(bodies.length,1);
  assert.match(bodies[0],/Pominięte/);
  assert(bodies[0].length<=1900);
  assert(!bodies[0].includes('fake_secret'));
  await deliver(mock,read);
  assert.match(bodies[1],/Zaktualizowano pliki CE/);
  assert.match(bodies[1],/📦 Zestaw: \*\*Las\*\*/);
  assert.match(bodies[1],/<t:\d+:f>/);
  assert(!bodies[1].includes(event.release));
  assert.equal((await configure(dir,dir,dir,'status'))?.pending,0);
  await configure(dir,dir,dir,'attachments');
  const {mkdirSync,writeFileSync}=await import('node:fs');
  const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
  const xml='<types/>';
  const files={'types.xml':hash(xml)};
  const release=hash(JSON.stringify(Object.entries(files)));
  mkdirSync(path.join(dir,'cycles'));
  mkdirSync(path.join(dir,'objects'));
  writeFileSync(path.join(dir,'objects',hash(xml)),xml);
  writeFileSync(path.join(dir,'cycles',hash('cycle')+'.json'),JSON.stringify({
    cycle:'cycle',release,status:'committed',files,changes:[{path:'types.xml',after:hash(xml)}]
  }));
  recordDeployment(dir,{...event,cycle:'cycle',release});
  let attachment:unknown;
  await deliver(async(_,options)=>{
    attachment=options?.body;
    return new Response(null,{status:204});
  },read);
  assert(attachment instanceof FormData);
  assert.equal(await (attachment.get('files[0]') as File).text(),xml);
  await configure(dir,dir,dir,'test');
  await configure(dir,dir,dir,'test');
  assert.equal((await configure(dir,dir,dir,'status'))?.pending,1);
  await deliver(mock,async()=>{throw Error('fake_secret');});
  assert.match((await configure(dir,dir,dir,'status'))!.failure!,/magazynu Windows/);
  const {recentEvents}=await import('../src/core/activity');
  const log=await recentEvents(dir);
  assert(log.some(e=>e.message.includes('zlecono test')));
  assert(log.some(e=>e.message.includes('magazynu Windows')));
  assert(!JSON.stringify(log).includes('fake_secret'));
});
