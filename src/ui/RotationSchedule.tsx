import {EditableTitle} from './EditableTitle';
import {useEffect,useRef,useState} from 'react';
import type {EconomySet,AtlasBridge} from '../core/model';
import type {AgentConfig} from '../core/agent';
import type { RotationEvent } from '../core/activity';
import {rotationHealth,healthLabels} from '../core/activity-view';
import {nextRotationSlot} from '../core/rotation-plan';

type Settings=Awaited<ReturnType<AtlasBridge['deploymentSettings']>>;
export function RotationSchedule({set,location,dirty,save,onRename,visible,onDraft}:{visible:boolean;onDraft:(value:boolean)=>void;onRename:(name:string)=>void;set:EconomySet;location:{project?:string;mission?:string};dirty:boolean;save:()=>Promise<boolean>}){
  const [settings,setSettings]=useState<Settings>(),[target,setTarget]=useState(location.mission??''),[times,setTimes]=useState('00:00, 06:00, 12:00, 18:00'),[lead,setLead]=useState(5),[timezone,setTimezone]=useState('Europe/Warsaw');
  const [working,setWorking]=useState(false),[changed,setChanged]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[now,setNow]=useState(new Date());
  const [testAt,planTest]=useState<number>();
  const testPending=testAt!==undefined;
  const [previewAt,preview]=useState(0);
  const localClock=(stamp:number)=>new Date(stamp).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const [events,setEvents]=useState<RotationEvent[]>([]);
  const [logError,setLogError]=useState('');
  async function loadEvents(){
    try { setEvents(await window.atlas!.rotationEvents(set.id));setLogError(''); }
    catch (e) {setLogError(String(e));}
  }
  useEffect(()=>{
    if(!visible)return;
    setEvents([]);
    void loadEvents();
    const timer=setInterval(()=>void loadEvents(),5000);
    return ()=>clearInterval(timer);
  },[location.project,set.id,visible]);
  const initialized=useRef(false),identity=useRef(location.project);
  if(identity.current!==location.project){identity.current=location.project;initialized.current=false;}
  async function refresh(){const next=await window.atlas!.deploymentSettings();setSettings(next);setNow(new Date());if(!initialized.current&&!changed){initialized.current=true;const config=next.config;if(config&&(!location.project||config.project.toLowerCase()===location.project.replaceAll('/','\\').toLowerCase()||config.project.replaceAll('\\','/').toLowerCase()===location.project.replaceAll('\\','/').toLowerCase())){setTarget(config.target);setTimes(config.restartPlan?.times.join(', ')??'');setLead(config.restartPlan?.leadMinutes??5);setTimezone(config.restartPlan?.timezone??'Europe/Warsaw');}else if(location.mission)setTarget(location.mission);}}
  useEffect(()=>{if(!visible)return;let mounted=true;const read=async()=>{try{if(mounted)await refresh();}catch(e){if(mounted)setError(String(e));}};void read();const timer=setInterval(()=>void read(),2000);return()=>{mounted=false;clearInterval(timer);};},[location.project,visible]);
  const own=settings?.config?.project.replaceAll('\\','/').toLowerCase()===location.project?.replaceAll('\\','/').toLowerCase();
  const active=!!settings?.active,locked=active||working||testPending||!settings;
  const plan={timezone,times:[...new Set(times.split(/[\s,;]+/).filter(Boolean))].sort(),leadMinutes:lead};
  const format=(at:string)=>{try{return new Date(at).toLocaleString('pl-PL',{timeZone:timezone,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});}catch{return 'Nieprawidłowa strefa czasowa';}};
  let slot:ReturnType<typeof nextRotationSlot>|undefined,planError='';try{slot=nextRotationSlot(plan,now);}catch(e){planError=e instanceof Error?e.message:String(e);}
  function edit(work:()=>void){work();setChanged(true);onDraft(true);setError('');}
  async function run(work:()=>Promise<void>){setWorking(true);setError('');setMessage('');try{await work();await refresh();}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setWorking(false);void loadEvents();}}
  async function savePlan(){
    if((dirty||!location.project)&&!await save())throw Error('Zapisz projekt, aby uruchomić rotację.');
    const current=await window.atlas!.projectLocation();if(!current.project)throw Error('Projekt nie ma jeszcze katalogu zapisu.');
    if(!target.trim())throw Error('Wybierz folder misji docelowej.');
    const config:AgentConfig={version:1,rotationOnly:true,rotationSetId:set.id,restartPlan:plan,project:current.project,target:target.trim(),workspace:own&&settings?.config?settings.config.workspace:(settings?.configFile.replace(/agent\.json$/,'workspace-'+set.id)??current.project+'/rotation-runtime'),process:{executable:'',args:[],cwd:'',stopTimeoutMs:120000},restartOnSetChange:false,startOnLaunch:false,pollSeconds:5};
    await window.atlas!.configureDeployment(config);setChanged(false);onDraft(false);return config;
  }
  async function applyNow(){
    if((dirty||!location.project)&&!await save())throw Error('Zapisz projekt, aby zastosować konfigurację.');
    const result=await window.atlas!.applyRotationNow(set.id,target.trim());
    setMessage(`Zapisano konfigurację „${set.name}” w ${target.trim()}. Zmienione pliki: ${result.changedFiles}.`);
  }
  useEffect(()=>{
    if(!testAt)return;
    if(!visible||active||dirty||!location.project){
      preview(Date.now()+60000);
      planTest(undefined);
      setMessage('Anulowano zapis próbny.');
      return;
    }
    const timer=setTimeout(()=>{
      planTest(undefined);preview(Date.now()+60000);
      if(Date.now()>testAt+15000){setError('Termin testu minął. Pliki pozostały bez zmian.');return;}
      void run(async()=>{
        const status=await window.atlas!.deploymentSettings();
        if(status.active)throw Error('Anulowano test, stan rotacji uległ zmianie.');
        await applyNow();
      });
    },Math.max(0,testAt-Date.now()));
    return ()=>clearTimeout(timer);
  },[visible,active,dirty,location.project,testAt,set.id]);
  const prepared=own?settings?.status?.preparedRotation:undefined;
  const health=rotationHealth(active,settings?.status,settings?.config?.pollSeconds,now.getTime());
  const live=active && own;
  const status=live?settings?.status:undefined;
  const savedZone=own?settings?.config?.restartPlan?.timezone:undefined;
  const displayTime=(at:string)=>new Date(at).toLocaleString('pl-PL',{timeZone:savedZone||'Europe/Warsaw',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const next=live?status?.nextRotation:slot;
  const ready=!!(live && prepared && prepared.restartAt===next?.restartAt);
  const [discord,setDiscord]=useState<Awaited<ReturnType<NonNullable<typeof window.atlas>['discord']>>>();
  const webhook=useRef<HTMLInputElement>(null);
  async function report(action:string){
    const value=action==='connect'?webhook.current?.value??'':'';
    if(action==='connect'&&webhook.current)webhook.current.value='';
    try{
      setDiscord(await window.atlas!.discord(action,value,target,set.id));
      if(action==='test'){
        void loadEvents();
        setTimeout(()=>void report('status'),4500);
      }
    }
    catch{setError('Sprawdź adres webhooka Discord i magazyn poświadczeń Windows.');}
  }
  useEffect(()=>{
    if(!visible||!location.project)return;
    void report('status');
    const timer=setInterval(()=>void report('status'),15000);
    return ()=>clearInterval(timer);
  },[location.project,set.id,visible]);
  const eventTime=(at:string)=>Number.isFinite(Date.parse(at))?displayTime(at):at;
  const last=events.find(event=>(event.kind==='manual'||event.kind==='scheduled') && event.target.toLowerCase().replaceAll('\\','/')===target.trim().toLowerCase().replaceAll('\\','/'));
  return <>
    {testPending&&<div className="feedback" role="status"><span>Test o {localClock(testAt)} · {target}</span><button type="button" onClick={()=>{planTest(undefined);preview(Date.now()+60000);}}>Anuluj test</button></div>}
    <div className="view-title"><h1>Harmonogram rotacji</h1>{changed&&<strong role="status">Niezapisany harmonogram</strong>}
      <span className={'agent-state '+(live?health:'')}>{!settings?'Sprawdzanie…':active&&!own?'Działa automat innego projektu':healthLabels[health]}</span>
    </div>

    {error&&<div className="feedback error" role="alert">{error}</div>}{message&&<div className="feedback" role="status">{message}</div>}
    <div className="schedule-layout"><div className="schedule-left"><form className="schedule-form" onSubmit={e=>{e.preventDefault();if(locked||planError)return;void run(async()=>{await savePlan();setMessage('Zapisano harmonogram.');});}}>
      <section><div className="section-heading"><div><h2>Misja docelowa</h2></div></div><label>Folder misji<div className="folder-field"><input aria-label="Folder misji docelowej" value={target} disabled={locked} onChange={e=>edit(()=>setTarget(e.target.value))} placeholder="Wybierz folder z cfgeconomycore.xml"/><button type="button" disabled={locked} onClick={()=>void run(async()=>{const chosen=await window.atlas!.pickPath('folder');if(chosen)edit(()=>setTarget(chosen));})}>Wybierz folder</button></div></label><div className="configuration-name"><span>Konfiguracja</span><EditableTitle key={set.id} subject="konfiguracji" name={set.name} rename={onRename} disabled={locked}/></div><button type="button" disabled={locked||!target.trim()} onClick={()=>void run(applyNow)}>Wylosuj i zapisz do misji docelowej</button>
      <p className="field-help">Folder zapisu XML: {target.trim()||'wybierz folder'}</p>
      <details className="test-plan" onToggle={e=>{if(e.currentTarget.open&&!testAt)preview(Date.now()+60000);}}><summary>Jednorazowy test zapisu</summary>
      <p>Test zapisze XML w wybranej misji. Zmiana zakładki lub zamknięcie aplikacji anuluje test.</p>
      {!testPending&&<>
      <p>Czas lokalny komputera · {target||'wybierz folder'}</p>
      {(dirty||!location.project)&&<p>Najpierw zapisz projekt.</p>}
      <button type="button" disabled={locked} onClick={()=>preview(Date.now()+60000)}>Ustaw czas za minutę</button>
      <button type="button" disabled={locked||dirty||!location.project||!target.trim()||previewAt<=now.getTime()+5000} onClick={()=>{if(previewAt>Date.now()+5000)planTest(previewAt);else preview(Date.now()+60000);}}>Zaplanuj zapis o {localClock(previewAt)}</button></>}
      </details><p className="field-help">{active?'Zatrzymaj rotację przed ręcznym zapisem.':'Losuje warianty i zapisuje XML od razu. Serwer odczyta pliki przy starcie.'}</p></section>
      <section><div className="section-heading"><div><h2>Godziny restartów</h2><p>Restart serwera wykonuje zewnętrzny program.</p></div></div><label>Codzienne godziny<input aria-label="Godziny restartów" value={times} disabled={locked} onChange={e=>edit(()=>setTimes(e.target.value))} placeholder="00:00, 06:00, 12:00, 18:00"/></label><div className="form-two"><label>Wyprzedzenie zapisu<select aria-label="Wyprzedzenie zapisu" value={lead} disabled={locked} onChange={e=>edit(()=>setLead(Number(e.target.value)))}>{[1,2,3,5,10,15,30].map(n=><option key={n} value={n}>{n} min</option>)}</select></label><label>Strefa czasowa<input aria-label="Strefa czasowa" value={timezone} disabled={locked} onChange={e=>edit(()=>setTimezone(e.target.value))}/></label></div>{planError&&<p className="error-text" role="alert">{planError}</p>}</section>
      <section className="schedule-submit"><button type="submit" disabled={locked||!!planError}>Zapisz harmonogram</button><span>{changed?'':settings?.config&&own?'Harmonogram zapisany':'Uzupełnij folder i godziny'}</span></section>
      <details className="technical-details"><summary>Folder projektu i kopie XML</summary><dl><div><dt>Projekt</dt><dd>{location.project??'Wybierzesz przy pierwszym zapisie'}</dd></div><div><dt>Kopie i dziennik</dt><dd>{own?settings?.config?.workspace:'Tworzone automatycznie przy zapisie harmonogramu'}</dd></div></dl></details>
        </form>
    {location.project&&<section className="discord-panel">
      <header>
        <h2>Discord</h2>
        <span className={'agent-state '+(!discord?'':discord.paused?'blocked':'running')}>
          {!discord?'Odłączony':discord.paused?'Błąd dostępu · wysyłka wstrzymana':'Podłączony'}
        </span>
      </header>
      <div className="folder-field">
      <input type="password" autoComplete="off" ref={webhook} placeholder="Webhook Discord" aria-label="Webhook Discord"/>
      <button onClick={()=>report('connect')}>{discord?'Zmień kanał':'Podłącz'}</button>
      </div>
      {discord&&<div className="discord-options">
        <p>Ostatnia wysyłka {discord.last?eventTime(discord.last):'—'} · W kolejce {discord.pending}</p>
        <div className="discord-notifications">
          <strong>Kiedy wysłać powiadomienie na Discord?</strong>
          <label><input type="checkbox" checked={discord.plans} onChange={()=>report('plans')}/>Po zapisaniu zmian w harmonogramie rotacji</label>
          <label><input type="checkbox" checked={discord.deploy} onChange={()=>report('deploy')}/>Po zapisaniu plików CE w folderze misji (ręcznie lub automatycznie)</label>
          {discord.deploy&&<label className="discord-attachment"><input type="checkbox" checked={discord.attachments} onChange={()=>report('attachments')}/>Dołącz do wiadomości zmienione pliki XML</label>}
        </div>
        <button disabled={discord.paused||discord.pending>0} onClick={()=>report('test')}>{discord.pending?'Oczekiwanie na wysyłkę…':'Wyślij test'}</button>
        {!!discord.failed&&<button onClick={()=>report('retry')}>Ponów wysyłkę ({discord.failed})</button>}
        {discord.failure&&<p role="alert" className="error-text">{discord.failure}</p>}
      </div>}
    </section>}
    </div><aside className="schedule-status"><section className="next-write">
        <span>{live?(ready?'XML gotowy na restart':'Planowany zapis XML'):'Podgląd zapisu XML'}</span>
        <strong>{next?format(ready?next.restartAt:next.prepareAt):'—'}</strong>
        <p>{!next?(live?'Pobieranie terminu…':'Sprawdź godziny restartów.'):ready?timezone:`Restart ${format(next.restartAt)} · ${timezone}`}</p>
        <button className="primary" disabled={!settings||working||testPending||active&&!own||!active&&(!!planError||!target.trim())} onClick={()=>void run(async()=>{if(active){await window.atlas!.agentCommand('stop');}else{await savePlan();await window.atlas!.startAgent();}})}>{active&&own?'Zatrzymaj rotację':changed?'Zapisz i uruchom rotację':'Uruchom rotację'}</button><p className="field-help">Zamknij okno, by zwinąć je do zasobnika Windows. Kliknij ikonę zegara, by wrócić.</p></section>
      <section className="last-write"><h2>Stan rotacji</h2>
        <dl>
          <div><dt>Ostatni zapis XML</dt><dd>{last?displayTime(last.at):'Brak wpisów'}</dd></div>
          <div><dt>Konfiguracja na restart</dt><dd>{prepared?displayTime(prepared.restartAt):'Jeszcze nie zapisano'}</dd></div>
          {status&&<div><dt>Ostatni sygnał · PID {status.pid}</dt><dd>{displayTime(status.heartbeat)}</dd></div>}
        </dl>
        {live&&health==='stale'&&<p role="alert" className="error-text">Automat przestał zgłaszać stan. Sprawdź dziennik.</p>}
        {status?.error&&<p className="error-text" role="alert">{status.error}</p>}
      </section>
      <section className="event-log"><h2>Dziennik zdarzeń</h2><p className="field-help">Do 50 ostatnich wpisów · {savedZone||'Europe/Warsaw'}</p>
        {logError&&<p role="alert" className="error-text">{logError}</p>}
        {!events.length&&!logError&&<p className="field-help">Brak zdarzeń dla tego projektu.</p>}
        <ol>{events.map((event,index)=><li key={event.at+index} className={event.kind}>
          <time dateTime={event.at}>{eventTime(event.at)}</time>
          <div>{event.kind==='scheduled'&&event.cycle?.startsWith('planned-restart:')?'Zapis na restart '+eventTime(event.cycle.slice(16))+' · '+event.message.split(' · ').at(-1):event.message}</div>
          <details><summary>Szczegóły</summary><div>{event.target}</div>{event.cycle&&<code>{event.cycle}</code>}{event.release&&<code>{event.release}</code>}</details>
        </li>)}</ol>
      </section>
    </aside></div>
  </>;
}
