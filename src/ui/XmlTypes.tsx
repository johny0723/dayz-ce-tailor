import { useState,useEffect,useMemo,useRef } from 'react';
import { flags,lists,numbers,type Entry,type Change,type typesIndex } from '../core/types-editor';
import type { VariantFamily, ProjectView } from '../core/model';
import './xml-types.css';
import { Icon,Tool,SettingsPopup,ProblemView,fieldIssues,type Issue } from './TypeTools';
import {configureRowPool,economyRows,changeRowValues} from '../core/economy-rows';
import {combineRotationRows} from '../core/rotation-workspace';
import {rowValues,rowPool} from '../core/economy-rows';
import {poolAllocations} from '../core/policies';
import type {EconomySet,VariantPool} from '../core/model';
import {FamilyBudget} from './FamilyBudget';
import './types-tools.css';

type Index=ReturnType<typeof typesIndex>;
const statusNames:Record<string,string>={Duplicate:'Duplikat',Override:'Nadpisanie',Unlinked:'Poza CE','⚠':'Ostrzeżenie'};
const describeStatus=(status:string)=>statusNames[status]??status;
const columnLabel=(k:string)=>k==='Sources'?'Pliki źródłowe':k==='Classname'?'Rodzina / klasa':k;
const columns=['Classname',...numbers,...lists,...flags,'Sources','Status'];
const presets:Record<string,string[]>={
  'Domyślne':numbers.slice(0,4),'Ekonomia':numbers.slice(0,5),Ilość:numbers.slice(5),
  'Miejsca spawnu':lists,'Flagi':flags,'Diagnostyka':['Sources','Status'],'Wszystkie':columns.slice(1)
};
const id=(e:Pick<Entry,'file'|'index'>)=>e.file+'#'+e.index;
const units={s:1,min:60,h:3600,d:86400};
const tips:Record<string,string>={
 nominal:'Docelowa liczebność',min:'Próg uzupełniania',lifetime:'Czas życia',restock:'Odstęp uzupełniania',
 cost:'Koszt CE',quantmin:'Minimalne wypełnienie (%)',quantmax:'Maksymalne wypełnienie (%)',
 category:'Kategoria',usage:'Przeznaczenie obszaru',value:'Wartości obszaru',tag:'Ograniczenia punktu'
};
['Licz w ładunku','Licz w skrytkach','Licz na mapie','Licz u graczy','Wytwarzany','Loot zdarzeń dynamicznych'].forEach((v,i)=>tips[flags[i]]=v);
function Numeric({field,value,onEdit}:{field:string;value:string;onEdit:(v:string)=>void}){
 const [unit,setUnit]=useState<keyof typeof units>('s');
 const [draft,setDraft]=useState<string>();
 const time=numbers.slice(2,4).includes(field);
 return <span className="value-unit"><input type="number" aria-label={field} step="any" value={draft??(value==null?'':+value/units[unit])} placeholder="—"
 onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
 onBlur={()=>{if(draft!==undefined&&draft!=='')onEdit(String(+draft*units[unit]));setDraft(undefined);}}/>
 {time&&<select aria-label={'Jednostka '+field} value={unit} onChange={e=>setUnit(e.target.value as keyof typeof units)}>{Object.keys(units).map(u=><option key={u}>{u}</option>)}</select>}</span>;
}
function Tick({mixed,checked,label,toggle}:{mixed:boolean;checked:boolean;label:string;toggle:(checked:boolean)=>void}){
 return <input type="checkbox" ref={el=>{if(el)el.indeterminate=mixed;}} aria-label={label} checked={checked} onChange={e=>toggle(e.target.checked)}/>;
}
function Limiter({field,value,options,onEdit,groups,variants,onToggle}:{variants?:Row[];onToggle:(option:string,enabled:boolean)=>void;groups:Record<string,string[]>;field:string;value:string;options:string[];onEdit:(v:string)=>void}){
 const sets=(variants?.map(r=>r.fields[field])??[value]).map(v=>new Set(v?.split('|').filter(Boolean)));
 const selected=[...new Set(sets.flatMap(items=>[...items]))];
 return <details className="limiter"><summary>{field} · {selected.join(', ')||'—'}</summary>
 {[...new Set([...selected,...options])].map(v=><label key={v} title={groups[field+':'+v.slice(5)]?.join(', ')}>
 <Tick label={field+' '+v} checked={sets.every(set=>set.has(v))} mixed={selected.includes(v)&&!sets.every(set=>set.has(v))} toggle={enabled=>{
   if(variants)onToggle(v,enabled);
   else onEdit((enabled?field===lists[0]?[v]:[...selected,v]:selected.filter(x=>x!==v)).join('|'));
 }}/>{v}{!options.includes(v)&&' ⚠'}</label>)}</details>;
}
const defaults={visible:presets.Domyślne,width:{} as Record<string,number>,pinned:[] as string[],panel:380};
function settings(){
 try{return {...defaults,...JSON.parse(localStorage.getItem('types.layout')??'{}')} as typeof defaults;}catch{return defaults;}
}
function groupEntries(data:Index,changes:Change[]){
 const byName=new Map<string,Entry[]>();
 const edits=new Map(changes.filter(c=>!c.register).map(c=>[id(c),c]));
 const linked=new Set(changes.filter(c=>c.register).map(c=>c.file));
 const additions:Entry[]=[];
 const originals=new Map(changes.some(c=>c.copy)?data.entries.map(e=>[id(e),e]):[]);
 for(const c of changes){
   if(!c.name||c.remove)continue;
   const template=c.copy?originals.get(id(c.copy)):undefined;
   additions.push({file:c.file,index:c.index,line:0,name:c.name,active:data.entries.some(e=>e.file===c.file&&e.active)||c.file.toLowerCase()==='db/types.xml',fields:{...template?.fields}});
 }
 for(const entry of [...data.entries,...additions]){
   const edit=edits.get(id(entry));
   if(edit?.remove)continue;
   const key=entry.name.toLowerCase();
   if(!byName.has(key))byName.set(key,[]);
   byName.get(key)!.push(edit||linked.has(entry.file)?{...entry,active:entry.active||linked.has(entry.file),fields:{...entry.fields,...edit?.fields}}:entry);
 }
 return [...byName.values()].map(sources=>{
   const active=sources.filter(e=>e.active);
   const fields:Record<string,string>={},owners:Record<string,Entry>={};
   const problems:string[]=[];
   const duplicate=new Set(sources.map(e=>e.file)).size<sources.length;
   if(duplicate)problems.push('Duplicate');
   if(active.length>1&&new Set(active.map(e=>e.file)).size>1)problems.push('Override');
   if(active.length<sources.length)problems.push('Unlinked');
   for(const e of active.length?active:[sources[0]]){
     Object.assign(fields,e.fields);
     for(const k of Object.keys(e.fields))owners[k]=e;
   }
   const issues=sources.flatMap(e=>fieldIssues(e.fields,data,e));
   if(active.length>1){
     for(const issue of fieldIssues(fields,data,active.at(-1)!)){
       if(!issues.some(x=>x.message===issue.message)){
         issues.push({...issue,entry:owners[issue.keys[0]]??issue.entry});
       }
     }
   }
   for(const issue of issues)problems.push(issue.kind);
   const name=sources[0].name;
   return {name,sources,fields,owners,duplicate,active,issues,problems,changed:sources.some(e=>edits.has(id(e))||linked.has(e.file)),
     cells:{...fields,Classname:name,Sources:sources.map(e=>e.file).join(', '),Status:problems.map(describeStatus).join(', ')} as Record<string,string>};
 });
}
type Row=ReturnType<typeof groupEntries>[number];
type TreeRow=Row & {children?:Row[]; parent?:string; mixed?:Set<string>};

