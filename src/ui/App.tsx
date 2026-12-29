import {EditableTitle} from './EditableTitle';
import {useEffect,useMemo,useRef,useState} from 'react';
import {healthLabels,rotationHealth} from '../core/activity-view';
import {version} from '../../package.json';
import type {EconomySet,Progress,ProjectState,ProjectView} from '../core/model';
import {reconcileFamilies,familySuggestions} from '../core/policies';
import {acceptFamilies,pendingFamilies,filterProposals,defaultExclusions} from '../core/family-review';
import {configureRowPool,economyRows,rowValues} from '../core/economy-rows';
import {rotationProject} from '../core/rotation-workspace';
import {RotationEditor} from './RotationEditor';
import {RotationSchedule} from './RotationSchedule';
import {number} from './shared';
import {useModalFocus} from './useModalFocus';

type Location={project?:string;mission?:string};


function RotationIndicator({project}:{project?:string}) {
  const [label,setLabel]=useState('Sprawdzanie…');
  useEffect(()=>{
    let mounted=true;
    async function read(){
      try {
        const {config,active,status}=await window.atlas!.deploymentSettings();
        if (!mounted) return;
        const own=project && config?.project.toLowerCase().replaceAll('\\','/')===project.toLowerCase().replaceAll('\\','/');
        setLabel(active&&!own?'Inny projekt':healthLabels[rotationHealth(active,status,config?.pollSeconds)]);
      } catch { if (mounted) setLabel('Brak danych'); }
    }
    void read();
    const timer=setInterval(()=>void read(),5000);
    return ()=>{mounted=false;clearInterval(timer);};
  },[project]);
  return <span className="tab-health">Automat · {label}</span>;
}

