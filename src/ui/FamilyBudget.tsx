import {useEffect,useState} from 'react';
import type {VariantPool} from '../core/model';
import {Tool} from './TypeTools';

const policyLabels:Record<VariantPool['policy'],string>={'random-split':'Losowe',rotation:'Jeden wariant',split:'Stałe · po równo',fixed:'Stały wariant'};
function CountInput({value,label,mixed=false,disabled=false,minimum=0,changed=false,onCommit}:{value?:number;label:string;mixed?:boolean;disabled?:boolean;minimum?:number;changed?:boolean;onCommit:(value:number)=>boolean}){
 const [text,setText]=useState(value?.toString()??'');useEffect(()=>setText(value?.toString()??''),[value,mixed]);
 function commit(){if(text===String(value??''))return;const next=Number(text);if(!text.trim()||!Number.isSafeInteger(next)||next<minimum||!onCommit(next))setText(value?.toString()??'');}
 return <input className={'count-input'+(changed?' edited':'')} aria-label={label} type="number" step="1" min={minimum} value={text} placeholder={mixed?'Różne':'—'} disabled={disabled} onChange={e=>setText(e.target.value)} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){setText(value?.toString()??'');e.currentTarget.blur();}}}/>;
}
function PolicyOptions(){return <>{Object.entries(policyLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</>;}

export function FamilyBudget({name,nominal,min,policy,selected,members,apply}:{name:string;nominal:number;min:number;
 policy?:VariantPool['policy'];selected?:string;members:string[];
 apply:(changes:Partial<VariantPool>)=>boolean}){
 const random=policy==='random-split'||policy==='rotation';
 return <section className="ce-budget">
  <header><strong>Budżet rodziny</strong><small>{members.length} klas</small></header>
  <div className="ce-budget-fields">
   <label>nominal<CountInput key={nominal} label={'nominal '+name} value={nominal} onCommit={n=>apply({nominal:n})}/></label>
   <label>min<CountInput key={min} label={'min '+name} value={min} onCommit={n=>apply({min:n})}/></label>
  </div>
  <div className="ce-policy">
   <select aria-label={'Podział '+name} value={policy??''} onChange={e=>apply({policy:e.target.value as VariantPool['policy']})}>
    <option value="" disabled>Wybierz podział</option><PolicyOptions/>
   </select>
   {random&&<Tool icon="shuffle" label="Wylosuj ponownie" onClick={()=>apply({policy})}/>}
  </div>
  {policy==='fixed'&&<label>Wariant<select aria-label={'Stały wariant '+name} value={selected??''}
   onChange={e=>apply({selected:e.target.value})}>{members.map(n=><option key={n}>{n}</option>)}</select></label>}
  {policy==='split'&&nominal%members.length!==0&&<small>Reszta trafi do pierwszych klas w kolejności alfabetycznej.</small>}
 </section>;
}
