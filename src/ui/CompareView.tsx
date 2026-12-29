import { useState } from 'react';
import type { EconomySet, MissionReport } from '../core/model';
import { effectiveValues } from '../core/resolution';
export function CompareView({ report,sets,currentId,onSelect,onChange }: { report: MissionReport; sets: EconomySet[]; currentId: string; onSelect: (id: string) => void; onChange: (set: EconomySet) => void }) {
  const [left,setLeft] = useState(''); const right = currentId; const setRight = onSelect; const [query,setQuery] = useState('');
  const a = sets.find(s => s.id === left), b = sets.find(s => s.id === right);
  const filtered = report.types.filter(t => t.name.toLowerCase().includes(query.toLowerCase()));
  return <section className="panel"><h2>Porównanie setów i edycja wykresem</h2><div className="toolbar"><label>Lewy set<select value={left} onChange={e => setLeft(e.target.value)}><option value="">Źródła bez zmian</option>{sets.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Prawy set (edytowany)<select value={right} onChange={e => setRight(e.target.value)}><option value="">Źródła bez zmian</option>{sets.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Szukaj klasy<input value={query} onChange={e => setQuery(e.target.value)} /></label></div><p>Suwak i pole liczbowe zapisują tę samą regułę nominal. Pule pozostają chronione. Pokazano {Math.min(50,filtered.length)} z {filtered.length} wyników — zawęź wyszukiwanie.</p><div className="table-scroll"><table><thead><tr><th>Klasa</th><th>{a?.name ?? 'Źródła'}: nominal / min</th><th>{b?.name ?? 'Źródła'}: nominal / min</th><th>Nominal prawego setu</th></tr></thead><tbody>{filtered.slice(0,50).map(t => {
    try {
      const av = a ? effectiveValues(t,a) : t.values, bv = b ? effectiveValues(t,b) : t.values;
      const protectedType = !b || !t.editable || bv.nominal === undefined || b.pools?.some(p => p.members.some(n => n.toLowerCase() === t.name.toLowerCase())) || b.excludedSuffixes?.some(s => t.name.toLowerCase().endsWith(s.toLowerCase()));
      const max = Math.max(100,(av.nominal ?? 0)*2,(bv.nominal ?? 0)*2);
      const commit = (value: number) => { if (!b || protectedType || !Number.isSafeInteger(value) || value < (bv.min ?? 0)) return; onChange({ ...b,rules: [...b.rules,{ id: crypto.randomUUID(),priority: Math.max(0,...b.rules.map(r => r.priority))+1,selector: { ids: [t.id] },changes: { nominal: value } }] }); };
      return <tr key={t.id}><td>{t.name}</td><td>{av.nominal ?? '—'} / {av.min ?? '—'}<meter min={0} max={max} value={av.nominal ?? 0} /></td><td>{bv.nominal ?? '—'} / {bv.min ?? '—'}<meter min={0} max={max} value={bv.nominal ?? 0} /></td><td><input aria-label={`Wykres nominal ${t.name}`} type="range" min={bv.min ?? 0} max={max} step={1} value={bv.nominal ?? 0} disabled={!!protectedType} onChange={e => commit(Number(e.target.value))} /><input aria-label={`Nominal ${t.name}`} type="number" min={bv.min ?? 0} step={1} value={bv.nominal ?? ''} disabled={!!protectedType} onChange={e => { if (e.target.value.trim()) commit(Number(e.target.value)); }} /></td></tr>;
    } catch (e) { return <tr key={t.id}><td>{t.name}</td><td colSpan={3} className="danger-text">{String(e)}</td></tr>; }
  })}</tbody></table></div></section>;
}
