import type {LootSpawnerState,MissionReport,Origin} from './model';
import {children,type XmlNode} from './xml';

/** Ordinary loot depends on the system Loot event, independently of its nominal value. */
export function lootSpawnerState(report:MissionReport,trees:Map<string,XmlNode>):LootSpawnerState {
  const sources=report.sources.filter(source=>source.kind==='events'&&source.status!=='inactive');
  const complete=sources.some(source=>(source.logicalPath??source.path).toLowerCase()==='db/events.xml'&&source.status==='active'&&trees.get(source.path)?.name==='events');
  const candidates:{node:XmlNode;origin:Origin}[]=[];
  let unknown=!complete;
  for(const source of sources){
    const root=trees.get(source.path);
    if(source.status!=='active'||root?.name!=='events'){unknown=true;continue;}
    for(const node of children(root,'event')){
      if(node.attrs.name?.toLowerCase()!=='loot')continue;
      if(node.attrs.name!=='Loot')unknown=true;
      candidates.push({node,origin:{path:source.path,line:node.line}});
    }
  }
  const origins=candidates.map(candidate=>candidate.origin);
  if(candidates.length>1)return {state:'ambiguous',origins};
  if(unknown)return {state:'unknown',origins};
  if(!candidates.length)return {state:'missing',origins:sources.filter(source=>(source.logicalPath??source.path).toLowerCase()==='db/events.xml').map(source=>({path:source.path,line:1}))};
  const active=children(candidates[0].node,'active');
  if(active.length!==1||!['0','1'].includes(active[0].text.trim()))return {state:'unknown',origins};
  return {state:active[0].text.trim()==='1'?'active':'inactive',origins};
}
