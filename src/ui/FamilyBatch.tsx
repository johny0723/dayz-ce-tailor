import { useMemo, useState } from 'react';
import type { MissionReport, ProjectState } from '../core/model';
import { familySuggestions, poolAllocations } from '../core/policies';
import { validateSuffixes } from '../core/scenario-operations';
import { acceptFamilies, pendingFamilies } from '../core/family-review';

export function FamilyBatch({ report,state,onChange }: { report: MissionReport; state: ProjectState; onChange: (state: ProjectState) => void }) {
  const [query,setQuery] = useState('');
  const [omitted,setOmitted] = useState<string[]>([]);
  const [page,setPage] = useState(0);
  const [suffixes,setSuffixes] = useState((state.excludedSuffixes ?? []).join(', '));
  const [error,setError] = useState('');
  const [addedIds,setAddedIds] = useState<string[]>([]);
  const [notice,setNotice] = useState('');
  const available = useMemo(() => pendingFamilies(familySuggestions(report),state.families ?? []),[report,state.families]);
  const filtered = useMemo(() => available.filter(g => (g.name+' '+g.members.join(' ')).toLowerCase().includes(query.toLowerCase())),[available,query]);
  const selected = filtered.filter(g => !omitted.includes(g.key));
  const maxPage = Math.max(0,Math.ceil(filtered.length/25)-1);
  const currentPage = Math.min(page,maxPage);
  function accept() {
    const families = acceptFamilies(state.families ?? [],selected);
    const previousIds = new Set(state.families?.map(f => f.id));
    const ids = families.filter(f => !previousIds.has(f.id)).map(f => f.id);
    onChange({ ...state,families }); setAddedIds(ids); setOmitted([]); setPage(0);
    setNotice(`Przyjęto ${ids.length} rodzin. Ilości lootu pozostają bez zmian.`);
  }
  const undoBlocked = state.sets.some(s => s.pools?.some(p => addedIds.includes(p.familyId)));
  return <>
    <section className="panel family-review" aria-label="Szybkie przyjmowanie rodzin">
      <div className="family-review-heading"><div><h2>{available.length ? `${available.length} propozycji rodzin do przyjęcia` : 'Wszystkie propozycje są uporządkowane'}</h2><p>Przyjmij całą listę jednym kliknięciem. Odznacz tylko wyjątki, które chcesz sprawdzić później.</p></div><button className="primary accept-families" disabled={!selected.length} onClick={accept}>{query ? `Przyjmij wyniki (${selected.length})` : omitted.length ? `Przyjmij bez wyjątków (${selected.length})` : `Przyjmij wszystkie (${selected.length})`}</button></div>
      {notice && <div className="notice" role="status"><span>{notice}</span>{addedIds.length > 0 && <button disabled={undoBlocked} title={undoBlocked ? 'Rodziny są już używane przez pule. Najpierw usuń te pule.' : 'Usuń tylko rodziny dodane ostatnią operacją'} onClick={() => { onChange({ ...state,families: state.families?.filter(f => !addedIds.includes(f.id)) }); setNotice(`Cofnięto przyjęcie ${addedIds.length} rodzin.`); setAddedIds([]); }}>Cofnij przyjęcie</button>}</div>}
      {available.length > 0 && <><div className="toolbar"><label>Szukaj rodziny<input value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} placeholder="Nazwa rodziny lub wariantu" /></label><span>{selected.length} do przyjęcia · {filtered.length-selected.length} wyjątków · {state.families?.length ?? 0} potwierdzonych</span><button disabled={!omitted.length} onClick={() => setOmitted([])}>Włącz ponownie wyjątki</button></div><div className="table-scroll family-proposals"><table><thead><tr><th>Przyjmij</th><th>Rodzina</th><th>Warianty</th><th>Pochodzenie</th></tr></thead><tbody>{filtered.slice(currentPage*25,(currentPage+1)*25).map(g => <tr key={g.key}><td><input type="checkbox" aria-label={`Przyjmij ${g.name}`} checked={!omitted.includes(g.key)} onChange={e => setOmitted(e.target.checked ? omitted.filter(k => k !== g.key) : [...omitted,g.key])} /></td><td><strong>{g.name}</strong></td><td>{g.members.join(', ')}</td><td>{g.evidence === 'catalog' ? 'Katalog' : 'Podobne nazwy'}</td></tr>)}</tbody></table></div><div className="pager"><button disabled={!currentPage} onClick={() => setPage(currentPage-1)}>Poprzednie</button><span>{filtered.length ? `${currentPage*25+1}–${Math.min((currentPage+1)*25,filtered.length)} z ${filtered.length}` : 'Brak wyników'} · przycisk przyjmuje wyniki ze wszystkich stron</span><button disabled={currentPage>=maxPage} onClick={() => setPage(currentPage+1)}>Następne</button></div><p className="hint">Podobieństwo nazw jest propozycją. Przyjęcie porządkuje klasy w rodziny; budżety i losowanie wariantów ustawiasz osobno w pulach.</p></>}
    </section>
    <details className="panel family-exclusions"><summary>Wykluczenia kolorów we wszystkich setach{state.excludedSuffixes?.length ? ` · ${state.excludedSuffixes.join(', ')}` : ''}</summary><p>Wykluczone warianty mają nominal/min = 0. Reguła obejmuje również przyszłe klasy.</p><div className="toolbar"><label>Sufiksy (oddziel przecinkiem)<input value={suffixes} onChange={e => setSuffixes(e.target.value)} placeholder="_White" /></label><button onClick={() => { try { const next = [...new Set(suffixes.split(/[\s,;]+/).filter(Boolean))]; validateSuffixes(next); for (const s of state.sets) for (const pool of s.pools ?? []) poolAllocations(pool,next); onChange({ ...state,excludedSuffixes: next,sets: state.sets.map(s => ({ ...s,excludedSuffixes: next })) }); setError(''); } catch (e) { setError(String(e)); } }}>Zapisz dla wszystkich setów</button></div><p>Zapisane: {state.excludedSuffixes?.join(', ') || 'brak'}</p>{error && <p className="danger-text" role="alert">{error}</p>}</details>
  </>;
}
