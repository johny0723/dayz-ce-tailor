import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {importMission} from '../src/core/importer';
import {assessSpawnProbe} from '../src/core/engine-reference';
const [activeFile,inactiveFile,profiles,output]=process.argv.slice(2);
if(!activeFile||!inactiveFile||!profiles||!output)throw new Error('Wskaż manifest aktywnej i wyłączonej próby, profile i nowy fixture.');
const captures=[];
for(const [file,expected] of [[activeFile,'active'],[inactiveFile,'inactive']] as const){
  const manifest=JSON.parse(await readFile(file,'utf8'));
  const mission=await importMission(file.replace(/\.spawn-input\.json$/,''));
  if(manifest.missionSnapshot!==mission.report.snapshot||mission.report.lootSpawner?.state!==expected)throw new Error('Nieprawidłowe źródła pary kontrolnej.');
  let reference:ReturnType<typeof assessSpawnProbe>|undefined;
  for(let attempt=1;attempt<=3;attempt++){
    const prefix=path.join(profiles,'ce-atlas-spawn-'+manifest.probeId+'-'+attempt);
    let record;try{record=JSON.parse(await readFile(prefix+'.json','utf8'));}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')continue;throw error;}
    const candidate=assessSpawnProbe({...manifest,worldName:path.extname(file.slice(0,-'.spawn-input.json'.length)).slice(1)},record,record.CsvCopied?await readFile(prefix+'.csv'):undefined,attempt);
    if(candidate.spawnAnalyzeStarted&&candidate.csvCopied&&candidate.control){reference=candidate;break;}
  }
  if(!reference||expected==='active'&&!reference.passed||expected==='inactive'&&(reference.control!.Group!==0||reference.control!.Slot!==0||reference.control!.Point!==0))throw new Error('Nie potwierdzono oczekiwanej kontroli natywnej.');
  captures.push({state:expected,mission,manifest,reference});
}
const changedDataFiles=[...new Set(captures.flatMap(capture=>[...capture.mission.files.keys()]))].filter(file=>file!=='init.c'&&!captures[0].mission.files.get(file)?.equals(captures[1].mission.files.get(file)??Buffer.alloc(0))).sort();
if(changedDataFiles.length!==1||changedDataFiles[0]!=='db/events.xml'||captures[0].reference.engineVersion!==captures[1].reference.engineVersion)throw new Error('Para zmienia więcej niż wydarzenie Loot lub wersję silnika.');
const fixture={format:1,scope:'system Loot active flag, Crowbar, fresh isolated missions; no full spatial/filter validation',engineVersion:captures[0].reference.engineVersion,changedDataFiles,ignoredCollectorFiles:['init.c'],records:captures.map(capture=>({state:capture.state,missionSnapshot:capture.manifest.missionSnapshot,...capture.reference}))};
await mkdir(path.dirname(output),{recursive:true});await writeFile(output,JSON.stringify(fixture,null,2),{flag:'wx'});console.log(JSON.stringify({output,changedDataFiles,records:fixture.records.length}));
