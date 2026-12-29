import { useEffect,useState } from 'react';
import type { AgentConfig } from '../core/agent';
import type { AtlasBridge,ProjectState } from '../core/model';
import { nextRotationSlot } from '../core/rotation-plan';

type Settings = Awaited<ReturnType<AtlasBridge['deploymentSettings']>>;
export function RotationDeploymentView({ config,onConfig,settings,dirty,state,onRefresh }: {
  config: AgentConfig; onConfig(config: AgentConfig): void; settings?: Settings; dirty: boolean; state: ProjectState; onRefresh(): Promise<void>;
}) {
  const [busy,setBusy] = useState(false),[error,setError] = useState(''),[message,setMessage] = useState('');
  const plan = config.restartPlan!;
  const setId = config.rotationSetId ?? (state.sets.length===1 ? state.sets[0].id : '');
  const [times,setTimes] = useState(plan.times.join(', '));
  const savedTimes = plan.times.join(', ');
  useEffect(()=>setTimes(savedTimes),[savedTimes]);
  const disabled = busy || !!settings?.active;
  async function run(work: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await work(); await onRefresh(); } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }
  async function choose(field: 'project'|'target'|'workspace') {
    const selected = await window.atlas!.pickPath('folder');
    if (selected) onConfig({ ...config,[field]: selected });
  }
  let preview: string;
  try {
    const slot = nextRotationSlot({ ...plan,times: times.split(/[\s,;]+/).filter(Boolean) },new Date());
    const format = (at: string) => new Date(at).toLocaleString('pl-PL',{ timeZone: plan.timezone });
    preview = `Najbliższy restart: ${format(slot.restartAt)}. Rotacja od ${format(slot.prepareAt)} (${plan.timezone}).`;
  } catch { preview = 'Podaj poprawne godziny i strefę czasową, aby zobaczyć najbliższą rotację.'; }
  const prepared = settings?.status?.preparedRotation;
  const savedTimezone = settings?.config?.restartPlan?.timezone ?? 'UTC';
  const preparedTime = prepared ? new Date(prepared.restartAt).toLocaleString('pl-PL',{ timeZone: savedTimezone })+' ('+savedTimezone+')' : 'Jeszcze nie przygotowano';
  return <>
    <div className="notice"><span>CE Tailor przygotowuje XML przed zaplanowanymi restartami. Serwer restartuje Twój obecny program. Automat działa po zamknięciu tego okna.</span></div>
    {error && <div className="notice error" role="alert">{error}</div>}{message && <div className="notice" role="status">{message}</div>}
    <div className="deployment-grid"><section className="panel"><h2>Rotacja przed restartami</h2>
      <form className="family-form" onSubmit={event => { event.preventDefault(); void run(async () => {
        const next: AgentConfig = { ...config,rotationOnly: true,rotationSetId: setId,restartOnSetChange: false,startOnLaunch: false,restartPlan: { ...plan,times: times.split(/[\s,;]+/).filter(Boolean).sort() } };
        await window.atlas!.configureDeployment(next); onConfig(next); setMessage('Zapisano godziny restartów. Uruchom automat, aby rotacja działała w tle.');
      }); }}>
        {(['project','target','workspace'] as const).map(field => <label key={field}>{{ project: 'Zapisany katalog projektu CE Tailor',target: 'Docelowa misja serwera',workspace: 'Katalog dziennika i kopii XML' }[field]}<div className="path-control"><input required disabled={disabled} value={config[field]} onChange={event=>onConfig({ ...config,[field]: event.target.value })}/><button type="button" disabled={disabled} onClick={()=>void run(()=>choose(field))}>Wybierz</button></div></label>)}
        <label>Set do rotacji<select aria-label="Set do rotacji" disabled={disabled} value={setId} onChange={event=>onConfig({ ...config,rotationSetId: event.target.value })}><option value="">Według harmonogramu setów</option>{state.sets.map(set=><option key={set.id} value={set.id}>{set.name}</option>)}</select></label>
        <label>Codzienne godziny restartów<input required disabled={disabled} aria-label="Godziny restartów" value={times} placeholder="00:00, 06:00, 12:00, 18:00" onChange={event=>setTimes(event.target.value)}/></label>
        <div className="form-row"><label>Rotacja przed restartem (minuty)<input required disabled={disabled} type="number" min="1" max="120" value={plan.leadMinutes} onChange={event=>onConfig({ ...config,restartPlan: { ...plan,leadMinutes: Number(event.target.value) } })}/></label><label>Strefa czasowa<input required disabled={disabled} value={plan.timezone} onChange={event=>onConfig({ ...config,restartPlan: { ...plan,timezone: event.target.value } })}/></label></div>
        <p className="hint">{preview}</p>
        <p className="hint">Rodzinie ustaw „Losowy podział między warianty na restart” oraz łączny nominal/min. Budżet 2 przy 10 wariantach wybiera dwa różne warianty po 1. „Losowy wariant na cykl” przydziela cały budżet jednemu wariantowi. Ustawienia rodziny zapisujesz raz w projekcie.</p>
        <label>Sprawdzanie planu (sekundy)<input required disabled={disabled} type="number" min="5" max="30" value={config.pollSeconds} onChange={event=>onConfig({ ...config,pollSeconds: Number(event.target.value) })}/></label>
        <button disabled={disabled}>Zapisz harmonogram rotacji</button>
      </form>
      <details><summary>Kontroler procesu serwera</summary><p className="hint">Jeżeli chcesz, aby CE Tailor również zatrzymywał i uruchamiał serwer, skonfiguruj lokalny kontroler.</p><button disabled={disabled} onClick={()=>onConfig({ ...config,rotationOnly: false })}>Przejdź do kontrolera serwera</button></details>
    </section><section className="panel"><div className="section-title"><h2>Stan rotacji</h2><button disabled={busy} onClick={()=>void run(onRefresh)}>Odśwież</button></div>
      <dl className="package-meta"><div><dt>Automat</dt><dd>{settings?.active ? 'Działa w tle' : 'Nie działa'}</dd></div><div><dt>Operacja</dt><dd>{settings?.status?.stage ?? 'Brak obserwacji'}</dd></div><div><dt>Ostatni sygnał</dt><dd>{settings?.status?.heartbeat ?? '—'}</dd></div><div><dt>XML na restart</dt><dd>{preparedTime}</dd></div><div><dt>Przygotowany set</dt><dd>{state.sets.find(s=>s.id===prepared?.setId)?.name ?? prepared?.setId ?? '—'}</dd></div></dl>
      {settings?.status?.error && <p className="danger-text" role="alert">{settings.status.error}</p>}
      <div className="deployment-actions"><button disabled={busy || dirty || !settings?.config?.rotationOnly || settings.active} onClick={()=>void run(async()=>{ await window.atlas!.startAgent(); setMessage('Uruchomiono rotację w tle.'); })}>Uruchom automat rotacji</button><button disabled={busy || !settings?.active} onClick={()=>void run(async()=>{ await window.atlas!.agentCommand('stop'); setMessage('Zlecono zatrzymanie automatu. Serwer działa dalej.'); })}>Zatrzymaj automat rotacji</button></div>
      {dirty && <p className="hint">Zapisz projekt. Automat odczytuje rodziny i sety z zapisanego projektu.</p>}
      <p className="hint">Set jest wybierany na godzinę restartu. Losowanie zostaje utrwalone przed zapisem XML i nie zmienia się przy odświeżeniu ani ponownym uruchomieniu automatu. Kolejne losowanie może powtórzyć poprzedni skład.</p>
      <p className="hint">Komputer i automat muszą działać przed restartem. Pominięte terminy nie są nadrabiane po czasie. CE Tailor nie potwierdza faktycznego restartu ani wczytania plików przez serwer. Istniejący loot pozostaje w zapisie świata.</p>
      <div className="deployment-actions"><button disabled={busy || !settings?.config?.rotationOnly} onClick={()=>void run(async()=>{ await window.atlas!.setAgentAutostart(true); setMessage('Włączono autostart po zalogowaniu do Windows.'); })}>Włącz autostart po zalogowaniu</button><button disabled={busy} onClick={()=>void run(async()=>{ await window.atlas!.setAgentAutostart(false); setMessage('Wyłączono autostart.'); })}>Wyłącz autostart</button></div>
    </section></div>
  </>;
}
