import { useMemo, useState } from 'react';
import type { ProjectState, ScheduleWindow } from '../core/model';
import { upcoming, validateSchedule } from '../core/schedule';
import { Empty } from './shared';
import { WeekPlan } from './WeekPlan';
const days = ['Nd','Pn','Wt','Śr','Cz','Pt','So'];
const blank = (): Omit<ScheduleWindow,'id'> => ({ setId: '', days: [1,2,3,4,5], start: '18:00', end: '22:00', priority: 1 });
export function ScheduleView({ state, onChange }: { state: ProjectState; onChange: (state: ProjectState) => void }) {
  const [draft,setDraft] = useState(blank);
  const [editing,setEditing] = useState('');
  const [timezone,setTimezone] = useState(state.schedule.timezone);
  const [error,setError] = useState('');
  const [now,setNow] = useState(() => new Date());
  const transitions = useMemo(() => {
    try { return upcoming(state.schedule,now,168); } catch { return []; }
  },[state.schedule,now]);
  function commit(schedule: ProjectState['schedule']) {
    try { validateSchedule(schedule,state.sets.map(set => set.id)); onChange({ ...state,schedule }); setError(''); return true; }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); return false; }
  }
  function add() {
    const item: ScheduleWindow = { ...draft,setId: draft.setId || state.sets[0]?.id || '',id: editing || crypto.randomUUID() };
    if (commit({ ...state.schedule,windows: [...state.schedule.windows.filter(w => w.id !== editing),item] })) { setDraft(blank()); setEditing(''); }
  }
  return <><div className="notice">Harmonogram określa wybór setu. Automatyczne wykonanie wymaga skonfigurowania i uruchomienia kontrolera w „Wdrożenia lokalne”.</div><WeekPlan state={state} onEdit={item => { setEditing(item.id); setDraft({ ...item,days: [...item.days] }); }} /><div className="schedule-grid"><section className="panel"><h2>Reguły obowiązywania</h2><div className="toolbar"><label>Strefa IANA<input value={timezone} onChange={event => setTimezone(event.target.value)} placeholder="Europe/Warsaw" /></label><button onClick={() => commit({ ...state.schedule,timezone })}>Ustaw strefę</button><label>Poza oknami<select value={state.schedule.fallback ?? ''} onChange={event => commit({ ...state.schedule,fallback: event.target.value || undefined })}><option value="">Bez wdrożenia</option>{state.sets.map(set => <option key={set.id} value={set.id}>{set.name}</option>)}</select></label></div>
      {state.sets.length ? <form onSubmit={event => { event.preventDefault(); add(); }} className="schedule-form"><label>Set<select value={draft.setId || state.sets[0]?.id} onChange={event => setDraft({ ...draft,setId: event.target.value })}>{state.sets.map(set => <option key={set.id} value={set.id}>{set.name}</option>)}</select></label><fieldset><legend>Dni początku okna</legend><div className="day-picker">{[1,2,3,4,5,6,0].map(day => <label key={day}><input type="checkbox" checked={draft.days.includes(day)} onChange={event => setDraft({ ...draft,days: event.target.checked ? [...draft.days,day] : draft.days.filter(n => n !== day) })} />{days[day]}</label>)}</div></fieldset><div className="form-row"><label>Od godziny<input type="time" required value={draft.start} onChange={event => setDraft({ ...draft,start: event.target.value })} /></label><label>Do godziny<input required value={draft.end} onChange={event => setDraft({ ...draft,end: event.target.value })} placeholder="22:00 lub 24:00" /></label><label>Priorytet<input type="number" step="1" required value={draft.priority} onChange={event => setDraft({ ...draft,priority: Number(event.target.value) })} /></label></div><div className="form-row"><label>Od daty (opcjonalnie)<input type="date" value={draft.dateFrom ?? ''} onChange={event => setDraft({ ...draft,dateFrom: event.target.value || undefined })} /></label><label>Do daty włącznie<input type="date" value={draft.dateTo ?? ''} onChange={event => setDraft({ ...draft,dateTo: event.target.value || undefined })} /></label></div><button className="primary">{editing ? 'Zapisz okno' : 'Dodaj okno'}</button>{editing && <button type="button" onClick={() => { setEditing(''); setDraft(blank()); }}>Anuluj edycję</button>}</form> : <Empty title="Najpierw utwórz set">Sety wskazujesz nazwą, a harmonogram zachowuje ich stałe identyfikatory.</Empty>}
      {error && <p className="danger-text" role="alert">{error}</p>}
      <p className="hint">Okna są otwarte na końcu. Np. poniedziałek 22:00–02:00 obejmuje też wtorek do 02:00. Powtórzona godzina przy zmianie czasu obowiązuje dwukrotnie; pominięta nie występuje.</p>
    </section><section className="panel"><div className="section-title"><h2>Najbliższe 7 dni</h2><button onClick={() => setNow(new Date())}>Odśwież</button></div><p>{state.schedule.timezone} · {now.toLocaleString('pl-PL',{ timeZone: state.schedule.timezone })}</p><ol className="timeline">{transitions.map((item,index) => <li key={item.at}><time dateTime={item.at}>{index === 0 ? 'Teraz' : new Date(item.at).toLocaleString('pl-PL',{ timeZone: state.schedule.timezone })}</time><strong className={item.conflict.length ? 'danger-text' : ''}>{item.conflict.length ? 'Konflikt okien — brak wyboru' : state.sets.find(set => set.id === item.setId)?.name ?? 'Bez automatycznego wdrożenia'}</strong><small>{item.at} · UTC</small></li>)}</ol><p className="hint">Wyższy priorytet wygrywa. Dwa aktywne okna z równym priorytetem oznaczają konflikt.</p></section></div>
    <section className="panel"><h2>Zapisane okna</h2>{state.schedule.windows.length ? <div className="table-scroll"><table><thead><tr><th>Set</th><th>Dni</th><th>Godziny</th><th>Daty</th><th className="numeric">Priorytet</th><th /></tr></thead><tbody>{state.schedule.windows.map(item => <tr key={item.id}><td>{state.sets.find(set => set.id === item.setId)?.name ?? 'Nieznany set'}</td><td>{item.days.map(day => days[day]).join(', ')}</td><td>{item.start}–{item.end}</td><td>{item.dateFrom ?? 'bez początku'} / {item.dateTo ?? 'bez końca'}</td><td className="numeric">{item.priority}</td><td><button onClick={() => { setEditing(item.id); setDraft({ ...item,days: [...item.days] }); }}>Edytuj okno</button><button onClick={() => commit({ ...state.schedule,windows: state.schedule.windows.filter(window => window.id !== item.id) })}>Usuń okno</button></td></tr>)}</tbody></table></div> : <p>Brak okien. Obowiązuje wybrana polityka poza oknami.</p>}</section>
  </>;
}
