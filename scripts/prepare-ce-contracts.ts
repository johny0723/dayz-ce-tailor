import { mkdir,readFile,writeFile,lstat } from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import { importMission } from '../src/core/importer';
import { isWithin,assertSeparate } from '../src/core/paths';
import { parseXml,decodeXml,children } from '../src/core/xml';
import type {GroupPrototype,GroupInstance} from '../src/core/model';

const [input,target] = process.argv.slice(2);
if (!input || !target || !isWithin(path.resolve('.artifacts'),path.resolve(target))) throw new Error('Wskaż dane CE i nową misję pod .artifacts/.');
await assertSeparate(input,target);
try { await lstat(target); throw new Error('Próba wymaga nowego katalogu misji.'); } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; }
const snapshot = await importMission(input);
const sourcePrototypes=parseXml(decodeXml(snapshot.files.get('mapgroupproto.xml')!).text);
const sourceEvents=parseXml(decodeXml(snapshot.files.get('db/events.xml')!).text);
const lootEvents=children(sourceEvents,'event').filter(event=>event.attrs.name==='Loot');
if(lootEvents.length!==1)throw new Error('Referencja wymaga jednego systemowego zdarzenia Loot.');
const eventText=decodeXml(snapshot.files.get('db/events.xml')!).text;
type Flags = { usage?: string[]; value?: string[]; tag?: string[]; category?: string[] };
const cases: {id:string;group:Flags;container?:Flags;item:Flags}[] = [
  {id:'usage-prototype',group:{usage:['Military']},item:{usage:['Military']}},
  {id:'usage-area',group:{usage:['Military']},item:{usage:['Farm']}},
  {id:'usage-disjoint',group:{usage:['Military']},item:{usage:['Police']}},
  {id:'usage-area-only',group:{},item:{usage:['Farm']}},
  {id:'usage-absent-item',group:{usage:['Military']},item:{}},
  {id:'usage-item-or',group:{usage:['Military']},item:{usage:['Police','Farm']}},
  {id:'value-prototype',group:{value:['Tier1']},item:{value:['Tier1']}},
  {id:'value-area',group:{value:['Tier1']},item:{value:['Tier2']}},
  {id:'value-disjoint',group:{value:['Tier1']},item:{value:['Tier4']}},
  {id:'value-area-only',group:{},item:{value:['Tier2']}},
  {id:'value-absent-item',group:{value:['Tier1']},item:{}},
  {id:'usage-container-prototype',group:{usage:['Military']},container:{usage:['Police']},item:{usage:['Military']}},
  {id:'usage-container',group:{usage:['Military']},container:{usage:['Police']},item:{usage:['Police']}},
  {id:'value-container-prototype',group:{value:['Tier1']},container:{value:['Tier3']},item:{value:['Tier1']}},
  {id:'value-container',group:{value:['Tier1']},container:{value:['Tier3']},item:{value:['Tier3']}},
  {id:'tag-match',group:{},container:{tag:['floor']},item:{tag:['floor']}},
  {id:'tag-disjoint',group:{},container:{tag:['floor']},item:{tag:['ground']}},
  {id:'tag-absent-item',group:{},container:{tag:['floor']},item:{}},
  {id:'category-disjoint',group:{},container:{category:['weapons']},item:{category:['tools']}},
  {id:'category-absent-item',group:{},item:{category:[]}},
  {id:'usage-and-value-match',group:{usage:['Military']},item:{usage:['Military'],value:['Tier2']}},
  {id:'usage-and-value-disjoint',group:{usage:['Military']},item:{usage:['Military'],value:['Tier4']}},
  {id:'control-custom-category',group:{usage:['Farm']},item:{usage:['Farm']}},
  {id:'control-vanilla-category',group:{usage:['Farm']},container:{category:['tools']},item:{usage:['Farm'],category:['tools']}},
];
const classNames=['Screwdriver','Wrench','Pliers','Hammer','Hacksaw','HandSaw','Pickaxe','Shovel','FieldShovel','CanOpener','KitchenKnife','HuntingKnife','SteakKnife','CombatKnife','StoneKnife','Hatchet','WoodAxe','FirefighterAxe','FangeKnife','CrudeMachete','Machete','Matchbox','Canteen','Crowbar'];
if (classNames.some(name=>!snapshot.report.types.some(t=>t.name.toLowerCase()===name.toLowerCase()))) throw new Error('Brak klasy testowej w referencyjnym types.');
const selected:{prototype:GroupPrototype;group:GroupInstance}[]=[];
for(const prototype of snapshot.geometry!.prototypes){
  const points=prototype.containers.flatMap(container=>container.points);
  if(points.length<3||points.slice(0,3).some(point=>Math.hypot(...point)>25))continue;
  const group=snapshot.report.groups.find(candidate=>candidate.name===prototype.name&&candidate.rotation&&selected.every(prior=>Math.hypot(prior.group.pos[0]-candidate.pos[0],prior.group.pos[2]-candidate.pos[2])>=150));
  if(group)selected.push({prototype,group});
  if(selected.length===cases.length)break;
}
if (selected.length!==cases.length) throw new Error('Za mało rzeczywistych prototypów.');
const flags=(value:Flags)=>Object.entries(value).flatMap(([kind,names])=>names!.map(name=>`<${kind} name="${name}"/>`)).join('');
const records=cases.map((entry,i)=>{
  const {prototype,group}=selected[i];
  const nativePrototype=children(sourcePrototypes,'group').find(node=>node.attrs.name===prototype.name)!;
  const pointAttributes=children(nativePrototype,'container').flatMap(container=>children(container,'point')).slice(0,3).map(point=>point.attrs);
  const baseline:Flags = entry.id.startsWith('usage') ? {} : {usage:['Military']};
  const uniqueCategory = 'atlas_case_'+i;
  const categoryProbe = entry.id==='category-absent-item' ? {tag:['atlasEmptyCategory']} : {};
  return {...entry,group:{...baseline,...entry.group},container:{category:[uniqueCategory],tag:['floor'],...entry.container,...categoryProbe},item:{...baseline,category:[uniqueCategory],...entry.item,...categoryProbe},className:classNames[i],prototype:prototype.name,position:group.pos,rotation:group.rotation,points:prototype.containers.flatMap(c=>c.points).slice(0,3),pointAttributes};
});
const xml=(body:string)=>Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n'+body+'\n');
const type=(record:typeof records[number],nominal=1)=>`<type name="${record.className}"><nominal>${nominal}</nominal><lifetime>3600</lifetime><restock>0</restock><min>0</min><quantmin>-1</quantmin><quantmax>-1</quantmax><cost>100</cost><flags count_in_cargo="0" count_in_hoarder="0" count_in_map="1" count_in_player="0" crafted="0" deloot="0"/>${flags({category:['tools'],...record.item})}</type>`;
const files=new Map<string,Buffer>();
for (const name of ['cfgeconomycore.xml','cfglimitsdefinition.xml','cfglimitsdefinitionuser.xml','cfgplayerspawnpoints.xml','cfggameplay.json']) {
  const bytes=snapshot.files.get(name);if(bytes)files.set(name,bytes);
}
const core=files.get('cfgeconomycore.xml')!.toString('utf8').replace('</economycore>','<ce folder="atlas"><file name="extra.xml" type="types"/></ce></economycore>');
files.set('cfgeconomycore.xml',Buffer.from(core));
files.set('cfglimitsdefinition.xml',Buffer.from(files.get('cfglimitsdefinition.xml')!.toString('utf8').replace('</categories>',records.map((_,i)=>`<category name="atlas_case_${i}"/>`).join('')+'</categories>').replace('</tags>','<tag name="atlasEmptyCategory"/></tags>')));
files.set('db/types.xml',xml('<types>'+records.map(record=>type(record)).join('')+type(records[0],13)+'</types>'));
files.set('atlas/extra.xml',xml('<types>'+type(records[1],37)+'</types>'));
files.set('mapgrouppos.xml',xml('<map>'+records.map(r=>`<group name="${r.prototype}" pos="${r.position.join(' ')}" rpy="${r.rotation!.join(' ')}" a="${90-r.rotation![2]}"/>`).join('')+'</map>'));
files.set('mapgroupproto.xml',xml('<prototype><defaults><default name="keepInvalidPoints" enabled="yes"/></defaults>'+records.map(r=>`<group name="${r.prototype}" lootmax="2">${flags(r.group)}<container name="lootFloor" lootmax="2">${flags({category:['tools'],...r.container})}${r.pointAttributes.map(p=>`<point pos="${p.pos}" range="2" height="3" flags="${p.flags}"/>`).join('')}</container></group>`).join('')+'</prototype>'));
for (const name of ['mapgroupdirt.xml','mapgroupcluster.xml']) files.set(name,xml('<map/>'));
for (const name of ['mapclusterproto.xml']) files.set(name,xml('<prototype/>'));
for (const [name,root] of Object.entries({'cfgspawnabletypes.xml':'spawnabletypes','cfgrandompresets.xml':'presets','cfgeventspawns.xml':'eventposdef','cfgeventgroups.xml':'eventgroupdef','cfgenvironment.xml':'environment'})) files.set(name,xml(`<${root}/>`));
files.set('db/events.xml',xml('<events>'+eventText.slice(lootEvents[0].start,lootEvents[0].end)+'</events>'));
files.set('db/economy.xml',xml('<economy><dynamic init="1" load="1" respawn="1" save="1"/><animals init="0" load="0" respawn="0" save="0"/><zombies init="0" load="0" respawn="0" save="0"/><vehicles init="0" load="0" respawn="0" save="0"/><randoms init="0" load="0" respawn="1" save="0"/><building init="1" load="1" respawn="0" save="1"/><player init="1" load="1" respawn="1" save="1"/></economy>'));
const globals=(snapshot.files.get('db/globals.xml')!.toString('utf8')).replace(/(<var name="IdleModeStartup"[^>]*value=")[^"]+/, '$10').replace(/(<var name="InitialSpawn"[^>]*value=")[^"]+/, '$10');
files.set('db/globals.xml',Buffer.from(globals));
// Keep native dimensions/bit widths; only paint the test copy uniformly.
const raster=Buffer.from(snapshot.files.get('areaflags.map')!);
const columns=raster.readUInt32LE(0),rows=raster.readUInt32LE(4),cells=columns*rows,usageBits=raster.readUInt32LE(16),usageBytes=cells*usageBits/8;
if(usageBits!==32||raster.readUInt32LE(20+usageBytes)!==8)throw new Error('Próba wymaga referencyjnego rastra 32/8-bit.');
const usageNames=childrenNames('usage'),valueNames=childrenNames('value');
function childrenNames(kind:string){const text=files.get('cfglimitsdefinition.xml')!.toString('utf8');const section=text.match(new RegExp(`<${kind}flags>([\\s\\S]*?)</${kind}flags>`))![1];return [...section.matchAll(new RegExp(`<${kind} name="([^"]+)"`,'g'))].map(m=>m[1]);}
const usageMask=2**usageNames.indexOf('Farm'),valueMask=2**valueNames.indexOf('Tier2');
for(let i=0;i<cells;i++)raster.writeUInt32LE(usageMask,20+i*4);raster.fill(valueMask,24+usageBytes);
files.set('areaflags.map',raster);
const probeId=randomUUID(),worldName=path.extname(target).slice(1);
if(!/^\w+$/.test(worldName))throw new Error('Nazwa misji musi kończyć się nazwą terenu.');
if(records.some(record=>record.points.some(point=>Math.hypot(...point)>25)))throw new Error('Punkt poza promieniem obserwacji testowej.');
const centers=records.map(record=>`Vector(${record.position.join(',')})`).join(',');
const observation=`array<vector> centers = {${centers}};
        array<string> classes = {${classNames.map(name=>JSON.stringify(name.toLowerCase())).join(',')}};
        array<Object> found = {};
        foreach (vector center : centers)
        {
            array<Object> objects = {};
            array<CargoBase> cargos = {};
            GetGame().GetObjectsAtPosition3D(center, 30, objects, cargos);
            foreach (Object candidate : objects)
            {
                string candidateType = candidate.GetType();
                candidateType.ToLower();
                if (classes.Find(candidateType) >= 0 && found.Find(candidate) < 0)
                    found.Insert(candidate);
            }
        }
        return found.Count();`;
