import { recordDeployment, recordBatch } from './discord';
import { appendFile,mkdir,readFile,rename,stat } from 'node:fs/promises';
import path from 'node:path';
import { assertNoLink } from './paths';

export interface RotationEvent {
  at: string;
  kind: 'discord'|'start'|'stop'|'manual'|'scheduled'|'error'|'recovered'|'plan';
  message: string;
  cycle?: string;
  release?: string;
  setName?:string;
  target: string;
}

// The audit log is supplementary. A logging failure must never retry a committed draw.
export async function recordEvent(config:{workspace:string;target:string;project?:string},event:Omit<RotationEvent,'at'|'target'>) {
  try {
    await mkdir(config.workspace,{recursive:true});
    await assertNoLink(config.workspace);
    const file=path.join(config.workspace,'events.jsonl');
    try {
      await assertNoLink(file);
      if ((await stat(file)).size>1024*1024) await rename(file,file+'.1');
    } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; }
    const entry={...event,message:event.message.slice(0,2000),at:new Date().toISOString(),target:config.target};
    await appendFile(file,JSON.stringify(entry)+'\n');
    if(config.project && event.release)recordDeployment(config.project,entry);
  } catch (error) { console.error('Dziennik rotacji:',error); }
}

export async function recentEvents(workspace:string,limit=50):Promise<RotationEvent[]> {
  const events:RotationEvent[]=[];
  for (const name of ['events.jsonl','events.jsonl.1']) {
    const file=path.join(workspace,name);
    try {
      await assertNoLink(file);
      const lines=(await readFile(file,'utf8')).split('\n').reverse();
      for (const line of lines) {
        if (!line) continue;
        try {
          const event=JSON.parse(line);
          if (typeof event?.message==='string' && typeof event.at==='string' && typeof event.target==='string') events.push(event);
        } catch { /* Skip a partial line after an interrupted append. */ }
        if (events.length===limit) return events;
      }
    } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; }
  }
  return events;
}

export async function recoverReports(project:string,workspace:string){
  try{
    const events=await recentEvents(workspace,Infinity);
    recordBatch(project,events.reverse());
  }catch{console.error('Discord: błąd odczytu dziennika');}
}