function familyTree(rows:Row[],families:VariantFamily[]){
 const byName=new Map(rows.map(r=>[r.name.toLowerCase(),r]));
 const parents=new Map<string,TreeRow>();
 const conflicts=new Set<string>();
 const groups=new Map<string,TreeRow>();
 for(const family of families){
   const members=new Set(family.members.map(n=>n.toLowerCase()));
   const children=[...members].map(n=>byName.get(n)).filter((r):r is Row=>!!r);
   if(!children.length)continue;
   const name='family:'+family.id;
   const included=children.filter(c=>!family.excluded.some(n=>n.toLowerCase()===c.name.toLowerCase()));
   const fields:Record<string,string>={},cells:Record<string,string>={Classname:family.name};
   const mixed=new Set<string>();
   for(const k of columns.slice(1,-2)){
     if(k==='nominal'||k==='min'){
       if(included.every(c=>c.fields[k]!=null))fields[k]=cells[k]=String(included.reduce((sum,c)=>sum+Number(c.fields[k]),0));
       continue;
     }
     const first=included[0]?.fields[k];
     if(included.some(r=>r.fields[k]!==first)){
       mixed.add(k);
       cells[k]='Różne';
     }else if(first!==undefined)fields[k]=cells[k]=first;
   }
   const sources=children.flatMap(r=>r.sources);
   const problems=[...new Set(children.flatMap(r=>r.problems))];
   if(children.length!==members.size)problems.push('Brakuje wariantów w XML');
   cells.Sources=[...new Set(sources.map(e=>e.file))].join(', ');
   const group:TreeRow={name,children,fields,cells,issues:children.flatMap(c=>c.issues),sources,active:[],owners:{},mixed,problems,
     duplicate:children.length!==members.size||children.some(r=>r.duplicate||!r.active.length),
     changed:children.some(r=>r.changed)};
   groups.set(name,group);
   for(const child of children){
     if(parents.has(child.name))conflicts.add(child.name);
     parents.set(child.name,group);
   }
 }
 for(const group of groups.values()){
   if(group.children?.some(c=>conflicts.has(c.name))){
     group.duplicate=true;
     group.problems.push('Klasa w kilku rodzinach');
   }
   group.cells.Status=group.problems.map(describeStatus).join(', ');
 }
 for(const name of conflicts)parents.delete(name);
 return {parents,groups};
}

