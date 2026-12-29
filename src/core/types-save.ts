import { stat,mkdtemp,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Snapshot,ProjectState } from './model';
import { patchTypes,typesIndex,type Change } from './types-editor';
import { analyzeFiles,readInput } from './importer';
import { assertNoLink,relativePath } from './paths';
import { replace } from './runtime-types';
import { reconcileMission } from './refresh';

export async function saveTypes(snapshot:Snapshot,folder:string|undefined,state:ProjectState,changes:Change[]){
  if(!folder||!(await stat(folder)).isDirectory())throw Error('Otwórz folder misji');
  if(state.snapshot!==snapshot.report.snapshot)throw Error('Zmieniono projekt');
  const index=typesIndex(snapshot);
  const groups=new Map<string,Change[]>();
  const files=new Map(snapshot.files);
  const core=snapshot.report.sources.find(s=>s.kind==='core'&&s.scope!=='package')?.path;
  const linked=new Set(index.entries.filter(e=>e.active).map(e=>e.file));
  for(const change of changes){
    if(!index.files.includes(change.file)||change.copy&&!index.files.includes(change.copy.file))throw Error('Nieznany plik Types');
    const target=change.register?core:change.file;
    if(!target)throw Error('Brak cfgeconomycore.xml');
    if(change.register&&linked.has(change.file))throw Error('Plik już aktywny');
    if(change.register)linked.add(change.file);
    if(!groups.has(target))groups.set(target,[]);
    groups.get(target)!.push(change);
  }
  const sources=new Map(snapshot.report.sources.map(s=>[s.path,s]));
  const {files:live}=await readInput(folder);
  for(const [file,original] of files){
    if(sources.get(file)?.scope==='package')continue;
    if(!live.get(file)?.equals(original))throw Error('Zmieniono plik poza aplikacją: '+file);
    live.delete(file);
  }
  if(live.size)throw Error('Dodano pliki. Odśwież misję.');
  const changed:string[]=[];
  for(const [file,operations] of groups){
    let target=folder;
    for(const segment of relativePath(file).split('/')){
      target=path.join(target,segment);
      await assertNoLink(target);
    }
    const original=files.get(file)!;
    const result=patchTypes(original,operations,snapshot.files);
    if(!result.equals(original)){files.set(file,result);changed.push(file);}
  }
  const next=analyzeFiles(files,snapshot.report.name);
  for(const c of changes.filter(x=>x.register)){
    const source=next.report.sources.find(s=>s.path===c.file);
    if(source?.status!=='active'||source.kind!=='types')throw Error('Rejestracja nieaktywna: '+c.file);
  }
  const project=reconcileMission(snapshot,state,next);
  if(changed.length){
    const backup=await mkdtemp(path.join(tmpdir(),'tailor-types-'));
    await writeFile(path.join(backup,'files.json'),JSON.stringify(changed));
    for(const [i,file] of changed.entries())await writeFile(path.join(backup,i+'.xml'),snapshot.files.get(file)!);
    const written:string[]=[];
    try{
      for(const file of changed){
        await replace(path.join(folder,file),snapshot.files.get(file)!,files.get(file)!);
        written.push(file);
      }
    }catch(error){
      const failed:string[]=[];
      for(const file of written.reverse()){
        try{await replace(path.join(folder,file),files.get(file)!,snapshot.files.get(file)!);}
        catch{failed.push(file);}
      }
      throw Error(String(error)+' Kopie: '+backup+' '+failed.join(', '));
    }
  }
  return {snapshot:next,state:project};
}