import { useEffect, useMemo, useState } from 'react';
import type { MissionReport, Source } from '../core/model';
import { Empty, number, Pager } from './shared';
const labels: Record<Source['status'],string> = { active: 'Aktywne',inactive: 'Niepodłączone',resource: 'Zachowany zasób',unresolved: 'Nierozstrzygnięte' };
export function SourcesView({ report, selected, onSelect }: { report: MissionReport; selected?: string; onSelect: (path?: string) => void }) {
  const [query,setQuery] = useState('');
  const [status,setStatus] = useState('');
  const [page,setPage] = useState(0);
  const [text,setText] = useState('');
  const [loading,setLoading] = useState(false);
  const filtered = useMemo(() => report.sources.filter(s => s.path.toLowerCase().includes(query.toLowerCase()) && (!status || s.status === status)),[report,query,status]);
  useEffect(() => setPage(0),[query,status,report]);
  useEffect(() => {
    let active = true;
    if (!selected) return;
    setText(''); setLoading(true);
    if (!report.sources.some(s => s.path === selected)) { setText('Źródło nie jest dostępne lokalnie. Sprawdź rejestrację ce i dane terenu.'); setLoading(false); return; }
    void window.atlas?.inspectSource(selected).then(text => { if (active) setText(text); }).catch(error => { if (active) setText(String(error)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  },[selected,report]);
  return <><div className="toolbar"><label>Ścieżka źródła<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nazwa pliku lub katalogu" /></label><label>Stan<select value={status} onChange={event => setStatus(event.target.value)}><option value="">Wszystkie źródła</option>{Object.entries(labels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label><span>{number(filtered.length)} plików · {number(Math.round(filtered.reduce((sum,s) => sum + s.size,0) / 1024))} KiB</span><button onClick={() => { const blob = new Blob([JSON.stringify({ snapshot: report.snapshot,sources: report.sources,problems: report.problems,coverage: report.coverage },null,2)],{ type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'ce-atlas-report.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000); }}>Pobierz raport JSON</button></div>
    {selected && <section className="panel source-preview"><div className="section-title"><h2>{selected}</h2><button onClick={() => onSelect(undefined)}>Zamknij podgląd</button></div><p>Oryginalny dokument · tylko odczyt</p><pre tabIndex={0}>{loading ? 'Odczytywanie źródła…' : text}</pre></section>}
    <div className="table-scroll"><table><thead><tr><th>Źródło</th><th>Rodzaj</th><th>Stan</th><th className="numeric">Rozmiar (B)</th><th>SHA-256</th></tr></thead><tbody>{filtered.slice(page * 50,(page + 1) * 50).map(source => <tr key={source.path}><td><button className="source-link file-name" onClick={() => onSelect(source.path)}>{source.path}</button></td><td>{source.kind}</td><td><span className={'status ' + (source.status === 'unresolved' ? 'warning' : 'neutral')}>{labels[source.status]}</span></td><td className="numeric">{number(source.size)}</td><td><code title={source.hash}>{source.hash.slice(0,12)}</code></td></tr>)}</tbody></table>{!filtered.length && <Empty title="Brak źródeł dla tych filtrów" />}</div><Pager page={page} total={filtered.length} change={setPage} />
    <p className="hint">Niepodłączony plik nie wpływa na liczebności. Wszystkie zasoby trafiają do snapshotu i eksportu; katalogi storage_* i repozytorium są pomijane.</p>
  </>;
}
export function ProblemsView({ report, onSource }: { report: MissionReport; onSource: (path: string) => void }) {
  const [severity,setSeverity] = useState('');
  const [query,setQuery] = useState('');
  const [page,setPage] = useState(0);
  const filtered = useMemo(() => report.problems.filter(p => (!severity || p.severity === severity) && `${p.message} ${p.code} ${p.path ?? ''}`.toLowerCase().includes(query.toLowerCase())).sort((a,b) => ({ error: 0,warning: 1,info: 2 }[a.severity] - { error: 0,warning: 1,info: 2 }[b.severity])),[report,severity,query]);
  useEffect(() => setPage(0),[severity,query]);
  return <><div className="toolbar"><label>Szukaj problemu<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Kod, ścieżka lub opis" /></label><label>Poziom<select value={severity} onChange={event => setSeverity(event.target.value)}><option value="">Wszystkie</option><option value="error">Błędy</option><option value="warning">Uwagi</option><option value="info">Informacje o zakresie</option></select></label><span>{number(filtered.length)} problemów</span></div><div className="diagnostics">{filtered.slice(page * 50,(page + 1) * 50).map((problem,index) => <article key={`${problem.code}-${index}`}><div><span className={'status ' + problem.severity}>{{ error: 'Błąd',warning: 'Uwaga',info: 'Zakres' }[problem.severity]}</span><code>{problem.code}</code></div><p>{problem.message}</p>{problem.path && <button className="source-link" onClick={() => onSource(problem.path!)}>{problem.path}{problem.line ? ':' + problem.line : ''}</button>}</article>)}{!filtered.length && <Empty title="Brak problemów w tym zakresie">Nie oznacza to potwierdzenia nieobsługiwanej semantyki gry.</Empty>}</div><Pager page={page} total={filtered.length} change={setPage} /></>;
}
