import {useEffect} from 'react';

export function useModalFocus(active:boolean,close:()=>void){
 useEffect(()=>{
  if(!active)return;
  const previous=document.activeElement as HTMLElement|null;
  const modal=[...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1);
  if(!modal)return;
  const focusable=()=>[...modal.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')];
  (modal.querySelector<HTMLElement>('input:not([type="checkbox"])')??focusable()[0])?.focus();
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();close();}
   if(e.key==='Tab'){
    const items=focusable(),first=items[0],last=items.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
   }
  };
  document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);previous?.focus();};
 },[active]);
}
