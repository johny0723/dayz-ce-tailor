import {useEffect,useRef,useState,type ReactNode} from 'react';
import {flags,lists,numbers,type Entry,type typesIndex} from '../core/types-editor';

const paths={
  power:'M12 2v10 M6 5a9 9 0 1 0 12 0',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  unlock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0 M12 14v3',
  filter:'M3 4h18l-7 8v6l-4 2v-8z',
  columns:'M3 4h18v16H3z M9 4v16 M15 4v16',
  undo:'M9 5 3 11l6 6 M3 11h11a6 6 0 0 1 6 6',
  redo:'M15 5l6 6-6 6 M21 11H10a6 6 0 0 0-6 6',
  alert:'M12 3 2 21h20L12 3z M12 9v5 M12 17v.2',
  shuffle:'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3 M3 18h2c2 0 3-1 5-4m4-5c1-2 2-3 4-3h3m-3-3 3 3-3 3',
  close:'m6 6 12 12M6 18 18 6',
  hide:'M3 3l18 18 M9 5a11 11 0 0 1 13 7l-4 5 M6 6l-4 6q6 9 14 6 M10 10a3 3 0 0 0 4 4',
  plus:'M4 12h16M12 4v16',
  discard:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7m4-7v7',
  copy:'M8 8h12v13H8z M5 16H3V3h12v2',
  pin:'M7 3h10 M9 3v7l-4 5h14l-4-5V3 M12 15v6',
  changes:'M7 3h10v4H7z M7 5H4v16h16V5h-3 M8 12h8 M8 16h6'
};
export function Icon({name}:{name:keyof typeof paths}){
 return <svg className="ce-icon" aria-hidden="true" width="17" height="17" viewBox="0 0 24 24"><path d={paths[name]}/></svg>;
}
export function Tool({icon,label,...props}:{icon:keyof typeof paths;label:string}&React.ButtonHTMLAttributes<HTMLButtonElement>){
 return <button type="button" className="ce-tool" title={label} aria-label={label} {...props}><Icon name={icon}/></button>;
}

export function SettingsPopup({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
   const el=ref.current!;
   el.showModal();
   return ()=>el.close();
 },[]);
 return <dialog ref={ref} className="types-modal" aria-label={title} onCancel={close}
   onClick={e=>{if(e.target===e.currentTarget)close();}}>
   <section><header><h2>{title}</h2><Tool icon="close" label={'Zamknij: '+title} onClick={close}/></header>
   {children}
   <footer><button className="primary" onClick={close}>Gotowe</button></footer></section>
 </dialog>;
}

type Index=ReturnType<typeof typesIndex>;
export type Issue={kind:string;message:string;keys:string[];entry:Entry;name:string};

export function fieldIssues(fields:Record<string,string>,data:Index,entry:Entry){
 const issues:Issue[]=[];
 const add=(kind:string,message:string,...keys:string[])=>issues.push({kind,message,keys,entry,name:entry.name});
 for(const k of numbers){
   const v=fields[k];
   if(v==null)continue;
   const quantity=k.startsWith('quant');
   if(!v.trim()||!Number.isSafeInteger(+v)||+v<(quantity?-1:0)||quantity&&+v>100)
     add('Błąd wartości',k+' = '+(v||'pusto')+'. '+(quantity?'Podaj -1 albo wartość od 0 do 100%.':'Wpisz liczbę całkowitą co najmniej 0.'),k);
 }
 for(const k of flags)if(k in fields&&!['0','1'].includes(fields[k]))
   add('Błąd wartości',k+' = '+fields[k]+'. Flaga przyjmuje 0 lub 1.',k);
 if(+fields.min>+fields.nominal)
   add('⚠ zakres','min ('+fields.min+') przekracza nominal ('+fields.nominal+'). Obniż min lub zwiększ nominal.','min','nominal');
 if(+fields.quantmin>=0&&+fields.quantmax>=0&&+fields.quantmin>+fields.quantmax)
   add('⚠ zakres','quantmin ('+fields.quantmin+'%) przekracza quantmax ('+fields.quantmax+'%). Zmień dolną lub górną granicę wypełnienia.','quantmin','quantmax');
 for(const k of lists){
   if(!data.options[k].length)continue;
   for(const v of fields[k]?.split('|')??[]){
     if(v&&!data.options[k].includes(v))
       add('⚠ '+v,k+' · „'+v+'” nie występuje w definicjach misji. Sprawdź nazwę lub słownik.',k);
   }
 }
 return issues;
}

export function ProblemView({issues,files,go,total}:{total:number;issues:Issue[];files:ReactNode;go:(item:Issue)=>void}){
 const [search,find]=useState(''),[limit,more]=useState(80);
 const [category,choose]=useState('');
 const hits=issues.filter(x=>(!category||x.kind===category)&&[x.name,x.entry.file,x.message,...x.keys].join(' ').toLowerCase().includes(search.toLowerCase()));
 return <section className="ce-issues">
  <header><h2>Problemy ({total})</h2>
  <input type="search" aria-label="Szukaj w problemach" placeholder="Szukaj w klasach, polach i ścieżkach…" value={search} onChange={e=>{find(e.target.value);more(80);}}/>
  <select aria-label="Rodzaj problemu" value={category} onChange={e=>choose(e.target.value)}>
   <option value="">Wszystkie problemy</option>
   <option value="⚠ zakres">Zakresy</option><option value="Błąd wartości">Wartości</option>
   <option value="Duplicate">Duplikaty</option><option value="Unlinked">Poza CE</option><option value="dictionary">Nieznane ograniczenia</option>
  </select></header>
  <div className="issue-list">
  {files}
  {!!issues.length&&<h3>Klasy · {hits.length}</h3>}
  {!total&&<p>Nie wykryto problemów.</p>}
  {!!total&&!hits.length&&(!!issues.length||search||category)&&<p>Brak problemów klas spełniających te warunki.</p>}
  {hits.slice(0,limit).map((item,i)=><button key={i} onClick={()=>go(item)}>
    <Icon name="alert"/><strong>{item.name}</strong><span>{item.message}</span>
    <small>{item.entry.file} · {item.entry.line?'wiersz '+item.entry.line:'nowy wpis'}</small>
  </button>)}
  {hits.length>limit&&<button onClick={()=>more(limit+80)}>Pokaż więcej ({hits.length-limit})</button>}
  </div>
 </section>;
}
