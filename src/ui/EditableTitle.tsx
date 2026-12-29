import {useState} from 'react';

export function EditableTitle({name,rename,disabled,subject}:{subject:"projektu"|"konfiguracji";name:string;rename:(name:string)=>void;disabled:boolean}) {
  const [editing,setEditing]=useState(false);
  const [draft,setDraft]=useState(name);
  if (!editing) return <div className="editable-title">
    <strong title={name}>{name}</strong>
    <button type="button" className="rename-button" disabled={disabled} title={`Zmień nazwę ${subject}`} aria-label={`Zmień nazwę ${subject}`} onClick={()=>{setDraft(name);setEditing(true);}}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/></svg>
    </button>
  </div>;
  function commit(){

    const value=draft.trim();
    if (!value || disabled) return;
    if (value!==name) rename(value);
    setEditing(false);
  }
  return <div className="editable-title" onKeyDown={e=>{
    if(e.key==='Enter'){e.preventDefault();commit();}
    if(e.key==='Escape'){e.preventDefault();setEditing(false);}}}>
    <input autoFocus maxLength={200} aria-label={`Nazwa ${subject}`} onFocus={e=>e.target.select()} value={draft} required onChange={e=>setDraft(e.target.value)}/>
    <button type="button" onClick={commit} disabled={!draft.trim()||disabled}>Zapisz</button>
    <button type="button" onClick={()=>setEditing(false)}>Anuluj</button>
  </div>;
}
