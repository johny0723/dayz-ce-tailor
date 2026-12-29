import { useMemo, useState } from 'react';
import type { EconomySet, MissionReport, ProjectState, Reference, VariantFamily, VariantPool } from '../core/model';
import { poolAllocations, validateFamilies } from '../core/policies';
import { Empty, number } from './shared';
import { FamilyBatch } from './FamilyBatch';
import { matches } from '../core/resolution';
const names = (text: string) => [...new Set(text.split(/[\s,;]+/).filter(Boolean))];
export function FamiliesView({ report,state,set,onChange }: { report: MissionReport; state: ProjectState; set?: EconomySet; onChange: (state: ProjectState) => void }) {
  const [acceptedQuery,setAcceptedQuery] = useState('');
  const [acceptedPage,setAcceptedPage] = useState(0);
  const [acceptedOpen,setAcceptedOpen] = useState(false);
  const [manualOpen,setManualOpen] = useState(false);
  const accepted = useMemo(() => (state.families ?? []).filter(f => (f.name+' '+f.members.join(' ')).toLowerCase().includes(acceptedQuery.toLowerCase())),[state.families,acceptedQuery]);
  const familyPage = Math.min(acceptedPage,Math.max(0,Math.ceil(accepted.length/25)-1));
  const [editing,setEditing] = useState('');
  const [name,setName] = useState('');
  const [members,setMembers] = useState('');
  const [excluded,setExcluded] = useState('');
  const [discover,setDiscover] = useState(false);
  const [error,setError] = useState('');
  const [familyId,setFamilyId] = useState('');
  const [poolName,setPoolName] = useState('');
  const [policy,setPolicy] = useState<VariantPool['policy']>('random-split');
  const [fixed,setFixed] = useState('');
  const [nominal,setNominal] = useState('1');
  const [minimum,setMinimum] = useState('0');
  const [includeNew,setIncludeNew] = useState(false);
  const [spawnBase,setSpawnBase] = useState('');
  const [allSets,setAllSets] = useState(false);
  const [from,setFrom] = useState('');
  const [to,setTo] = useState('');
  const [routes,setRoutes] = useState<Reference['route'][]>(['attachments','cargo']);
  const family = state.families?.find(f => f.id === familyId) ?? state.families?.[0];
  const eligible = family?.members.filter(name => !family.excluded.includes(name) && report.types.some(t => t.name === name)) ?? [];
  const saveSet = (next: EconomySet) => onChange({ ...state,sets: state.sets.map(item => item.id === next.id ? next : item) });
  function saveFamily() {
    try {
      const old = state.families?.find(f => f.id === editing);
      const family: VariantFamily = { ...old,id: old?.id ?? crypto.randomUUID(),name: name.trim(),members: names(members),excluded: names(excluded),evidence: old?.evidence ?? 'manual',discoverNew: discover };
      family.members = family.members.filter(name => !family.excluded.includes(name));
      const next = [...(state.families ?? []).filter(f => f.id !== family.id),family]; validateFamilies(next);
      onChange({ ...state,families: next }); setError(''); setEditing(''); setName(''); setMembers(''); setExcluded(''); setDiscover(false);
    } catch (error) { setError(String(error)); }
  }
  function createPool() {
    if (!set || !family) return;
    try {
      const pool: VariantPool = { id: crypto.randomUUID(),name: poolName.trim(),familyId: family.id,members: eligible,autoInclude: includeNew,policy,selected: fixed || eligible[0],cycleId: crypto.randomUUID(),nominal: Number(nominal),min: Number(minimum),spawnBase: spawnBase || family.members.find(n => n === family.name) || eligible[0] };
      if (!pool.name || !nominal.trim() || !minimum.trim()) throw new Error('Podaj nazwę puli i całkowite budżety.');
      poolAllocations(pool,state.excludedSuffixes);
      if (set.pools?.some(existing => existing.members.some(name => pool.members.includes(name)))) throw new Error('Klasa należy już do innej puli w tym secie.');
      const targets = allSets ? state.sets : [set];
      for (const target of targets) if (target.pools?.some(p => p.members.some(n => pool.members.some(m => m.toLowerCase() === n.toLowerCase())))) throw new Error('Klasa należy już do puli w secie ' + target.name);
      const targetIds = new Set(targets.map(s => s.id));
      const next = state.sets.map(target => {
        if (!targetIds.has(target.id)) return target;
        const rules = target.rules.flatMap(rule => {
          if (rule.changes.nominal === undefined && rule.changes.min === undefined) return [rule];
          const members = new Set(pool.members.map(n => n.toLowerCase()));
          const remaining = report.types.filter(t => matches(t,rule.selector) && !members.has(t.name.toLowerCase())).map(t => t.id);
          const { nominal: ignoredNominal,min: ignoredMin,...other } = rule.changes;
          return [...(remaining.length ? [{ ...rule,selector: { ids: remaining } }] : []),...(Object.keys(other).length ? [{ ...rule,id: crypto.randomUUID(),changes: other }] : [])];
        });
        return { ...target,rules,pools: [...(target.pools ?? []),{ ...pool,id: crypto.randomUUID(),cycleId: crypto.randomUUID() }] };
      });
      onChange({ ...state,sets: next }); setPoolName(''); setError('');
    } catch (error) { setError(String(error)); }
  }
  return <>
    {error && <div className="notice error" role="alert">{error}<button onClick={() => setError('')}>Zamknij</button></div>}
    <FamilyBatch report={report} state={state} onChange={onChange} />
    <details className="panel accepted-families" open={acceptedOpen} onToggle={e => setAcceptedOpen(e.currentTarget.open)}><summary>Przyjęte rodziny ({state.families?.length ?? 0})</summary>{acceptedOpen && <><div className="toolbar"><label>Szukaj przyjętej rodziny<input value={acceptedQuery} onChange={e => { setAcceptedQuery(e.target.value); setAcceptedPage(0); }} /></label><span>{accepted.length} wyników</span></div><div className="table-scroll"><table><thead><tr><th>Rodzina</th><th>Warianty</th><th>Wyjątki</th><th>Działania</th></tr></thead><tbody>{accepted.slice(familyPage*25,(familyPage+1)*25).map(item => <tr className="family-row" key={item.id}><td><strong>{item.name}</strong></td><td>{item.members.join(', ')}</td><td>{item.excluded.join(', ') || 'Brak'}</td><td><button onClick={() => { setEditing(item.id); setName(item.name); setMembers(item.members.join('\n')); setExcluded(item.excluded.join('\n')); setDiscover(item.discoverNew); setManualOpen(true); requestAnimationFrame(() => document.getElementById('manual-family-editor')?.scrollIntoView({ block: 'center' })); }}>Edytuj rodzinę</button><button disabled={state.sets.some(s => s.pools?.some(p => p.familyId === item.id))} onClick={() => onChange({ ...state,families: state.families!.filter(f => f.id !== item.id) })}>Usuń rodzinę</button></td></tr>)}</tbody></table></div><div className="pager"><button disabled={!familyPage} onClick={() => setAcceptedPage(familyPage-1)}>Poprzednie rodziny</button><span>Strona {familyPage+1} z {Math.max(1,Math.ceil(accepted.length/25))}</span><button disabled={(familyPage+1)*25>=accepted.length} onClick={() => setAcceptedPage(familyPage+1)}>Następne rodziny</button></div></>}</details>
    <details id="manual-family-editor" className="panel" open={manualOpen || !!editing} onToggle={e => setManualOpen(e.currentTarget.open)}><summary>{editing ? 'Edycja rodziny' : 'Dodaj rodzinę ręcznie'}</summary><form className="family-form" onSubmit={event => { event.preventDefault(); saveFamily(); }}><label>Nazwa rodziny<input required value={name} onChange={event => setName(event.target.value)} /></label><label>Klasy (po jednej lub po przecinku)<textarea required value={members} onChange={event => setMembers(event.target.value)} rows={4} /></label><label>Ręczne wykluczenia<textarea value={excluded} onChange={event => setExcluded(event.target.value)} rows={2} /></label><label className="inline-check"><input type="checkbox" checked={discover} onChange={event => setDiscover(event.target.checked)} />Wykrywaj nowych członków po aktualizacji katalogu</label><button>{editing ? 'Zapisz rodzinę' : 'Utwórz rodzinę ręcznie'}</button></form></details>
    <section className="panel"><h2>Pule wybranego setu</h2>{set ? <><p>Set: {set.name}. Nieaktywne warianty puli otrzymują nominal/min = 0. Lifetime, restock i wyposażenie zachowują własne wartości. Filtry oraz flagi count/deloot pochodzą z wybranej wspólnej bazy; bez bazy pozostają własne. Przedmioty już obecne w świecie pozostają.</p><form className="pool-form" onSubmit={event => { event.preventDefault(); createPool(); }}><label>Nazwa puli<input required value={poolName} onChange={event => setPoolName(event.target.value)} /></label><label>Rodzina<select value={family?.id ?? ''} onChange={event => { setFamilyId(event.target.value); setFixed(''); setSpawnBase(''); }}><option value="" disabled>Wybierz rodzinę</option>{state.families?.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label>Wspólna baza spawnu<select value={spawnBase || family?.members.find(n => n === family.name) || eligible[0] || ''} onChange={e => setSpawnBase(e.target.value)}>{eligible.map(n => <option key={n}>{n}</option>)}</select></label><label>Polityka<select value={policy} onChange={event => setPolicy(event.target.value as VariantPool['policy'])}><option value="random-split">Losowy podział między warianty na restart</option><option value="split">Podział budżetu</option><option value="fixed">Stały wariant</option><option value="rotation">Rotacja dla cyklu wydania</option></select></label>{policy === 'fixed' && <label>Wariant<select value={fixed || eligible[0] || ''} onChange={event => setFixed(event.target.value)}>{eligible.map(name => <option key={name}>{name}</option>)}</select></label>}<label>Łączne nominal<input type="number" min="0" step="1" required value={nominal} onChange={event => setNominal(event.target.value)} /></label><label>Łączne min<input type="number" min="0" step="1" required value={minimum} onChange={event => setMinimum(event.target.value)} /></label><label className="inline-check"><input type="checkbox" checked={includeNew} onChange={event => setIncludeNew(event.target.checked)} />Dołączaj nowe aktywne definicje rodziny do tej puli</label><label className="inline-check"><input type="checkbox" checked={allSets} onChange={e => setAllSets(e.target.checked)} />Utwórz w każdym secie</label><p>Budżet puli zastąpi reguły nominal/min jej członków. Wspólna baza kopiuje category, tag, usage, value i wszystkie flags (w tym deloot/count). Lifetime, restock, ilość zawartości i wyposażenie zachowują ustawienia wariantu.</p><button disabled={!eligible.length}>Utwórz pulę</button></form><p className="hint">Pula obejmie {eligible.length} aktywnych klas. Samo wykrycie nowej rodziny lub skórki nie aktywuje jej w puli. Podział nie daje wspólnego licznika CE ani równoważnej dynamiki restock.</p>
      {set.pools?.map(pool => {
        let allocation: ReturnType<typeof poolAllocations> = {}; let invalid = '';
        try { allocation = poolAllocations(pool,set.excludedSuffixes); } catch (error) { invalid = String(error); }
        return <article className="pool-result" key={pool.id}><div className="section-title"><h2>{pool.name} · {pool.policy}</h2><div className="actions wrap">{(pool.policy === 'rotation' || pool.policy === 'random-split') && <button onClick={() => saveSet({ ...set,pools: set.pools!.map(p => p.id === pool.id ? { ...p,cycleId: crypto.randomUUID() } : p) })}>Nowy cykl rotacji</button>}<button onClick={() => saveSet({ ...set,pools: set.pools!.filter(p => p.id !== pool.id) })}>Usuń pulę</button></div></div>{invalid ? <p className="danger-text">{invalid}</p> : <div className="table-scroll"><table><thead><tr><th>Wariant</th><th className="numeric">Nominal</th><th className="numeric">Min</th></tr></thead><tbody>{Object.entries(allocation).map(([name,value]) => <tr key={name}><td>{name}</td><td className="numeric">{number(value.nominal)}</td><td className="numeric">{number(value.min)}</td></tr>)}</tbody></table></div>}<label>Baza spawnu<select value={pool.spawnBase ?? ''} onChange={e => saveSet({ ...set,pools: set.pools!.map(p => p.id === pool.id ? { ...p,spawnBase: e.target.value || undefined } : p) })}><option value="">Własne profile wariantów</option>{report.types.filter(t => pool.members.includes(t.name)).map(t => <option key={t.id} value={t.name}>{t.name}</option>)}</select></label><p className="hint">Cykl {pool.cycleId}. Ponowny eksport tego samego cyklu zachowuje wybór.</p></article>;
      })}</> : <Empty title="Wybierz lub utwórz set">Pule są niezależne od nazw i harmonogramów setów.</Empty>}</section>
    {set && <section className="panel"><h2>Kontrolowane podmiany odwołań</h2><p>Zmiana obejmuje wyłącznie rozpoznane odwołania w wybranych drogach. Nie zmienia nazw definicji types, szans ani nierozpoznanego kodu skryptów.</p><form className="pool-form" onSubmit={event => { event.preventDefault(); if (!/^[A-Za-z0-9_]+$/.test(from) || !/^[A-Za-z0-9_]+$/.test(to) || from.toLowerCase()===to.toLowerCase() || !routes.length || set.substitutions?.some(s => s.from.toLowerCase()===from.toLowerCase())) { setError('Podaj różne nazwy klas, drogi spawnu i jedną podmianę dla klasy źródłowej.'); return; } saveSet({ ...set,substitutions: [...(set.substitutions ?? []),{ id: crypto.randomUUID(),from,to,routes }] }); setFrom(''); setTo(''); }}><label>Klasa źródłowa<input required value={from} onChange={event => setFrom(event.target.value)} /></label><label>Klasa docelowa<input required value={to} onChange={event => setTo(event.target.value)} /></label><div className="route-picker">{(['attachments','cargo','event','dispatch','proxy'] as const).map(route => <label className="inline-check" key={route}><input type="checkbox" checked={routes.includes(route)} onChange={event => setRoutes(event.target.checked ? [...routes,route] : routes.filter(r => r!==route))} />{route}</label>)}</div><button>Dodaj podmianę</button></form>{set.substitutions?.map(change => <div className="rule-list" key={change.id}><div><strong>{change.from} → {change.to}</strong><span>{report.references?.filter(ref => ref.kind==='class' && ref.target.toLowerCase()===change.from.toLowerCase() && change.routes.includes(ref.route)).length ?? 0} odwołań · {change.routes.join(', ')}</span><button onClick={() => saveSet({ ...set,substitutions: set.substitutions!.filter(item => item.id!==change.id) })}>Usuń podmianę</button></div></div>)}</section>}
  </>;
}
