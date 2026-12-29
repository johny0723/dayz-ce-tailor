import { readFile,mkdir,writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseSpawnAnalysis,assessSpawnProbe } from '../src/core/engine-reference';
import { importMission } from '../src/core/importer';
import { SpatialAnalyzer } from '../src/core/spatial';
const [inputFile,mission,csvFile,output,runLog] = process.argv.slice(2);
if (!inputFile||!mission||!csvFile||!output||!runLog) throw new Error('Wskaż kontrakty wejściowe, misję, spawn_analyze.csv, raport wynikowy i RPT tej próby.');
const input = JSON.parse(await readFile(inputFile,'utf8'));
const bytes=await readFile(csvFile),rows = parseSpawnAnalysis(bytes),snapshot = await importMission(mission),analyzer = new SpatialAnalyzer(snapshot);
let engineVersion:string|undefined,requestConfirmed=true,worldObservation:{before:number;after:number}|undefined;
if(input.version>=4){
  if(input.missionSnapshot!==snapshot.report.snapshot)throw new Error('Dane misji zmieniono po przygotowaniu próby.');
  const record=JSON.parse(await readFile(runLog,'utf8'));
  const assessment=assessSpawnProbe({probeId:input.probeId,controlClass:'Crowbar',worldName:input.worldName},record,bytes,record.Attempt);
  engineVersion=assessment.engineVersion;requestConfirmed=assessment.passed;
  if([true,1].includes(record.WorldObserved)&&Number.isSafeInteger(record.WorldItemsBefore)&&record.WorldItemsBefore>=0&&Number.isSafeInteger(record.WorldItemsAfter)&&record.WorldItemsAfter>=0)worldObservation={before:record.WorldItemsBefore,after:record.WorldItemsAfter};
}else engineVersion=/\[CEAtlasContracts\] SpawnAnalyze=true version=([\d.]+)/.exec(await readFile(runLog,'utf8'))?.[1];
if(!engineVersion)throw new Error('Brak potwierdzonej wersji i znacznika kolektora.');
const cases = input.records.map((record:{id:string;className:string;prototype:string})=>{
  const measurement = rows.find(row=>row.Class.toLowerCase()===record.className.toLowerCase());
  const types = snapshot.report.types.filter(type=>type.name.toLowerCase()===record.className.toLowerCase());
  if (!measurement) throw new Error(`Brak pomiaru ${record.className}.`);
  const group = snapshot.report.groups.find(group=>group.name===record.prototype);
  if (!group || !types.length) throw new Error('Niezgodna misja i kontrakty wejściowe.');
  const result = analyzer.analyze(types[0].id).matches.find(match=>match.groupId===group.id)!;
  return {id:record.id,className:measurement.Class,nominal:measurement.Nominal,total:measurement.Total,engineGroups:measurement.Group,engineContainers:measurement.Container,engineSlots:measurement.Slot,enginePoints:measurement.Point,model:result.status,modelPoints:result.points,modelCapacity:result.capacity,ambiguousDefinition:types.length!==1,reasons:result.reasons};
});
const controls=cases.filter((entry:{id:string})=>entry.id.startsWith('control-'));
const emptyWorld=!input.emptySimulation||!!worldObservation&&worldObservation.before===0;
const stableObservation=!input.controlledSimulation||!!worldObservation&&worldObservation.before===worldObservation.after&&worldObservation.before===rows.reduce((sum,row)=>sum+row.Total,0);
const spareCapacity=!input.controlledSimulation||cases.every((entry:{ambiguousDefinition:boolean;className:string})=>{const row=rows.find(row=>row.Class===entry.className)!;return entry.ambiguousDefinition||row.Total<=1&&(row.Group===0||row.SlotFree>0&&row.PointFree>0);});
const controlsPassed=requestConfirmed&&emptyWorld&&stableObservation&&spareCapacity&&controls.length===2&&controls.every((entry:{engineGroups:number;engineContainers:number;engineSlots:number;enginePoints:number})=>entry.engineGroups===1&&entry.engineContainers===1&&entry.engineSlots===2&&entry.enginePoints===3);
const result = {engineVersion,sourceSnapshot:input.sourceSnapshot,missionSnapshot:snapshot.report.snapshot,emptyWorld:input.emptySimulation?emptyWorld:undefined,observationScope:worldObservation?'Objects from test classes within the declared test-group observation radius; not a global occupation measurement':undefined,worldObservation,stableObservation,spareCapacity,controlsPassed,records:cases};
await mkdir(path.dirname(output),{recursive:true});await writeFile(output,JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
if (!controlsPassed) { console.error('Nie przeszły kontrole gotowości/pustego świata/rozmiaru; pomiar nie rozstrzyga filtrów.');process.exitCode=2; }
