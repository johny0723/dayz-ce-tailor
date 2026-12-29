import {mkdir,readFile,writeFile,lstat} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {importMission} from '../src/core/importer';
import {assertSeparate,isWithin,relativePath} from '../src/core/paths';
const [input,target,overlay,selection]=process.argv.slice(2);
if(!input||!target||!isWithin(path.resolve('.artifacts'),path.resolve(target)))throw new Error('Wskaż referencję CE i nową misję pod .artifacts/.');
const worldName=path.extname(target).slice(1);if(!/^\w+$/.test(worldName))throw new Error('Nazwa misji musi kończyć się rozszerzeniem nazwy terenu.');
await assertSeparate(input,target);
try{await lstat(target);throw new Error('Wymagana świeża misja, bez poprzedniego storage.');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
if(!!overlay!==!!selection)throw new Error('Overlay wymaga listy plików oddzielonych przecinkiem.');
const snapshot=await importMission(input);
const omittedScripts=[...snapshot.files.keys()].filter(file=>file.toLowerCase().endsWith('.c'));
const files=new Map([...snapshot.files].filter(([file])=>!omittedScripts.includes(file))),replaced:string[]=[];
if(overlay&&selection){
  const replacement=await importMission(overlay);
  for(const entry of selection.split(',')){
    const file=relativePath(entry);
    if(!file.endsWith('.xml')&&file!=='areaflags.map')throw new Error('Overlay obejmuje tylko jawnie wybrane XML/raster.');
    const bytes=replacement.files.get(file);if(!bytes)throw new Error('Brak pliku overlay: '+file);
    files.set(file,bytes);replaced.push(file);
  }
}
const probeId=randomUUID();
files.set('init.c',Buffer.from((await readFile('tests/diag/CEAtlasSpawnProbe.c','utf8')).replace('ATLAS_PROBE_ID',probeId)));
for(const [file,bytes] of files){const destination=path.join(target,file);await mkdir(path.dirname(destination),{recursive:true});await writeFile(destination,bytes,{flag:'wx'});}
const mission=await importMission(target);
const manifest={version:1,probeId,worldName,sourceSnapshot:snapshot.report.snapshot,missionSnapshot:mission.report.snapshot,overlayFiles:replaced,omittedScripts,controlClass:'Crowbar',files:files.size};
await writeFile(target+'.spawn-input.json',JSON.stringify(manifest,null,2),{flag:'wx'});
console.log(JSON.stringify({target,...manifest}));
