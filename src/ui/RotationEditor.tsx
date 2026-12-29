import {useEffect,useState} from 'react';
import type {EconomySet,MissionReport,NumericField,ProjectState,VariantPool} from '../core/model';
import {changeRowValues,configureRowPool,rowFieldEditable,rowPool,rowValues,type EconomyRow} from '../core/economy-rows';
import {poolAllocations} from '../core/policies';
import {toggleRotationVariant} from '../core/rotation-workspace';
import {number} from './shared';

const policyLabels:Record<VariantPool['policy'],string>={'random-split':'Losowy podział',rotation:'Jeden wariant',split:'Równy podział',fixed:'Stały wariant'};
function CountInput({value,label,mixed=false,disabled=false,minimum=0,changed=false,onCommit}:{value?:number;label:string;mixed?:boolean;disabled?:boolean;minimum?:number;changed?:boolean;onCommit:(value:number)=>boolean}){
 const [text,setText]=useState(value?.toString()??'');useEffect(()=>setText(value?.toString()??''),[value,mixed]);
 function commit(){if(text===String(value??''))return;const next=Number(text);if(!text.trim()||!Number.isSafeInteger(next)||next<minimum||!onCommit(next))setText(value?.toString()??'');}
 return <input className={'count-input'+(changed?' edited':'')} aria-label={label} type="number" step="1" min={minimum} value={text} placeholder={mixed?'Różne':'—'} disabled={disabled} onChange={e=>setText(e.target.value)} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){setText(value?.toString()??'');e.currentTarget.blur();}}}/>;
}
function PolicyOptions(){return <>{Object.entries(policyLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</>;}
export function RotationEditor({focused,report,state,set,disabled,onChange,onSetChange}:{focused:EconomyRow;report:MissionReport;state:ProjectState;set:EconomySet;disabled:boolean;onChange:(state:ProjectState)=>void;onSetChange:(set:EconomySet)=>void}){
 const [error,setError]=useState(''),[draw,setDraw]=useState(0);
 function edit(row:EconomyRow,field:NumericField,value:number){try{onSetChange(changeRowValues(report,set,row,{[field]:value}));setError('');return true;}catch(e){setError(e instanceof Error?e.message:String(e));return false;}}
 function configure(row:EconomyRow,changes:Partial<VariantPool>){try{onSetChange(configureRowPool(report,set,row,changes));setError('');return true;}catch(e){setError(e instanceof Error?e.message:String(e));return false;}}
 let details:ReturnType<typeof rowValues>={},pool:VariantPool|undefined,detailError=focused?.problem??'';
 try{if(focused){details=rowValues(focused,set);if(focused.family)pool=rowPool(focused,set);}}catch(e){detailError=String(e);}
 let allocations:ReturnType<typeof poolAllocations>={};
 try{if(focused?.family){const preview:VariantPool=pool??{id:focused.id,name:focused.name,familyId:focused.family.id,members:focused.types.map(t=>t.name),autoInclude:false,policy:'random-split',cycleId:'preview',nominal:details.nominal??0,min:details.min??0};allocations=poolAllocations({...preview,cycleId:preview.cycleId+(draw?':preview-'+draw:'')},set.excludedSuffixes);}}catch(e){detailError=String(e);}
 return <details className="rotation-settings"><summary>Rotacja na restart</summary>
 <p>Wartości projektu na restart{focused.family?' · suma dla rodziny':''}. Rotacja zastąpi nominal i min w misji docelowej.</p>
 {error&&<p role="alert">{error}</p>}
 {detailError?<p>{detailError}</p>:<fieldset disabled={disabled||focused.types.some(t=>!t.editable)}>
 {(['nominal','min'] as const).map(field=><label key={field}>{field}
 <CountInput label={field+' '+focused.name} value={details[field]} disabled={!rowFieldEditable(focused,field)} onCommit={n=>edit(focused,field,n)}/></label>)}
 {focused.family&&<><label className="inspector-policy">Sposób podziału<select aria-label={`Podział w panelu ${focused.name}`} value={pool?.policy??'random-split'} onChange={e=>configure(focused,{policy:e.target.value as VariantPool['policy']})}><PolicyOptions/></select></label><div className="preview-heading"><div><h3>Podgląd podziału</h3></div><button disabled={pool?.policy==='fixed'||pool?.policy==='split'} onClick={()=>setDraw(n=>n+1)}>Przelosuj podgląd</button></div><p className="preview-note">Losowanie testowe nie zapisuje XML.</p>{pool?.policy==='fixed'&&<label className="inspector-select">Wybrany wariant<select aria-label={`Stały wariant ${focused.name}`} value={pool.selected} onChange={e=>configure(focused,{selected:e.target.value})}>{focused.types.map(t=><option key={t.id} value={t.name}>{t.name}</option>)}</select></label>}<div className="variant-list"><table><thead><tr><th>Udział / wariant</th><th className="numeric">Nom.</th><th className="numeric">Min</th></tr></thead><tbody>{[...focused.family.members,...focused.family.excluded].map(name=>{const enabled=focused.family!.members.includes(name),value=allocations[name]??{nominal:0,min:0};return <tr key={name} className={enabled?'':'excluded'}><td><label><input type="checkbox" aria-label={`Wariant ${name}`} checked={enabled} disabled={disabled} onChange={e=>{try{onChange(toggleRotationVariant(report,state,focused.family!.id,name,e.target.checked));setError('');}catch(e){setError(String(e));}}}/><span title={name}>{name}<small>{enabled?'':'Wykluczony · 0 / 0'}</small></span></label></td><td className={'numeric '+(value.nominal?'allocated':'')}>{value.nominal}</td><td className="numeric">{value.min}</td></tr>;})}</tbody><tfoot><tr><th>Suma podglądu</th><td className="numeric">{Object.values(allocations).reduce((sum,v)=>sum+v.nominal,0)}</td><td className="numeric">{Object.values(allocations).reduce((sum,v)=>sum+v.min,0)}</td></tr></tfoot></table></div><p className="preview-note">Odznaczony wariant dostaje 0/0. Jego udział przejmują pozostałe klasy.</p></>}
     </fieldset>}</details>;
}