export function App(){
  const bridge=window.atlas;
  const [updateStatus, setUpdateStatus] = useState('');
  async function runUpdate(step: 'check' | 'download') {
    if (!bridge) return;
    setUpdateStatus({check:'checking', download:'downloading'}[step]);
    try {
      setUpdateStatus(await bridge.checkUpdates(step));
    } catch {
      setUpdateStatus('failed');
    }
  }
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [view,setView]=useState<ProjectView>(),[location,setLocation]=useState<Location>({});
  const [page,setPage]=useState<'editor'|'schedule'>('editor'),[selected,setSelected]=useState('');
  const [busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[dirty,setDirty]=useState(false),[saveFailed,setSaveFailed]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[progress,setProgress]=useState<Progress>();
  const [suggestions,setSuggestions]=useState(false),[chosen,setChosen]=useState<string[]>([]),[diagnostics,setDiagnostics]=useState(false);
  const revision=useRef(0),restored=useRef(false),savingNow=useRef(false),latest=useRef(view);latest.current=view;
  const current=view?.state.sets.find(s=>s.id===selected)??view?.state.sets[0];
  useModalFocus(suggestions||diagnostics,()=>{setSuggestions(false);setDiagnostics(false);});
  useEffect(()=>{const closeMenu=(e:PointerEvent)=>{const menu=document.querySelector<HTMLDetailsElement>('.project-menu[open]');if(menu&&!menu.contains(e.target as Node))menu.open=false;};const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){const menu=document.querySelector<HTMLDetailsElement>('.project-menu[open]');if(menu)menu.open=false;}};document.addEventListener('pointerdown',closeMenu);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',closeMenu);document.removeEventListener('keydown',escape);};},[]);
  useEffect(()=>bridge?.onProgress(setProgress),[bridge]);
  const pendingProfiles=useRef(new Set<string>());
  function createFamilies(state:ProjectState) {
    if (busy || !view) return;
    const known=new Set(view.state.families?.map(f=>f.id));
    for (const family of state.families??[]) if (!known.has(family.id)) pendingProfiles.current.add(family.id);
    update(state);
  }
  function update(state:ProjectState){if(busy)return;revision.current++;setView(v=>v&&({...v,state:reconcileFamilies(state,v.report)}));setDirty(true);setSaveFailed(false);}
  function updateSet(set:EconomySet){if(view)update({...view.state,sets:view.state.sets.map(s=>s.id===set.id?set:s)});}
  async function adopt(next:ProjectView){pendingProfiles.current.clear();setNotice('');setError('');const state=rotationProject(next.state);setView({...next,state});setSelected(state.sets[0]?.id??'');setDirty(state!==next.state);setSaveFailed(false);setPage('editor');setLocation(await bridge!.projectLocation());revision.current++;}
  async function action(work:()=>Promise<void>){setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);setProgress(undefined);}}
  useEffect(()=>{if(!bridge||restored.current)return;restored.current=true;void action(async()=>{const next=await bridge.restoreProject();if(next)await adopt(next);});},[bridge]);
  async function load(kind:'mission'|'project'){
    if(dirty&&!window.confirm('Masz niezapisane zmiany. Otworzyć inny projekt i je odrzucić?'))return;
    await action(async()=>{if(!bridge)throw Error('Uruchom aplikację desktopową CE Tailor.');const next=kind==='mission'?await bridge.importMission():await bridge.openProject();if(next)await adopt(next);});
  }
  async function save(saveAs=false,reloadId?:string){
    const value=latest.current;if(!value||!bridge||savingNow.current)return false;
    savingNow.current=true;setSaving(true);setError('');const stamp=revision.current;
    const ids=(value.state.families??[]).map(f=>f.id).filter(id=>pendingProfiles.current.has(id)||id===reloadId);
    try{const target=await bridge.saveProject(value.state,saveAs,ids);if(!target)return false;
      for(const id of ids)pendingProfiles.current.delete(id);
      setLocation(await bridge.projectLocation());setSaveFailed(false);if(revision.current===stamp){if(typeof target==="object")setView(target);setDirty(false);}return true;}
    catch(e){setError(e instanceof Error?e.message:String(e));setSaveFailed(true);return false;}
    finally{savingNow.current=false;setSaving(false);}
  }
  useEffect(()=>{if(!dirty||!location.project||busy||saving||saveFailed)return;const timer=setTimeout(()=>void save(),900);return()=>clearTimeout(timer);},[view?.state,dirty,location.project,busy,saving,saveFailed]);
  useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();void save(e.shiftKey);}};const before=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('keydown',onKey);window.addEventListener('beforeunload',before);return()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('beforeunload',before);};},[dirty]);
  async function refresh(){if(!view)return;await action(async()=>{const next=await bridge!.refreshMission(view.state);if(next){setView(next);setDirty(true);setSaveFailed(false);revision.current++;setNotice('Wczytano zmiany z misji. Budżety i rodziny zostały zachowane.');}});}
  const [excludeText,setExcludeText]=useState(()=>{
    try { return localStorage.getItem('ce-tailor.family-exclusions')??defaultExclusions; }
    catch { return defaultExclusions; }
  });
  function changeExclusions(value:string){
    setExcludeText(value);
    try {localStorage.setItem('ce-tailor.family-exclusions',value);} catch { /* Session-only when storage is disabled. */ }
  }
  const available=useMemo(()=>view?pendingFamilies(familySuggestions(view.report),view.state.families??[]):[],[view?.report,view?.state.families]);
  const visible=useMemo(()=>filterProposals(available,excludeText),[available,excludeText]);
  const chosenKeys=new Set(chosen);
  const visibleKeys=new Set(visible.map(item=>item.key));
  const selectedProposals=visible.filter(item=>chosenKeys.has(item.key));
  function addFamilies(){if(!view)return;try{
    const previous=new Set(view.state.families?.map(f=>f.id));const families=acceptFamilies(view.state.families??[],selectedProposals);const added=families.filter(f=>!previous.has(f.id));
    const rows=economyRows(view.report,families).filter(r=>added.some(f=>f.id===r.family?.id));
    const sets=view.state.sets.map(set=>rows.reduce((result,row)=>{const budget=rowValues(row,result);const base=row.types.find(t=>t.name.toLowerCase()===row.name.toLowerCase())??[...row.types].sort((a,b)=>(b.values.nominal??0)-(a.values.nominal??0))[0];return configureRowPool(view.report,result,row,{nominal:budget.nominal??0,min:budget.min??0,spawnBase:base.name,policy:'random-split'});},set));
    createFamilies({...view.state,families,sets});setSuggestions(false);setNotice(`Dodano ${added.length} rodzin. Łączne nominal i min zostały zachowane.`);
  }catch(e){setError(String(e));}}
  const errors=view?.report.problems.filter(p=>p.severity==='error')??[];
  return <div className="rotation-app">
    <header className="app-header"><div className="app-identity"><svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true"><path d="M22 10a9 9 0 0 0-15-3L4 10m0-6v6h6M6 18a9 9 0 0 0 15 3l3-3m0 6v-6h-6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg><span>CE Tailor</span></div>
      {view&&<div className="project-identity"><EditableTitle subject="projektu" key={location.project??view.state.snapshot} name={view.state.name} disabled={busy} rename={name=>update({...view.state,name})}/>{view.state.sets.length>1&&<label className="rotation-choice">Konfiguracja rotacji<select aria-label="Konfiguracja rotacji" value={current?.id} onChange={e=>setSelected(e.target.value)}>{view.state.sets.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}<span className={saveFailed?'save-state failed':dirty||!location.project?'save-state pending':'save-state'} role="status">{saving?'Zapisywanie…':saveFailed?'Błąd zapisu':!location.project?'Projekt do zapisania':dirty?'Niezapisane zmiany':'Zapisano'}</span></div>}
      <div className="header-actions">{view&&(!location.project||saveFailed)&&<button className="primary" disabled={busy||saving} onClick={()=>void save()}>Zapisz projekt</button>}{view&&<details className="project-menu" onToggle={event=>{
        const dialog=event.currentTarget.querySelector('dialog')!;
        if(event.currentTarget.open) dialog.showModal();
        else dialog.close();
      }}>
        <summary>Pliki projektu</summary>
        <dialog aria-label="Pliki projektu" onClose={event=>{event.currentTarget.closest('details')!.open=false;}}
          onClick={event=>{
            if(event.target===event.currentTarget||(event.target as HTMLElement).closest('button')) event.currentTarget.close();
          }}>
          <div className="file-actions">
            <header><h2>Pliki projektu</h2><button>Zamknij</button></header>
            <small title={location.project}>{location.project??'Projekt czeka na pierwszy zapis'}</small>
            <h3>Otwórz</h3>
            <button disabled={busy||saving} onClick={()=>void load('project')}>Otwórz projekt…</button><button disabled={busy||saving} onClick={()=>void load('mission')}>Nowy projekt z misji…</button><h3>Bieżący projekt</h3><button disabled={busy||saving} onClick={()=>void save(true)}>Zapisz jako…</button><button disabled={busy||saving} onClick={()=>void refresh()}>Wczytaj zmiany z misji</button>
          </div>
        </dialog>
      </details>}
        {bridge && <button disabled={busy || saving || !!updateStatus} onClick={() => void runUpdate('check')}>Check updates</button>}
        <small className="version">{version}</small></div>
    </header>
    {bridge && updateStatus && <section className="feedback" aria-label="Aktualizacje CE Tailor">
      <div role="status">{({
        checking: 'Sprawdzanie dostępności aktualizacji…',
        downloading: 'Pobieranie aktualizacji…',
        installing: 'Uruchamianie instalatora…',
        manual: 'Uruchomiono wersję deweloperską lub system inny niż Windows. Aby korzystać z aktualizacji, pobierz instalator EXE i uruchom zainstalowany CE Tailor na Windows.',
        current: 'Masz najnowszą wersję CE Tailor.',
        failed: 'Nie udało się zaktualizować aplikacji. Sprawdź połączenie z GitHub i spróbuj ponownie.'
      } as Record<string,string>)[updateStatus] ?? ('Dostępna wersja CE Tailor ' + updateStatus + (dirty || saveFailed ? '. Zapisz projekt przed aktualizacją.' : '. Po pobraniu aplikacja zainstaluje aktualizację i uruchomi się ponownie.'))}</div>
      <div className="actions">
        {updateStatus === 'manual' && <button onClick={() => void bridge.openReleases().catch(() => setUpdateStatus('failed'))}>Otwórz GitHub Releases</button>}
        {/^[0-9]/.test(updateStatus) && <button disabled={busy || saving || dirty || saveFailed} onClick={() => void runUpdate('download')}>Zaktualizuj i uruchom ponownie</button>}
        {!['checking','downloading','installing'].includes(updateStatus) && <button onClick={() => setUpdateStatus('')}>Zamknij</button>}
      </div>
    </section>}
    {view&&<nav className="main-tabs" aria-label="Główna nawigacja"><button aria-current={page==='editor'?'page':undefined} onClick={()=>setPage('editor')}>Rodziny i klasy</button><button aria-current={page==='schedule'?'page':undefined} onClick={()=>setPage('schedule')}>Harmonogram rotacji</button>{page==='editor'&&<RotationIndicator project={location.project}/> }</nav>}
    <main className="rotation-main">
      {busy&&<div className="feedback" role="status"><div><strong>{progress?.phase??'Otwieranie projektu…'}</strong>{progress&&progress.total>0&&<progress value={progress.done} max={progress.total}/>}</div><button onClick={()=>void bridge?.cancel()}>Anuluj</button></div>}
      {error&&<div className="feedback error" role="alert"><span>{error}</span><button aria-label="Zamknij błąd" onClick={()=>setError('')}>Zamknij</button></div>}
      {notice&&<div className="feedback" role="status"><span>{notice}</span><button onClick={()=>setNotice('')}>Zamknij</button></div>}
      {errors.length>0&&<div className="feedback error"><span>{errors.length} błędów w plikach misji blokuje zapis rotacji.</span><button onClick={()=>setDiagnostics(true)}>Sprawdź błędy</button></div>}
      {!view?<section className="start-screen"><div className="start-copy"><h1>Rotacja lootu przed restartem</h1>
        <p>Ustal liczebność przedmiotów i sprawdź podział między warianty. W harmonogramie wybierzesz, kiedy zapisać rotację do XML misji.</p>
        <div className="entry-options">
          <button disabled={busy||!bridge} onClick={()=>void load('mission')}>
            <strong>Wybierz folder misji</strong></button>
            <span>Zacznij od folderu zawierającego cfgeconomycore.xml</span>
          <button disabled={busy||!bridge} onClick={()=>void load('project')}>
            <strong>Otwórz projekt</strong></button>
            <span>Wróć do rodzin i ustawień zapisanych w CE Tailor</span>
        </div>{!bridge&&<p className="muted">Uruchom wersję desktopową, aby pracować na plikach misji.</p>}</div></section>:current&&<>
        {page==='editor'?<><div className="view-title"><div><h1>Rodziny i klasy</h1><p>Kliknij nazwę, aby sprawdzić podział. Zaznacz kilka pozycji, aby je połączyć.</p></div><div className="actions"><button disabled={busy||!available.length} onClick={()=>{setChosen(available.map(a=>a.key));setSuggestions(true);}}>Znajdź rodziny{available.length?` (${number(available.length)})`:''}</button></div></div><RotationEditor report={view.report} state={view.state} set={current} disabled={busy||saving} onCreate={createFamilies} onReload={id=>void save(false,id)} onChange={update} onSetChange={updateSet}/></>:<RotationSchedule onRename={name=>updateSet({...current,name})} set={current} location={location} dirty={dirty} save={()=>save()}/>}
      </>}
    </main>
    {suggestions&&<div className="dialog-backdrop"><section className="rotation-dialog" role="dialog" aria-modal="true" aria-labelledby="families-title"><header><div><h2 id="families-title">Propozycje rodzin</h2><p>Każda rodzina przejmie sumę nominal i min swoich klas.</p></div><button aria-label="Zamknij propozycje" onClick={()=>setSuggestions(false)}>Zamknij</button></header><div className="proposal-filters">
      <label htmlFor="proposal-exclusions">Wyklucz z propozycji</label>
      <button type="button" className="text-button" disabled={!excludeText} onClick={()=>changeExclusions('')}>Wyczyść</button>
      <button type="button" className="text-button" disabled={excludeText===defaultExclusions} onClick={()=>changeExclusions(defaultExclusions)}>Przywróć domyślne</button>
      <textarea id="proposal-exclusions" value={excludeText} rows={3} spellCheck={false} aria-describedby="exclusion-help" onChange={e=>changeExclusions(e.target.value)}/>
      <small id="exclusion-help">Oddziel nazwy spacją lub przecinkiem. * oznacza dowolny ciąg znaków. Jedna pasująca klasa ukrywa całą rodzinę.</small>
    </div>
    <div className="dialog-tools">
      <button disabled={!visible.length} onClick={()=>setChosen([...new Set([...chosen,...visible.map(item=>item.key)])])}>Zaznacz wszystkie</button>
      <button disabled={!selectedProposals.length} onClick={()=>setChosen(chosen.filter(key=>!visibleKeys.has(key)))}>Odznacz</button>
      <span>Wybrano {selectedProposals.length} z {visible.length} · ukryto {available.length-visible.length}</span>
    </div>
    <div className="proposal-list">
      {!visible.length&&<p role="status">Wszystkie propozycje są ukryte. Wyczyść wykluczenia, aby zobaczyć rodziny.</p>}
      {visible.map(item=><label key={item.key}><input type="checkbox" checked={chosenKeys.has(item.key)} onChange={e=>setChosen(e.target.checked?[...chosen,item.key]:chosen.filter(k=>k!==item.key))}/><span><strong>{item.name}</strong><small>{item.members.join(', ')}</small></span></label>)}
    </div>
    <footer><button onClick={()=>setSuggestions(false)}>Anuluj</button><button className="primary" disabled={!selectedProposals.length} onClick={addFamilies}>Utwórz rodziny ({selectedProposals.length})</button></footer></section></div>}
    {diagnostics&&<div className="dialog-backdrop"><section className="rotation-dialog" role="dialog" aria-modal="true" aria-label="Błędy misji"><header><h2>Błędy misji</h2><button onClick={()=>setDiagnostics(false)}>Zamknij</button></header>{errors.map((e,i)=><div className="diagnostic" key={i}><strong>{e.path}</strong><p>{e.message}</p></div>)}</section></div>}
  </div>;
}