const collector=(await readFile('tests/diag/CEAtlasSpawnProbe.c','utf8')).replace('ATLAS_PROBE_ID',probeId).replace(/\/\/ ATLAS_WORLD_OBSERVATION\r?\n\s*return -1;/,observation).replace('// ATLAS_AFTER_SPAWN','if (economy) economy.EconomyLog(EconomyLogCategories.MapComplete);');
if(collector.includes('ATLAS_WORLD_OBSERVATION'))throw new Error('Nie wstawiono obserwatora świata.');
files.set('init.c',Buffer.from(collector));
for (const [name,bytes] of files) {const destination=path.join(target,name);await mkdir(path.dirname(destination),{recursive:true});await writeFile(destination,bytes,{flag:'wx'});}
const missionSnapshot=(await importMission(target)).report.snapshot;
await writeFile(target+'.contract-input.json',JSON.stringify({version:5,probeId,worldName,missionSnapshot,controlledSimulation:true,minimumGroupSpacing:150,observationRadius:30,pointVolume:{range:2,height:3},sourceSnapshot:snapshot.report.snapshot,usageNames,valueNames,raster:{columns,rows,usageMask,valueMask},records},null,2),{flag:'wx'});
console.log(JSON.stringify({target,cases:cases.length,duplicateSameFile:records[0].className,duplicateAdditionalFile:records[1].className}));