export function XmlTypes({mission,view,tools,set,problemsPage,reportCount,toEditor,combine,onSaved,onDirty,onBusy,disabled}:{mission?:string;tools:React.ReactNode;set:EconomySet;problemsPage:boolean;reportCount:(n:number)=>void;toEditor:()=>void;combine:(names:Set<string>)=>void;onBusy:(v:boolean)=>void;disabled:boolean;view:ProjectView;onSaved:(v:ProjectView)=>void;onDirty:(dirty:boolean)=>void}){
 const [unlocked,unlock]=useState(new Set<string>());
 const hiddenKey='types.hidden:'+(mission??view.report.snapshot).toLowerCase();
 const [hidden,hide]=useState<string[]>(()=>{
   try{
     const items:unknown=JSON.parse(localStorage.getItem(hiddenKey)??'[]');
     return Array.isArray(items)?items.filter(v=>typeof v==='string'):[];
   }catch{return [];}
 });
 const [hiddenQuery,seekHidden]=useState('');
 const [highlight,highlightField]=useState('');
 const hiddenKeys=useMemo(()=>new Set(hidden.map(v=>v.toLowerCase())),[hidden]);
 useEffect(()=>{localStorage.setItem(hiddenKey,JSON.stringify(hidden));},[hidden,hiddenKey]);
 const [pendingFocus,goTo]=useState('');

 const [gridWidth,setGridWidth]=useState(0);
 const [compact,compactTo]=useState(false);
 const host=useRef<HTMLFieldSetElement>(null);
 const [data,setData]=useState<Index>();
 type Draft={project?:ProjectView['state'];edits:Change[];pools?:EconomySet['pools'];rules?:EconomySet['rules']};
 const [history,setHistory]=useState<Draft[]>([{edits:[]}]),[cursor,setCursor]=useState(0);
 const {edits:changes,pools,rules}=history[cursor];
 const project=history[cursor].project;
 const base=project??view.state;
 const families=base.families??[];
 const inactive=useMemo(()=>new Set(base.families?.flatMap(f=>f.excluded.map(n=>n.toLowerCase()))),[base.families]);
 const [dragging,drag]=useState('');
 const pending=!!project||!!changes.length||!!pools||!!rules;
 const configuration=useMemo<EconomySet>(()=>({...set,rules:rules??set.rules,pools:pools??set.pools}),[set,pools,rules]);



 const [layout,layoutTo]=useState(settings),[popup,show]=useState('');
 const [query,search]=useState(''),[filter,filterBy]=useState<Record<string,string>>({});
 const [focus,open]=useState(''),[source,pick]=useState(''),[checked,select]=useState(new Set<string>());
 function hideClass(name:string){
   hide([...hidden,name]);
   const selection=new Set(checked);
   selection.delete(name);
   select(selection);
   open('');
 }
 const anchor=useRef('');
 const [menu,context]=useState<{x:number;y:number;key:string;names:Set<string>}>();
 const [field,setField]=useState('nominal'),[op,operation]=useState('='),[amount,setAmount]=useState('');
 const [scroll,move]=useState(0),[message,notify]=useState(''),[saving,setSaving]=useState(false);
 const sequence=useRef(0);
 useEffect(()=>{if(!pending&&popup==='Zmiany')show('');},[popup,pending]);
 const [creation,create]=useState<{file:string;name:string;copy?:Entry}>();
 const viewport=useRef<HTMLDivElement>(null);
 const [sort,sortBy]=useState('Classname'),[desc,reverse]=useState(false);
 useEffect(()=>{let alive=true;
   window.atlas!.typesIndex().then(result=>{if(alive)setData(result);}).catch(e=>{if(alive)notify(String(e));});
   return ()=>{alive=false;};},[view.report.snapshot]);
 useEffect(()=>{localStorage.setItem('types.layout',JSON.stringify(layout));},[layout]);
 useEffect(()=>{onDirty(pending);},[pending,onDirty]);
 function stage(batch:Change[],config:EconomySet=configuration,updated=project){
   const next=changes.slice();
   const positions=new Map(next.map((c,i)=>[id(c)+!!c.register,i]));
   const originals=originalById;
   for(const c of batch){
     const at=positions.get(id(c)+!!c.register)??-1;
     if(at<0)next.push(c);
     else if(c.remove&&c.index<0)delete next[at];
     else if(c.remove||c.register)next[at]=c;
     else{
       const fields={...next[at].fields,...c.fields};
       const original=originals.get(id(c));
       for(const k of Object.keys(fields))if(fields[k]===(original?.fields[k]??''))delete fields[k];
       if(Object.keys(fields).length||next[at].name)next[at]={...next[at],fields};else delete next[at];
     }
   }
   setHistory([...history.slice(0,cursor+1),{project:updated,edits:next.filter(Boolean),pools:config.pools===set.pools?undefined:config.pools,rules:config.rules===set.rules?undefined:config.rules}]);
   setCursor(cursor+1);
 }
 async function save(){
   if(disabled||!pending||saving)return;
   setSaving(true);onBusy(true);
   try{
     const state={...base,sets:base.sets.map(item=>item.id===set.id?configuration:item)};
     const next=await window.atlas!.saveTypes(state,changes);
     setHistory([{edits:[]}]);setCursor(0);pick('');unlock(new Set());onSaved(next);
     notify('Zapisano XML misji.');
   }catch(e){notify(String(e));}finally{setSaving(false);onBusy(false);}
 }
 useEffect(()=>{
   function key(e:KeyboardEvent){
     if(!e.ctrlKey&&!e.metaKey)return;
     if(e.key.toLowerCase()==='s'&&!e.shiftKey&&document.getElementById('xml-save')){e.preventDefault();(document.activeElement as HTMLElement)?.blur();setTimeout(()=>document.getElementById('xml-save')?.click(),0);}
     if(e.key.toLowerCase()==='f'){e.preventDefault();document.querySelector<HTMLInputElement>('.xmlbar>input')?.select();}
     if(e.key.toLowerCase()==='z'&&!(e.target instanceof HTMLInputElement)){e.preventDefault();setCursor(Math.max(0,Math.min(history.length-1,cursor+(e.shiftKey?1:-1))));}
   }
   window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[cursor,history]);
 useEffect(()=>{
   if(!host.current)return;
   const observer=new ResizeObserver(([entry])=>compactTo(entry.contentRect.width<=1050));
   observer.observe(host.current);
   const size=new ResizeObserver(([entry])=>setGridWidth(Math.floor(entry.contentRect.width)));
   if(viewport.current)size.observe(viewport.current);
   return()=>{observer.disconnect();size.disconnect();};
 },[data,problemsPage]);
 const originalById=useMemo(()=>new Map(data?.entries.map(e=>[id(e),e])),[data]);
 const rows=useMemo(()=>data?groupEntries(data,changes):[],[data,changes]);
 const byFamily=useMemo(()=>new Map(economyRows(view.report,base.families??[]).map(r=>[r.family?r.id:r.name,r])),[view.report,base.families]);
 const assigned=useMemo(()=>new Set(base.families?.flatMap(f=>[...f.members,...f.excluded].map(n=>n.toLowerCase()))),[base.families]);
 const problems=useMemo(()=>{
   const items:Issue[]=[];
   for(const r of rows){
     items.push(...r.issues.map(x=>x.kind.startsWith('⚠ ' )&&x.kind!=='⚠ zakres'?{...x,kind:'dictionary'}:x));
     if(r.duplicate||r.active.length<r.sources.length){
       const counts=new Map<string,number>();
       for(const entry of r.sources)counts.set(entry.file,(counts.get(entry.file)??0)+1);
       for(const entry of r.sources){
         const count=counts.get(entry.file)!;
         if(count>1)items.push({entry,name:r.name,keys:[],kind:'Duplicate',message:'W tym pliku klasa występuje '+count+' razy. Porównaj definicje w Źródłach.'});
         if(!entry.active)items.push({entry,name:r.name,keys:[],kind:'Unlinked',message:'Plik poza CE. Sprawdź rejestrację w cfgeconomycore.xml.'});
       }
     }
   }
   return items;
 },[rows]);
 const fileProblems=useMemo(()=>view.report.problems.filter(p=>p.severity!=='info'&&!(p.path?.endsWith('types.xml')&&/^(?:min |quantmin |nominal )/.test(p.message))),[view.report]);
 const dictionaryWarnings=useMemo(()=>data?.issues.filter(p=>p.startsWith('Brak słownika'))??[],[data]);
 const fileIssues=useMemo(()=>data?.issues.filter(p=>!p.startsWith('Brak słownika'))??[],[data]);
 const totalProblems=problems.length+fileProblems.length+fileIssues.length+Number(!!dictionaryWarnings.length);
 useEffect(()=>{reportCount(totalProblems);},[totalProblems,reportCount]);
 useEffect(()=>{
   if(problemsPage){show('');return;}
   if(viewport.current)viewport.current.scrollTop=scroll;
 },[problemsPage]);
 const [expanded,expand]=useState(new Set<string>());
 const tree=useMemo(()=>familyTree(rows,families.map(f=>({...f,members:[...f.members,...f.excluded]}))),[rows,base.families]);
 const matches=useMemo(()=>rows.filter(r=>{
   if(hiddenKeys.has(r.name.toLowerCase()))return false;
   if(![r.name,tree.parents.get(r.name)?.cells.Classname??""].some(n=>n.toLowerCase().includes(query.toLowerCase())))return false;
   return Object.entries(filter).every(([key,v])=>{
     if(!v)return true;
     if(key==='Zmienione')return r.changed;
     if(key==='Status')return r.problems.some(p=>p.includes(v));
     if(key.endsWith(' od'))return +r.fields[key.slice(0,-3)]>=+v;
     if(key.endsWith(' do'))return +r.fields[key.slice(0,-3)]<=+v;
     return r.cells[key]?.toLowerCase().includes(v.toLowerCase());
   });
 }).sort((a,b)=>(desc?-1:1)*(numbers.includes(sort)?+(a.cells[sort]??-Infinity)- +(b.cells[sort]??-Infinity):(a.cells[sort]??'').localeCompare(b.cells[sort]??''))),[rows,query,filter,sort,desc,tree,hiddenKeys]);
 const matchingNames=useMemo(()=>new Set(matches.map(r=>r.name)),[matches]);

 const filtered=useMemo(()=>{
   const roots=new Map<string,TreeRow>();
   for(const r of matches){
     const root=tree.parents.get(r.name)??r;
     roots.set(root.name,root);
   }
   const result:TreeRow[]=[];
   for(const root of roots.values()){
     result.push(root);
     if(root.children&&expanded.has(root.name)){
       for(const child of root.children)if(tree.parents.get(child.name)===root&&matchingNames.has(child.name))result.push({...child,parent:root.name});
     }
   }
   return result;
 },[matches,matchingNames,tree,expanded]);
 useEffect(()=>{
   if(problemsPage||!pendingFocus||!viewport.current)return;
   const i=filtered.findIndex(x=>x.name===pendingFocus);
   if(i<0)return;
   viewport.current.scrollTop=i*38;
   goTo('');
 },[pendingFocus,problemsPage,filtered]);
 useEffect(()=>{
   if(!highlight||problemsPage)return;
   const frame=requestAnimationFrame(()=>{
     const node=[...document.querySelectorAll<HTMLElement>('.xml aside [data-field]')].find(el=>el.dataset.field===highlight);
     if(!node)return;
     for(let p=node.parentElement;p;p=p.parentElement)if(p instanceof HTMLDetailsElement)p.open=true;
     node.scrollIntoView({block:'center'});
     node.querySelector<HTMLElement>('input,summary,select')?.focus({preventScroll:true});
     highlightField('');
   });
   return ()=>cancelAnimationFrame(frame);
 },[highlight,problemsPage,focus]);
 if(!data)return <p>{message||'Wczytywanie klas…'}</p>;
 const row:TreeRow|undefined=tree.groups.get(focus)??rows.find(r=>r.name===focus);
 const enabled=(child:Row)=>!inactive.has(child.name.toLowerCase());
 const family=row?.children?.filter(enabled);
 const targetsForSelection=(r?:TreeRow)=>r?.children?.filter(c=>matchingNames.has(c.name))??(r?[r]:matches);
 const chosen=family?undefined:row?.sources.find(e=>id(e)===source);
 const values=chosen?.fields??row?.fields??{};
 const col=['Classname',...layout.visible.filter(k=>layout.pinned.includes(k)),...layout.visible.filter(k=>!layout.pinned.includes(k))];
 const baseWidth=(k:string)=>layout.width[k]??(k==='Classname'?(compact?215:245):compact?108:125);
 const flexible=col.filter(k=>!layout.width[k]);
 const slack=gridWidth-col.reduce((total,k)=>total+baseWidth(k),0);
 const room=flexible.reduce((sum,k)=>sum+baseWidth(k)-(k==='Classname'?185:88),0);
 const fit=slack>=0||room>=-slack;
 const widths=new Map(col.map(k=>[k,baseWidth(k)]));
 if(fit&&flexible.length){
   let remaining=slack;
   flexible.forEach((k,i)=>{
     const extra=Math.max((k==='Classname'?185:88)-baseWidth(k),Math.floor(remaining/(flexible.length-i)));
     widths.set(k,baseWidth(k)+extra);
     remaining-=extra;
   });
 }
 const width=(k:string)=>widths.get(k)!;
 const start=Math.max(0,Math.min(filtered.length-1,Math.floor(scroll/38)-6));
 function change(r:Row,k:string,v:string,explicit?:Entry){
   const target=explicit??r.owners[k]??r.active.at(-1);
   if(!target||r.duplicate&&!explicit)throw Error('Wybierz wystąpienie w sekcji Źródła');
   if(numbers.includes(k)&&(!Number.isSafeInteger(+v)||+v<(k.startsWith('quant')?-1:0)))throw Error('Sprawdź liczbę '+v);
   const fields:Record<string,string>={[k]:v};
   if(flags.includes(k)&&!flags.some(f=>f in target.fields))for(const f of flags)fields[f]=f===k?v:target.fields[f]??r.fields[f]??'0';
   return {file:target.file,index:target.index,fields};
 }
 function createPair(target:Row,child:Row){
   try{
     const first=byFamily.get(target.name);
     const second=byFamily.get(child.name);
     if(!first||!second||first.family||second.family||first===second)throw Error('Zapisz nowe klasy przed grupowaniem.');
     const state={...base,sets:base.sets.map(item=>item.id===set.id?configuration:item)};
     const updated=combineRotationRows(view.report,state,[first,second],target.name);
     const family=updated.families!.at(-1)!;
     const next=updated.sets.find(item=>item.id===set.id)!;
     const pool=next.pools!.find(p=>p.familyId===family.id)!;
     pool.nominal=Number(target.fields.nominal)+Number(child.fields.nominal);
     pool.min=Number(target.fields.min)+Number(child.fields.min);
     if(pool.min>pool.nominal)pool.inheritedTotals=true;
     else delete pool.inheritedTotals;
     poolAllocations(pool,next.excludedSuffixes);
     stage([],next,updated);
     const key='family:'+family.id;
     expand(new Set(expanded).add(key));
     open(key);
     pick('');
     notify('');
   }catch(error){notify(String(error));}
 }
 function membership(group:TreeRow,child:Row,activate:boolean|'detach'){
   try{
     const original=families.find(f=>'family:'+f.id===group.name);
     if(!original||group.duplicate||child.duplicate||!child.active.length)throw Error('Sprawdź źródła XML.');
     const name=child.name;
     const same=(n:string)=>n.toLowerCase()===name.toLowerCase();
     if(families.some(f=>f!==original&&[...f.members,...f.excluded].some(same)))throw Error('Klasa ma już rodzinę.');
     const members=original.members.filter(n=>!same(n));
     const excluded=original.excluded.filter(n=>!same(n));
     const detach=activate==='detach';
     if(activate===true)members.push(name);
     if(activate===false)excluded.push(name);
     if(!members.length&&!detach)throw Error('Zostaw jeden aktywny wariant.');
     const dissolve=detach&&(!members.length||members.length===1&&!excluded.length);
     const updated=families.flatMap(f=>{
       if(f!==original)return [f];
       if(dissolve)return [];
       const detached=(f.detached??[]).filter(n=>!same(n));
       if(detach&&f.discoverNew)detached.push(name);
       return [{...f,members,excluded,detached}];
     });
     const before=byFamily.get(group.name);
     const after=economyRows(view.report,updated).find(r=>r.family?.id===original.id);
     if(!before||(!dissolve&&(!after||after.problem||after.types.length!==members.length)))throw Error('Zapisz klasy i sprawdź skład rodziny.');
     const sets=base.sets.map(item=>{
       const current=item.id===set.id?configuration:item;
       const pool=rowPool(before,current);
       const values=rowValues(before,current);
       const cleared={...current,pools:current.pools?.filter(p=>p.familyId!==original.id)};
       if(detach){
         const singles=economyRows(view.report,updated).filter(r=>!r.family&&(same(r.name)||dissolve&&(members.includes(r.name)||excluded.includes(r.name))));
         let result:EconomySet=cleared;
         for(const single of singles){
           const source=group.children!.find(c=>c.name===single.name)!;
           const amount=item.id===set.id?{nominal:+source.fields.nominal,min:+source.fields.min}:rowValues(single,current);
           result=changeRowValues(view.report,result,single,{nominal:amount.nominal,min:amount.min});
         }
         if(dissolve||!after)return result;
         const remaining=group.children!.filter(c=>enabled(c)&&!same(c.name));
         const budget=item.id===set.id?{
           nominal:remaining.reduce((sum,c)=>sum+Number(c.fields.nominal),0),
           min:remaining.reduce((sum,c)=>sum+Number(c.fields.min),0)
         }:rowValues(after,current);
         return configureRowPool(view.report,result,after,{
           ...pool,nominal:budget.nominal!,min:budget.min!,
           selected:pool?.selected&&members.includes(pool.selected)?pool.selected:members[0],
           spawnBase:pool?.spawnBase&&members.includes(pool.spawnBase)?pool.spawnBase:members[0],
           individual:pool?.individual?.filter(x=>members.includes(x.name))
         });
       }
       const totals=item.id===set.id?{nominal:+group.fields.nominal,min:+group.fields.min}:{nominal:values.nominal!,min:values.min!};
       const next=configureRowPool(view.report,cleared,after!,{
         ...totals,policy:pool?.policy??'split',selected:pool?.selected&&members.includes(pool.selected)?pool.selected:members[0],
         spawnBase:pool?.spawnBase,protectBudget:pool?.protectBudget,cycleId:pool?.cycleId??crypto.randomUUID(),
         weightedDraw:pool?.weightedDraw,individual:pool?.individual?.filter(x=>members.includes(x.name))
       });
       const ids=activate?[]:view.report.types.filter(t=>t.name===name).map(t=>t.id);
       if(ids.length)next.rules.push({id:crypto.randomUUID(),priority:Math.max(0,...next.rules.map(r=>r.priority))+1,selector:{ids},changes:{nominal:0,min:0}});
       return next;
     });
     const next=sets.find(item=>item.id===set.id)!;
     if(detach){
       stage([],next,{...base,families:updated,sets});
       unlock(new Set());
       open(name);
       pick('');
       notify('');
       return;
     }
     const allocation=poolAllocations(rowPool(after!,next)!,next.excludedSuffixes);
     const batch:Change[]=[];
     for(const variant of new Set([...group.children!,child])){
       const amount=allocation[variant.name]??{nominal:0,min:0};
       for(const key of ['nominal','min'] as const){
         if(variant.fields[key]!==String(amount[key]))batch.push(change(variant,key,String(amount[key])));
       }
     }
     stage(batch,next,{...base,families:updated,sets});
     expand(new Set(expanded).add(group.name));
     unlock(new Set());
     notify('');
   }catch(error){notify(String(error));}
 }
 const familyOwner=row&&tree.parents.get(row.name);
 const activeGroup=family?row:familyOwner;
 const draftPool=activeGroup&&configuration.pools?.find(p=>'family:'+p.familyId===activeGroup.name);
 const individualValue=draftPool?.individual?.find(x=>x.name===row?.name);
 const xmlBudget=family?{nominal:+row!.fields.nominal,min:+row!.fields.min}:undefined;
 const differentBudget=!!draftPool&&!!xmlBudget&&(draftPool.nominal!==xmlBudget.nominal||draftPool.min!==xmlBudget.min);
 const variantLocked=!!row&&(!enabled(row)||(assigned.has(row.name.toLowerCase())&&!unlocked.has(row.name)));
 const blocked=!!row&&!chosen&&(row.duplicate||(!family&&!row.active.length));
 function toggleLock(name:string){
   const next=new Set(unlocked);
   if(!next.delete(name))next.add(name);
   unlock(next);
   notify('');
 }
 function planBudget(group:TreeRow,patch:Partial<VariantPool>,config:EconomySet){
     if(!group.children||group.duplicate)throw Error('Sprawdź źródła klas w rodzinie.');
     const target=byFamily.get(group.name);
     if(!target||target.types.length!==group.children.filter(enabled).length)throw Error('Sprawdź skład rodziny i odśwież misję.');
     const existing=config.pools?.find(p=>'family:'+p.familyId===group.name);
     const policy=patch.policy??existing?.policy??'split';
     const random=policy==='random-split'||policy==='rotation';
     const settings={...patch,policy,weightedDraw:policy==='random-split',
       cycleId:random&&(patch.policy||!existing)?crypto.randomUUID():existing?.cycleId??crypto.randomUUID()};
     const next=configureRowPool(view.report,config,target,settings);
     const pool=next.pools!.find(p=>p.familyId===target.family!.id)!;
     const allocation=poolAllocations(pool,next.excludedSuffixes);
     const batch:Change[]=[];
     for(const child of group.children){
       if(!enabled(child))continue;
       const entry=allocation[child.name];
       if(!entry)throw Error('Brak podziału: '+child.name);
       for(const key of ['nominal','min'] as const){
         const value=String(entry[key]);
         if(child.fields[key]!==value)batch.push(change(child,key,value));
       }
     }
     return {batch,next};
 }
 function changeBudget(group:TreeRow,patch:Partial<VariantPool>){
   try{
     const {batch,next}=planBudget(group,patch,configuration);
     stage(batch,next);
     notify('');
     expand(new Set(expanded).add(group.name));
     return true;
   }catch(error){notify(String(error));return false;}
 }
 function changeIndividual(parent:TreeRow,child:Row,k:string,v:string,explicit?:Entry){
   if(parent.duplicate)throw Error('Uzgodnij dane rodziny przed zmianą budżetu.');
   if(explicit&&explicit!==(child.owners[k]??child.active.at(-1)))
     throw Error('Aby zmienić budżet, wybierz aktywne źródło pola '+k+'.');
   const target=byFamily.get(parent.name);
   if(!target)throw Error('Nie znaleziono rodziny w misji.');
   const previous=configuration.pools?.find(p=>p.familyId===target.family?.id);
   if(previous&&['fixed','rotation'].includes(previous.policy))throw Error('Najpierw wybierz podział stały lub losowy w rodzinie.');
   if(explicit&&!explicit.active)throw Error('Do budżetu wybierz aktywny plik.');
   const entry={name:child.name,nominal:+child.fields.nominal,min:+child.fields.min,[k]:+v};
   if(entry.min>entry.nominal)throw Error('min wariantu nie może przekraczać nominal.');
   const individual=[...(previous?.individual??[]).filter(x=>x.name!==child.name),entry];
   const totals=parent.children!.filter(enabled).reduce((sum,c)=>{
     sum.nominal+=c===child?entry.nominal:+c.fields.nominal;
     sum.min+=c===child?entry.min:+c.fields.min;
     return sum;
   },{nominal:0,min:0});
   const next=configureRowPool(view.report,configuration,target,{...totals,individual,policy:previous?.policy??'split'});
   poolAllocations(next.pools!.find(p=>p.familyId===target.family?.id)!,next.excludedSuffixes);
   stage([change(child,k,v,explicit)],next);
   notify('');
 }
 function edit(k:string,v:string){
   try{
     if(!row||variantLocked||v===values[k])return;
     if(['nominal','min'].includes(k)&&familyOwner){
       changeIndividual(familyOwner,row,k,v,chosen);
       return;
     }
     if(family&&['nominal','min'].includes(k)){
       changeBudget(row,{[k]:+v});
       return;
     }
     if(family&&row.duplicate)throw Error('Sprawdź źródła wariantów.');
     if(family){
       const batch=family.filter(r=>r.fields[k]!==v).map(r=>change(r,k,v));
       if(batch.length)stage(batch);
       notify('');
       return;
     }
     const revealed=!v&&lists.includes(k)&&row.active.length>1&&row.active.some(e=>e!==(chosen??row.owners[k])&&e.fields[k]);
     if(revealed)notify('Usunięcie listy może odsłonić wcześniejsze wpisy.');
     const c=change(row,k,v,chosen);
     if(!revealed)notify(!chosen?.active&&chosen?'Plik poza CE':chosen&&row.owners[k]&&row.active.indexOf(row.owners[k])>row.active.indexOf(chosen)?'Wartość przesłania '+row.owners[k].file:'');
     const single=byFamily.get(row.name);
     const finalSource=!chosen||chosen===(row.owners[k]??row.active.at(-1));
     if(single&&finalSource&&['nominal','min'].includes(k)){
       stage([c],changeRowValues(view.report,configuration,single,{[k]:+v}));
     }else stage([c]);
   }catch(e){notify(String(e));}
 }
 function toggleOption(k:string,option:string,enabled:boolean){
   if(variantLocked)return;
   if(!family)return;
   try{
     if(row?.duplicate)throw Error('Sprawdź źródła wariantów.');
     const batch:Change[]=[];
     for(const r of family){
       const items=new Set(r.fields[k]?.split('|').filter(Boolean));
       if(enabled&&k===lists[0])items.clear();
       if(enabled)items.add(option);else items.delete(option);
       const value=[...items].join('|');
       if(value!==(r.fields[k]??''))batch.push(change(r,k,value));
     }
     if(batch.length)stage(batch);
     notify('');
   }catch(error){notify(String(error));}
 }
 const outside=[...checked].filter(n=>!matchingNames.has(n)).length;
 const editing=popup==='bulk'&&checked.size>0;
 function chooseField(key:string){
   setField(key);
   operation('=');
   setAmount(flags.includes(key)?'0':'');
 }
 function editSelection(key=field){
   context(undefined);
   open('');
   chooseField(key);
   show('bulk');
 }
 function checkRange(index:number,on:boolean,shift:boolean){
   const start=shift?filtered.findIndex(r=>r.name===anchor.current):-1;
   const targets=start<0||index<0?targetsForSelection(filtered[index]):
     filtered.slice(Math.min(start,index),Math.max(start,index)+1).flatMap(target=>targetsForSelection(target));
   const next=new Set(checked);
   for(const target of targets)on?next.add(target.name):next.delete(target.name);
   if(start<0||index<0)anchor.current=filtered[index]?.name??'';
   select(next);
   if(!next.size&&editing)show('');
 }
 const operations:Record<string,string>={'=':'Ustaw na','+':'Dodaj','-':lists.includes(field)?'Usuń':'Odejmij','up':'Zwiększ o %','down':'Zmniejsz o %'};
 const percent=op==='up'||op==='down';
 function calculate(before:number){
   const value=Number(amount);
   if(op==='=')return value;
   if(percent)return Math.round(before*(100+(op==='up'?value:-value))/100);
   return before+(op==='+'?value:-value);
 }
 function planBulk(){
   const batch:Change[]=[];
   const samples:{name:string;before:string;after:string}[]=[];
   const skipped=new Map<string,number>();
   const incomplete=new Set<TreeRow>();
   let stagedSet=configuration,unchanged=0;
   const processed=new Set<string>();
   function skip(reason:string){skipped.set(reason,(skipped.get(reason)??0)+1);}
   if(numbers.includes(field)&&(!Number.isSafeInteger(+amount)||op!=='='&&+amount<0||op==='down'&&+amount>100))
     throw Error('Podaj liczbę całkowitą'+(op==='down'?' od 0 do 100.':'.'));
   for(const r of rows){
     if(!checked.has(r.name))continue;
     if(!enabled(r)){skip('Wyłączone warianty');continue;}
     if(!r.active.length||r.duplicate){skip('Nieaktywne źródło lub duplikat');continue;}
     if(assigned.has(r.name.toLowerCase())){
       const group=tree.parents.get(r.name);
       if(['nominal','min'].includes(field)){
         if(!group||group.duplicate){skip('Niejednoznaczna rodzina');continue;}
         if(processed.has(group.name))continue;
         processed.add(group.name);
         if(group.children?.some(c=>enabled(c)&&!checked.has(c.name))){
           incomplete.add(group);
           continue;
         }
         const before=Number(group.fields[field]);
         const updated=calculate(before);
         if(updated===before){unchanged++;continue;}
         const plan=planBudget(group,{[field]:updated},stagedSet);
         batch.push(...plan.batch);
         stagedSet=plan.next;
         samples.push({name:group.cells.Classname+' · suma',before:String(before),after:String(updated)});
         continue;
       }
       if(!unlocked.has(r.name)&&(!group||group.duplicate||!group.children?.every(c=>!enabled(c)||checked.has(c.name)))){
         skip('Zablokowane warianty');continue;
       }
     }
     const before=r.fields[field];
     let v=amount;
     if(lists.includes(field)){
       const items=new Set(before?.split('|').filter(Boolean));
       if(op==='+')items.add(amount);else if(op==='-')items.delete(amount);
       if(op!=='=')v=[...items].join('|');
     }else if(op!=='='){
       if(before==null||before==='-1'){skip('Brak wartości lub wartość −1');continue;}
       v=String(calculate(Number(before)));
     }
     if(v===before){unchanged++;continue;}
     try{
       const c=change(r,field,v);
       if(['nominal','min'].includes(field)){
         const single=byFamily.get(r.name);
         if(single)stagedSet=changeRowValues(view.report,stagedSet,single,{[field]:+v});
       }
       batch.push(c);
       samples.push({name:r.name,before:before??'—',after:v});
     }catch(error){skip(String(error));}
   }
   const files=new Set(batch.map(c=>c.file));
   return {batch,stagedSet,samples,files,skipped,unchanged,incomplete};
 }
 function previewBulk(){
   if(!editing||!amount)return null;
   try{return planBulk();}catch(error){return String(error);}
 }
 const preview=previewBulk();
 function add(copy?:Entry){
   create({file:copy?.file??data!.files[0]??'',name:'',copy});
   open('');pick('');notify('');show('Dodaj');
 }
 function insert(){
   if(!creation)return;
   const {file,copy}=creation;
   const name=creation.name.trim();
   if(!file||!data!.files.includes(file))return notify('Wybierz plik docelowy.');
   if(!name||!/^[-\w.]+$/.test(name))return notify('Wpisz nazwę klasy bez spacji.');
   if(rows.some(r=>r.name.toLowerCase()===name.toLowerCase()&&r.sources.some(e=>e.file===file)))return notify('Klasa już istnieje w tym pliku');
   show('');create(undefined);open(name);pick('');stage([{file,name,copy:copy&&{file:copy.file,index:copy.index},index:--sequence.current,fields:{}}]);
 }
 const creating=popup==='Dodaj'&&!!creation;
 const activeFilters=Object.entries(filter).filter(([,v])=>v);
 const targets=[...new Set(changes.map(c=>c.register?'cfgeconomycore.xml':c.file))];
 const visible=layout.visible;
 if(problemsPage)return <ProblemView total={totalProblems} issues={problems} files={<>
  {fileProblems.map((p,i)=><div key={i}><strong>{p.severity==='error'?'Błąd':'Ostrzeżenie'} · {p.path}{p.line?':'+p.line:''}</strong><p>{p.message}</p></div>)}
  {!!dictionaryWarnings.length&&<p>Brak definicji: {dictionaryWarnings.map(p=>p.split(' · ').at(-1)).join(', ')}. Nie można zweryfikować wszystkich nazw miejsc spawnu.</p>}
 {fileIssues.map(problem=>{
   const prefix='Unlinked · ';
   if(!problem.startsWith(prefix))return <div key={problem}>{problem}</div>;
   const file=problem.slice(prefix.length);
   const queued=changes.some(c=>c.register&&c.file===file);
   return <div key={problem} className="ce-unlinked-file">
     <strong><Icon name="alert"/>Poza CE</strong>
     <span>{file}</span>
     <button disabled={disabled||queued} aria-label={(queued?'Do rejestracji: ':'Zarejestruj ')+file}
       onClick={()=>{if(confirm('Zarejestrować '+file+'?'))stage([{file,index:-1,register:true,fields:{}}]);}}>{queued?'Do rejestracji':'Zarejestruj'}</button>
   </div>;
 })}

 </>} go={issue=>{
    const parent=tree.parents.get(issue.name);
    if(parent)expand(new Set(expanded).add(parent.name));
    hide(hidden.filter(n=>n.toLowerCase()!==issue.name.toLowerCase()));
    search('');filterBy({});show('');open(issue.name);pick(id(issue.entry));
    highlightField(issue.keys[0]??'');
    goTo(issue.name);toEditor();
 }}/>;

 return <fieldset ref={host} className="xml" disabled={saving} onKeyDown={e=>{if(e.key==='Escape'){if(popup)show('');else open('');}}}>
 {disabled&&<small>Do zapisu potrzebny otwarty folder misji i zakończenie operacji projektu.</small>}
 <div className="xmlbar ce-toolbar"><input type="search" placeholder="Szukaj rodziny lub klasy…" aria-label="Szukaj rodziny lub klasy" value={query} onChange={e=>{search(e.target.value);open('');if(viewport.current)viewport.current.scrollTop=0;}}/>
 <div className="ce-tools" role="group" aria-label="Widok">
 <Tool icon="filter" label="Filtry" aria-haspopup="dialog" aria-expanded={popup==='Filtry'} onClick={()=>show('Filtry')}/>
 <Tool icon="columns" label="Kolumny" aria-haspopup="dialog" aria-expanded={popup==='Kolumny'} onClick={()=>show('Kolumny')}/>
 <small>{matches.length} klas</small></div>
 <div className="ce-tools" role="group" aria-label="Klasy i rodziny">
 {tools}<button onClick={()=>add()}><Icon name="plus"/>Klasa</button></div>
 <div className="ce-tools" role="group" aria-label="Historia zmian">
 <Tool icon="undo" label="Cofnij" disabled={!cursor} onClick={()=>setCursor(cursor-1)}/>
 <Tool icon="redo" label="Ponów" disabled={cursor===history.length-1} onClick={()=>setCursor(cursor+1)}/>
 <button disabled={!pending} onClick={()=>show('Zmiany')} aria-haspopup="dialog"><Icon name="changes"/>Zmiany {changes.length||(pending?1:0)}</button>
 <Tool icon="discard" label="Odrzuć zmiany" disabled={!pending} onClick={()=>{if(confirm('Odrzucić zmiany XML i budżetów?'))stageDiscard();}}/>
 </div>
 <button id="xml-save" className="primary" disabled={disabled||!pending} onClick={()=>void save()} title={mission}>Zapisz XML misji</button></div>
 {targets.length>0&&<small className="xml-destination" title={[mission,...targets].join('\n')}>Folder: {mission} · Pliki: {targets.join(', ')}</small>}
 {message&&<div role="status" onClick={()=>notify('')}>{message}</div>}
 {popup&&popup!=='bulk'&&popup!=='Dodaj'&&<SettingsPopup title={popup} close={()=>show('')}><div className="xmltools" data-tool={popup} role="region" aria-label={popup}>
 {popup==='Kolumny'&&<><select aria-label="Zestaw kolumn" value="" onChange={e=>layoutTo({...defaults,visible:presets[e.target.value]})}><option disabled value="">Zestaw kolumn…</option>{Object.keys(presets).map(p=><option key={p}>{p}</option>)}</select>
 {['Classname',...visible,...columns.slice(1).filter(k=>!visible.includes(k))].map((k,i)=><div key={k}><label><input type="checkbox" disabled={!i} checked={col.includes(k)} onChange={e=>layoutTo({...layout,visible:e.target.checked?[...visible,k]:visible.filter(v=>v!==k)})}/>{columnLabel(k)}</label>
 <input aria-label={'Szerokość w px: '+k} type="number" min={80} defaultValue={baseWidth(k)} key={baseWidth(k)}
 onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
 onBlur={e=>{
    const value=Math.min(1200,Math.max(80,Math.round(+e.target.value||baseWidth(k))));
    e.target.value=String(value);
    if(value!==baseWidth(k))layoutTo({...layout,width:{...layout.width,[k]:value}});
 }}/> 
 {i>0&&<><button aria-label={'Przenieś wyżej: '+k} disabled={i<2} onClick={()=>{const next=visible.slice();next.splice(i-1,1);next.splice(i-2,0,k);layoutTo({...layout,visible:next});}}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3 8l5-5 5 5"/></svg></button><button aria-label={'Przypnij '+k} aria-pressed={layout.pinned.includes(k)} onClick={()=>layoutTo({...layout,pinned:layout.pinned.includes(k)?layout.pinned.filter(x=>x!==k):[...layout.pinned,k]})}>{layout.pinned.includes(k)?'Odepnij':'Przypnij'}</button></>}</div>)}</>}
 {popup==='Filtry'&&<>{['Sources',...lists,'nominal od','nominal do','min od','min do'].map(k=><label key={k}>{columnLabel(k)}<input value={filter[k]??''} onChange={e=>filterBy({...filter,[k]:e.target.value})}/></label>)}
 <select aria-label="Status klasy" value={filter.Status??''} onChange={e=>filterBy({...filter,Status:e.target.value})}><option value="">Status</option>{['Duplicate','Override','Unlinked','⚠','Błąd'].map(s=><option key={s} value={s}>{describeStatus(s)}</option>)}</select>
 <button onClick={()=>filterBy({...filter,'nominal od':'0','nominal do':'0'})}>Nominal = 0</button><button onClick={()=>filterBy({...filter,Zmienione:'1'})}>Zmienione</button><button onClick={()=>filterBy({})}>Wyczyść</button></>}
 {popup==='Zmiany'&&changes.map(c=><p key={id(c)}>{c.file} · {c.name??originalById.get(id(c))?.name} · {c.register?'Rejestracja':c.remove?'Usuń':c.name?'Dodaj':Object.entries(c.fields).map(([k,v])=>k+' → '+v).join(', ')}</p>)}

 {popup==='Filtry'&&<div className="ce-hide-list">
  <header><strong>Ukryte klasy ({hidden.length})</strong><button disabled={!hidden.length} onClick={()=>hide([])}>Pokaż wszystkie</button></header>
  <input type="search" aria-label="Znajdź klasę do ukrycia" value={hiddenQuery} onChange={e=>seekHidden(e.target.value)} placeholder="Wyszukaj nazwę klasy…"/>
  <small>Ukrywanie dotyczy listy. Klasy pozostają w misji i podziale rodziny.</small>
  <div>{(hiddenQuery?rows.map(r=>r.name).filter(n=>n.toLowerCase().includes(hiddenQuery.toLowerCase())):hidden).slice(0,120).map(n=>
    <label key={n}><input type="checkbox" checked={hidden.includes(n)} onChange={e=>hide(e.target.checked?[...hidden,n]:hidden.filter(item=>item!==n))}/>{n}</label>)}</div>
 </div>}
 {popup==='Zmiany'&&(pools||project)&&<p>Zmieniony podział · {configuration.name}. Zapisz XML i projekt przed uruchomieniem harmonogramu.</p>}
 </div></SettingsPopup>} {!!hidden.length&&<button className="ce-hidden" onClick={()=>{seekHidden('');show('Filtry');}}><Icon name="hide"/>Ukryte klasy: {hidden.length}</button>}
 {!!activeFilters.length&&popup!=='Filtry'&&<div className="filter-summary">
 <button onClick={()=>{open('');show('Filtry');}}>Filtry ({activeFilters.length})</button>
 <small>{activeFilters.map(([k,v])=>columnLabel(k)+' '+describeStatus(v)).join(' · ')}</small>
 <button onClick={()=>filterBy({})}>Wyczyść filtry</button></div>}
 {menu&&<div className="bulk-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)context(undefined);}} onContextMenu={e=>{e.preventDefault();context(undefined);}}>
   <button autoFocus style={{left:menu.x,top:menu.y}} onBlur={()=>context(undefined)}
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();context(undefined);}}}
    onClick={()=>{select(menu.names);editSelection(menu.key||field);}}>
    {menu.key?'Edytuj '+menu.key:'Edytuj zaznaczone'} ({menu.names.size})…
   </button>
 </div>}
 {!!checked.size&&<div className="xmlbar bulk-bar">
   <strong>{checked.size} zaznaczonych{!!outside&&' · '+outside+' poza filtrem'}</strong>
   {!!outside&&<button onClick={()=>{select(new Set([...checked].filter(n=>matchingNames.has(n))));if(outside===checked.size)show('');}}>Tylko widoczne</button>}
   {!editing&&<button onClick={()=>editSelection()}>Edytuj zaznaczone</button>}
   {checked.size>1&&<button disabled={disabled||pending} onClick={()=>combine(checked)}>Połącz w rodzinę</button>}
   <Tool icon="close" label="Odznacz" onClick={()=>{select(new Set());anchor.current='';if(editing)show('');}}/>
 </div>}
 <div className="xmlbody" data-detail={!!row||creating||editing}><div className="xmlgrid" aria-label="Klasy i rodziny z XML" role="region" ref={viewport} onScroll={e=>move(e.currentTarget.scrollTop)}>
 <div style={{width:col.reduce((a,k)=>a+width(k),0),height:38*(filtered.length+1),position:'relative'}}>
 {[-1,...filtered.slice(start,start+70).map((_,i)=>start+i)].map(i=>{
 const r=filtered[i];
 const selection=targetsForSelection(r);
 const member=r&&!r.children&&assigned.has(r.name.toLowerCase());
 const owner=r&&tree.parents.get(r.name);
 const movable=!!r&&!member&&!r.children&&!r.duplicate&&!!r.active.length&&!disabled;
 const dropTarget=dragging&&r&&dragging!==r.name&&!disabled&&!r.duplicate&&(r.children||movable)?r:undefined;
 const count=selection.reduce((n,x)=>n+Number(checked.has(x.name)),0);
 return <div key={i} draggable={movable} data-drop={!!dropTarget} data-off={!!owner&&r&&!enabled(r)}
 onDragStart={e=>{if(movable&&r){e.dataTransfer.setData('text/plain',r.name);e.dataTransfer.effectAllowed='move';drag(r.name);}}}
 onDragEnd={()=>drag('')} onDragOver={e=>{if(dropTarget)e.preventDefault();}}
 onDrop={e=>{
   e.preventDefault();
   const child=rows.find(c=>c.name===dragging);
   drag('');
   if(!dropTarget||!child)return;
   if(dropTarget.children)membership(dropTarget,child,true);
   else createPair(dropTarget,child);
 }} style={i<0?{position:'sticky',top:0,zIndex:3}:{position:'absolute',top:38*(i+1)}} data-checked={count>0} data-kind={!r?'header':r.children?'family':r.parent?'variant':'single'} className={'xmlrow '+(r?.name===focus?'focus':'')} onClick={()=>{if(r&&!editing){show('');open(r.name);pick('');}}} onKeyDown={e=>{if(r&&e.target===e.currentTarget&&e.key==='Enter'){show('');open(r.name);pick('');}}} tabIndex={r?0:undefined}>
 {col.map((k,j)=>{
 const pin=!j||layout.pinned.includes(k);
 const invalid=r?.issues.some(item=>item.keys.includes(k));
 const raw=r?.cells[k]??'—';
 const v=flags.includes(k)?raw==='1'?'Tak':raw==='0'?'Nie':raw:raw;
 const issueText=r?.issues.filter(item=>item.keys.includes(k)).map(item=>item.message).join(' · ');
 return <div key={k} onContextMenu={e=>{
   if(!r||!selection.length)return;
   e.preventDefault();
   const names=count===selection.length?checked:new Set(selection.map(c=>c.name));
   context({names,key:columns.slice(1,-2).includes(k)?k:'',x:Math.max(4,Math.min(innerWidth-284,e.clientX)),y:Math.min(innerHeight-60,e.clientY)});
 }} className={!j?'identity-cell':undefined} style={{width:width(k),position:pin?'sticky':'relative',left:pin?col.slice(0,j).reduce((a,c)=>a+width(c),0):undefined,zIndex:pin?1:0}} title={issueText||(r?v:tips[k])} data-invalid={invalid||undefined}>
 {!j&&<input type="checkbox" aria-label={r?'Zaznacz '+r.cells.Classname:'Zaznacz wyniki'} ref={el=>{if(el)el.indeterminate=count>0&&count<selection.length;}} checked={!!count&&count===selection.length} onClick={e=>e.stopPropagation()} onChange={e=>checkRange(i,e.target.checked,(e.nativeEvent as MouseEvent).shiftKey)}/>}
 {!j&&owner&&r&&<Tool icon="power" label={(enabled(r)?'Wyłącz ':'Włącz ')+r.name} aria-pressed={enabled(r)} disabled={disabled} onClick={e=>{e.stopPropagation();membership(owner,r,!enabled(r));}}/>}
 {!j&&member&&enabled(r)&&<Tool icon={unlocked.has(r.name)?'unlock':'lock'} label={(unlocked.has(r.name)?'Zablokuj ':'Odblokuj ')+r.name}
 aria-pressed={unlocked.has(r.name)} onClick={e=>{e.stopPropagation();toggleLock(r.name);}}/>}
 {!j&&r?.children&&<button aria-expanded={expanded.has(r.name)} aria-label={'Warianty '+r.cells.Classname} onClick={e=>{
 e.stopPropagation();
 const next=new Set(expanded);
 if(!next.delete(r.name))next.add(r.name);
 expand(next);
 }}><svg className="disclosure" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg></button>}
 {r&&flags.includes(k)&&['0','1','Różne'].includes(raw)?<input type="checkbox" className="flag-preview" readOnly tabIndex={-1}
 aria-label={k+' '+r.cells.Classname+' · '+v} checked={raw==='1'} ref={el=>{if(el)el.indeterminate=raw==='Różne';}}/>:
 r?<><span className={!j&&r.parent?'nested':!j&&r.children?'family-name':''} onDoubleClick={()=>{if(numbers.includes(k))requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('aside input[aria-label="'+k+'"]')?.select());}}>{!j&&r.changed&&<i className="change-dot" aria-label="Zmieniono"/>}{v}</span>{!j&&r.children&&<small className="variant-count">({r.children.length})</small>}</>:<button onClick={()=>{reverse(k===sort&&!desc);sortBy(k);}}>{columnLabel(k)}{sort===k&&<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" className={desc?'sort-down':'sort-up'}><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/></svg>}</button>}</div>;
 })}</div>;
 })}</div></div>
  {editing&&<aside className="bulk-panel" style={{width:layout.panel}}>
  <div className="xmlheading"><button onClick={()=>show('')}>Lista</button><strong>Edycja zbiorcza</strong></div>
  <div className="bulk-fields">
   <label>Pole<select value={field} onChange={e=>chooseField(e.target.value)}>{columns.slice(1,-2).map(key=><option key={key}>{key}</option>)}</select></label>
   {!flags.includes(field)&&field!==lists[0]&&<label>Operacja<select value={op} onChange={e=>operation(e.target.value)}>
    {(lists.includes(field)?['=','+','-']:Object.keys(operations)).map(key=><option key={key} value={key}>{operations[key]}</option>)}
   </select></label>}
   {numbers.includes(field)?<label>Wartość<span><input type="number" step={1} min={op==='='&&field.startsWith('quant')?-1:0} max={op==='down'?100:undefined} value={amount} onChange={e=>setAmount(e.target.value)}/>{percent&&' %'}</span></label>:
    flags.includes(field)?<label><input type="checkbox" checked={amount==='1'} onChange={e=>setAmount(e.target.checked?'1':'0')}/>{amount==='1'?'Włącz':'Wyłącz'}</label>:
    <label>Wartość<select value={amount} onChange={e=>setAmount(e.target.value)}><option value="">Wybierz</option>{data.options[field]?.map(v=><option key={v}>{v}</option>)}</select></label>}
  </div>
  {!amount&&<p>Wybierz wartość, aby zobaczyć podgląd.</p>}
  {typeof preview==='string'?<p role="alert">{preview}</p>:preview&&<>
    <div className="bulk-summary" aria-live="polite">
      <strong>Podgląd · {preview.samples.length} zmian</strong>
      <small>Bez zmian: {preview.unchanged} · Pliki: {preview.files.size}</small>
    </div>
    {[...preview.skipped].map(([reason,n])=><p key={reason}>{reason} · {n}</p>)}
    {!!preview.incomplete.size&&<div className="bulk-incomplete">
      {[...preview.incomplete].map(group=><p key={group.name}>{group.cells.Classname} · zaznaczono {group.children!.filter(c=>enabled(c)&&checked.has(c.name)).length} z {group.children!.filter(enabled).length} aktywnych. Pominięto budżet.</p>)}
      <button onClick={()=>{
        const next=new Set(checked);
        for(const group of preview.incomplete)for(const child of group.children!)if(enabled(child))next.add(child.name);
        select(next);
      }}>Zaznacz całe rodziny</button>
    </div>}
    {!!preview.samples.length&&<>
      <div className="bulk-preview">
       <table><thead><tr><th>Rodzina / klasa</th><th>Przed</th><th>Po</th></tr></thead>
       <tbody>{preview.samples.slice(0,100).map(sample=><tr key={sample.name}><td>{sample.name}</td><td>{sample.before}</td><td>{sample.after}</td></tr>)}</tbody></table>
      </div>
      {preview.samples.length>100&&<small>Pokazano pierwsze 100 z {preview.samples.length} zmian.</small>}
      <details><summary>Pliki docelowe ({preview.files.size})</summary>{[...preview.files].map(file=><small key={file}>{file}</small>)}</details>
      <footer>
       {!!outside&&<p>Zakres obejmuje {outside} klas poza filtrem.</p>}
       <button className="primary" onClick={()=>{stage(preview.batch,preview.stagedSet);show('');setAmount('');notify('');}}>Zastosuj do zaznaczonych ({preview.samples.length})</button>
      </footer>
    </>}
  </>}
 </aside>}
 {popup==='Dodaj'&&creation&&<aside style={{width:layout.panel}}><div className="xmlheading"><strong>Nowa klasa</strong></div><form className="new-type" onSubmit={e=>{e.preventDefault();insert();}}>
 <label>Nazwa klasy <input autoFocus required placeholder="np. M4A1_Tan" value={creation.name} onChange={e=>create({...creation,name:e.target.value})}/></label>
 {creation.copy&&<p>Kopia klasy {creation.copy.name}</p>}<label>Plik docelowy<select aria-label="Plik docelowy" required value={creation.file} onChange={e=>create({...creation,file:e.target.value})}>{data.files.map(f=><option key={f}>{f}</option>)}</select></label>
 <button className="primary">Dodaj do zmian</button><button type="button" onClick={()=>show('')}>Anuluj</button></form></aside> }

 {row&&!creating&&<div className="resize-panel" style={{right:'min('+layout.panel+'px, calc(100% - 510px))'}} role="separator" aria-orientation="vertical" aria-label="Szerokość panelu" aria-valuenow={layout.panel} aria-valuemin={280} aria-valuemax={700} tabIndex={0}
 onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
 onPointerMove={e=>{
   if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
   const right=e.currentTarget.parentElement!.getBoundingClientRect().right;
   layoutTo({...layout,panel:Math.max(280,Math.min(700,Math.round(right-e.clientX)))});
 }}
 onKeyDown={e=>{
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
     e.preventDefault();
     layoutTo({...layout,panel:Math.max(280,Math.min(700,layout.panel+(e.key==='ArrowLeft'?12:-12)))});
   }
 }}/>}
 {row&&!creating&&<aside key={row.name} style={{width:layout.panel}}><div className="xmlheading"><button onClick={()=>open('')} aria-label="Zamknij szczegóły"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M14 8H2M7 3 2 8l5 5"/></svg>Lista</button><strong>{row.cells.Classname}</strong>
 {!family&&<Tool icon="hide" label={'Ukryj '+row.name+' na liście'} onClick={()=>{hideClass(row.name);}}/>}
 {!family&&enabled(row)&&assigned.has(row.name.toLowerCase())&&<Tool icon={variantLocked?'lock':'unlock'} label={variantLocked?'Odblokuj edycję wariantu':'Zablokuj edycję wariantu'} aria-pressed={!variantLocked} onClick={()=>toggleLock(row.name)}/>}
 </div>
 {!family&&!assigned.has(row.name.toLowerCase())&&families.length>0&&<select aria-label="Dodaj do rodziny" value="" onChange={e=>{
   const target=tree.groups.get(e.target.value);
   if(target)membership(target,row,true);
 }}><option value="">Dodaj do rodziny…</option>{families.map(f=><option key={f.id} value={'family:'+f.id}>{f.name}</option>)}</select>}
 {!enabled(row)&&<p>Wariant wyłączony · nominal i min = 0</p>}
 {variantLocked&&enabled(row)&&<p className="ce-lock-note">Wariant rodziny {familyOwner?.cells.Classname}. Odblokuj kłódkę, by zmienić tylko tę klasę.</p>}
 {familyOwner&&<div className="ce-membership"><button onClick={()=>{open(familyOwner.name);pick('');}}>Rodzina · {familyOwner.cells.Classname}</button>
 <button disabled={disabled} onClick={()=>membership(familyOwner,row,'detach')}>Odłącz od rodziny</button></div>}
 {individualValue&&familyOwner&&<div className="ce-override"><span>Własne nominal i min</span>
 <button disabled={variantLocked} onClick={()=>changeBudget(familyOwner,{individual:draftPool?.individual?.filter(x=>x.name!==row.name)})}>Przywróć podział</button></div>}
 {!!row.problems.filter(p=>!row.issues.some(issue=>issue.kind===p)).length&&<p>{row.problems.filter(p=>!row.issues.some(issue=>issue.kind===p)).map(describeStatus).join(', ')}</p>}
 {family&&row.issues.some(item=>item.keys.includes('min'))&&<p role="alert">Sprawdź nominal i min wariantów. <button onClick={()=>{open(row.issues.find(x=>x.keys.includes('min'))!.name);highlightField('min');}}>Pokaż klasę</button></p>}
 {family?<><fieldset disabled={blocked||disabled}><FamilyBudget key={row.name} name={row.cells.Classname} members={family.map(r=>r.name)}
 nominal={draftPool?.nominal??+row.fields.nominal} min={draftPool?.min??+row.fields.min}
 selected={draftPool?.selected} policy={draftPool?.policy}
 apply={patch=>changeBudget(row,patch)}/>
 {differentBudget&&<p>W XML: nominal {xmlBudget.nominal}, min {xmlBudget.min}. Powyżej zapisany budżet projektu.</p>}
 <button type="button" className="ce-apply" onClick={()=>changeBudget(row,{})}>Zastosuj podział w XML</button></fieldset>
 <small>{draftPool?.individual?.length?'Indywidualne budżety: '+draftPool.individual.length+' · ':''}Pozostałe pola XML obejmą {family.length} wariantów{family.some(c=>!matchingNames.has(c.name))?', również poza filtrem':''}.</small>
 {row.duplicate&&<p role="alert">Sprawdź brakujące, nieaktywne lub powtórzone klasy przed edycją rodziny.</p>}
 <button onClick={()=>{
   expand(new Set(expanded).add(row.name));
   const index=filtered.findIndex(x=>x.name===row.name);
   if(viewport.current&&index>=0)viewport.current.scrollTop=index*38;
   open('');
 }}>Pokaż warianty na liście</button>
 </>:<><details open={row.sources.length>1}><summary>Źródła · {row.sources.length}</summary>
 <button onClick={()=>pick('')}>Automatycznie</button>
 {row.sources.map(e=><div key={id(e)}><button aria-pressed={source===id(e)} onClick={()=>pick(id(e))}>{e.file}:{e.line} {e.active?'CE':'Poza CE'}</button>
 {row.issues.filter(issue=>id(issue.entry)===id(e)&&!issue.keys.length).map(issue=><small key={issue.message}>{issue.message}</small>)}
 <small>{Object.entries(e.fields).map(([k,v])=>k+' '+v).join(' · ')}</small>
 <button onClick={()=>add(e)}>Kopiuj</button><button disabled={variantLocked||!!familyOwner} title={familyOwner?'Przed usunięciem odłącz wariant od rodziny.':undefined} onClick={()=>{if(confirm('Usuń '+e.name+' z '+e.file+':'+e.line+'?')){stage([{file:e.file,index:e.index,remove:true,fields:{}}]);pick('');}}}>Usuń</button></div>)}</details>
 <p>{chosen?.file??[...new Set(Object.values(row.owners).map(e=>e.file))].join(', ')}</p>
 </>}
 <fieldset disabled={blocked||variantLocked} key={row.name+source}>
 {Object.entries({'Liczebność i czas':numbers.slice(0,5),Wypełnienie:numbers.slice(5),'Ograniczenia spawnu':lists,'Liczenie i zachowanie':flags}).map(([section,keys])=><details open key={section}><summary>{section}</summary>
 {keys.filter(k=>!family||!['nominal','min'].includes(k)).map(k=>{
  const hints=[...new Set(row.issues.filter(issue=>issue.keys.includes(k)&&(!chosen||id(chosen)===id(issue.entry)))
    .map(issue=>(family?issue.name+': ':'')+issue.message))];
  return <div key={k} data-field={k} className={'type-control'+(hints.length?' has-issue':'')} title={tips[k]}>
  {!!hints.length&&<small role="alert">{hints.slice(0,2).join(' · ')}{hints.length>2?' +'+(hints.length-2):''}</small>}
 {lists.includes(k)?<Limiter field={k} value={values[k]} variants={family} groups={data.groups} options={data.options[k]} onEdit={v=>edit(k,v)} onToggle={(option,enabled)=>toggleOption(k,option,enabled)}/>:
 flags.includes(k)?<label className="flag-field">
 <Tick label={k} checked={values[k]==='1'} mixed={!!row.mixed?.has(k)} toggle={enabled=>edit(k,enabled?'1':'0')}/>
 <span>{tips[k]} <small>{k}{values[k]==null&&!row.mixed?.has(k)?' · brak w XML':''}</small></span></label>:
 <div className="number-field"><span>{k}</span><Numeric field={k} value={values[k]} onEdit={v=>edit(k,v)}/></div>}
 {row.mixed?.has(k)&&<small>Różne wartości</small>}
 </div>})}</details>)}</fieldset></aside>}
 </div></fieldset>;
 function stageDiscard(){setHistory([{edits:[]}]);setCursor(0);unlock(new Set());notify('');}
}