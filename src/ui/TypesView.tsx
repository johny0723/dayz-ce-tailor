import { useEffect, useMemo, useState } from 'react';
import { numericFields, type EconomySet, type MissionReport, type NumericField, type VariantFamily, type VariantPool } from '../core/model';
import { effectiveValues } from '../core/resolution';
import { budgetProtected, changeRowValues, configureRowPool, economyRows, rowFieldEditable, rowMatches, rowPool, rowValues, type EconomyRow } from '../core/economy-rows';
import { Empty, number, Pager } from './shared';
import { PercentageEditor } from './PercentageEditor';
import { excludedVariant } from '../core/scenario-operations';

function NumericCell({ value,original,disabled,mixed,field,onCommit }: { value?: number; original?: number; disabled: boolean; mixed?: boolean; field: NumericField; onCommit: (value: number) => boolean }) {
  const [text,setText] = useState(value?.toString() ?? ''); const [error,setError] = useState(false);
  useEffect(() => { setText(value?.toString() ?? ''); setError(false); },[value,mixed]);
  const commit = () => {
    if (text===String(value ?? '')) return;
    const next = Number(text);
    if (!text.trim() || !Number.isSafeInteger(next) || next<(field.startsWith('quant') ? -1 : 0)) { setError(true); return; }
    if (!onCommit(next)) { setText(value?.toString() ?? ''); setError(true); } else setError(false);
  };
  return <input className={`numeric-input${value!==original ? ' changed' : ''}${error ? ' invalid' : ''}`} aria-label={field} title={disabled ? 'Wybierz set. Edycja wymaga jednoznacznych źródeł i istniejącego pola wszystkich wariantów.' : mixed ? 'Warianty mają różne wartości. Wpisz wspólną wartość dla wszystkich.' : `Źródło: ${original ?? 'różne wartości'}`} type="number" step="1" value={text} placeholder={mixed ? 'Różne' : '—'} disabled={disabled} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key==='Enter') e.currentTarget.blur(); if (e.key==='Escape') { setText(value?.toString() ?? ''); setError(false); } }} aria-invalid={error} />;
}
function FamilyDetails({ row,set,onConfigure,onSource }: { row: EconomyRow; set?: EconomySet; onConfigure: (changes: Partial<VariantPool>) => void; onSource: (path: string) => void }) {
  const [open,setOpen] = useState(false);
  let pool: VariantPool | undefined,problem = '';
  try { if (set) pool = rowPool(row,set); } catch (e) { problem = String(e); }
  return <details className="economy-family-details" open={open} onToggle={e => setOpen(e.currentTarget.open)}><summary>Warianty i ustawienia rodziny ({row.types.length})</summary>{open && <><p>Nominal i min to łączny budżet rodziny. Lifetime, restock i pozostałe pola liczbowe ustawiasz wspólnie dla jej wariantów. „Różne” oznacza, że nie mają wspólnej wartości.</p><div className="table-scroll"><table><thead><tr><th>Wariant</th><th className="numeric">Nominal</th><th className="numeric">Min</th><th>Źródło</th></tr></thead><tbody>{row.types.map(t => {
    let values = t.values,error = ''; try { if (set) values = effectiveValues(t,set); } catch (e) { error = String(e); }
    return <tr key={t.id}><td>{t.name}{error && <small className="danger-text">{error}</small>}</td><td className="numeric">{values.nominal ?? '—'}</td><td className="numeric">{values.min ?? '—'}</td><td><button className="source-link" onClick={() => onSource(t.origin.path)}>{t.origin.path}:{t.origin.line}</button></td></tr>;
  })}</tbody></table></div>{problem && <p className="danger-text">{problem}</p>}{set && !problem && <div className="economy-family-settings"><label>Polityka liczebności<select aria-label={`Polityka rodziny ${row.name}`} value={pool?.policy ?? 'random-split'} onChange={e => onConfigure({ policy: e.target.value as VariantPool['policy'] })}><option value="random-split">Losowy podział między warianty na restart</option><option value="split">Podział wspólnego budżetu</option><option value="rotation">Losowy wariant na cykl</option><option value="fixed">Stały wariant</option></select></label>{pool?.policy==='fixed' && <label>Stały wariant<select value={pool.selected ?? ''} onChange={e => onConfigure({ selected: e.target.value })}>{row.types.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}</select></label>}<label>Wspólna baza spawnu<select aria-label={`Baza rodziny ${row.name}`} value={pool?.spawnBase ?? ''} onChange={e => onConfigure({ spawnBase: e.target.value || undefined })}><option value="">Zachowaj profile wariantów</option>{row.types.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}</select></label><label className="inline-check"><input aria-label={`Chroń budżet ${row.name}`} type="checkbox" checked={!!pool && pool.protectBudget!==false} onChange={e => onConfigure({ protectBudget: e.target.checked })} />Chroń budżet przed zmianami zbiorczymi</label><p className="hint">Pierwsza edycja budżetu lub polityki tworzy pulę rodziny w tym secie. {pool ? `Obecna pula: ${pool.name}.` : 'Do tego czasu widzisz sumę źródłowych wartości wariantów.'}</p></div>}</>}</details>;
}
export function TypesView({ report,families,sets,set,onChange,onSource }: { report: MissionReport; families: VariantFamily[]; sets: EconomySet[]; set?: EconomySet; onChange: (set: EconomySet) => void; onSource: (path: string) => void }) {
  const [query,setQuery] = useState(''),[category,setCategory] = useState(''),[usage,setUsage] = useState(''),[value,setValue] = useState('');
  const [page,setPage] = useState(0),[checked,setChecked] = useState<string[]>([]);
  const [field,setField] = useState<NumericField>('nominal'),[amount,setAmount] = useState('0'),[error,setError] = useState(''),[notice,setNotice] = useState('');
  const allRows = useMemo(() => economyRows(report,families),[report,families]);
  const membership = allRows.map(r => r.id+':'+r.types.map(t => t.id).join(',')).join('|');
  const filtered = useMemo(() => allRows.filter(row => rowMatches(row,query,category,usage,value)),[allRows,query,category,usage,value]);
  useEffect(() => { setPage(0); setChecked([]); },[query,category,usage,value,report.snapshot,membership]);
  useEffect(() => { setChecked([]); setError(''); setNotice(''); },[set?.id]);
  const categories = useMemo(() => [...new Set(report.types.flatMap(t => t.category))].sort(),[report]);
  const usages = useMemo(() => [...new Set(report.types.flatMap(t => t.usage))].sort(),[report]);
  const values = useMemo(() => [...new Set(report.types.flatMap(t => t.value))].sort(),[report]);
  const currentPage = Math.min(page,Math.max(0,Math.ceil(filtered.length/50)-1));
  const rows = filtered.slice(currentPage*50,(currentPage+1)*50);
  const selectedRows = allRows.filter(r => checked.includes(r.id));
  function apply(targets: EconomyRow[],field: NumericField,n: number,bulk = false): boolean {
    if (!set) return false;
    try {
      if (!targets.length) throw new Error('Zaznacz rodziny lub pojedyncze klasy.');
      let next = set,skipped = 0;
      for (const row of targets) {
        if (bulk && (field==='nominal' || field==='min') && (budgetProtected(row,next) || row.types.every(t => excludedVariant(t.name,next.excludedSuffixes)))) { skipped++; continue; }
        next = changeRowValues(report,next,row,{ [field]: n });
      }
      if (skipped===targets.length) throw new Error('Zaznaczone budżety są chronione. Możesz edytować rodzinę pojedynczo lub wyłączyć ochronę w jej ustawieniach.');
      onChange(next); setError(''); setNotice(`Zmieniono ${targets.length-skipped} pozycji.${skipped ? ` Pominięto ${skipped} chronionych budżetów.` : ''}`); return true;
    } catch (e) { setError(String(e)); return false; }
  }
  function configure(row: EconomyRow,changes: Partial<VariantPool>) {
    if (!set) return;
    try { onChange(configureRowPool(report,set,row,changes)); setError(''); setNotice(`Zapisano ustawienia rodziny ${row.name}.`); } catch (e) { setError(String(e)); }
  }
  const familyCount = filtered.filter(r => r.family).length;
  return <>
    {set ? <div className="set-heading"><label>Nazwa setu<input value={set.name} maxLength={200} onChange={e => onChange({ ...set,name: e.target.value })} /></label><p>{number(set.rules.length)} reguł · {number(set.pools?.length ?? 0)} pul rodzin · zmiany dotyczą eksportowanego wydania.</p></div> : <div className="notice">Oryginalna konfiguracja. Utwórz lub wybierz set w panelu bocznym, aby edytować wartości.</div>}
    <div className="economy-grouping-note">Przyjęte rodziny mają jeden wspólny wiersz. <strong>Nominal / min: łącznie dla rodziny.</strong> Lifetime / restock: wspólna wartość dla wszystkich wariantów.</div>
    <div className="toolbar"><label>Szukaj klasy lub rodziny<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Np. AKM, Canteen…" /></label><label>Kategoria<select value={category} onChange={e => setCategory(e.target.value)}><option value="">Wszystkie</option>{categories.map(v => <option key={v}>{v}</option>)}</select></label><label>Usage<select value={usage} onChange={e => setUsage(e.target.value)}><option value="">Wszystkie</option>{usages.map(v => <option key={v}>{v}</option>)}</select></label><label>Value<select value={value} onChange={e => setValue(e.target.value)}><option value="">Wszystkie</option>{values.map(v => <option key={v}>{v}</option>)}</select></label><span>{number(familyCount)} rodzin · {number(filtered.length-familyCount)} pojedynczych klas</span></div>
    {set && <div className="bulk-toolbar"><button onClick={() => setChecked(filtered.filter(r => !r.problem && r.types.every(t => t.editable)).map(r => r.id))}>Zaznacz wszystkie wyniki</button><button disabled={!checked.length} onClick={() => setChecked([])}>Odznacz</button><span>{number(checked.length)} zaznaczonych pozycji</span><label className="sr-only" htmlFor="bulk-field">Pole reguły</label><select id="bulk-field" value={field} onChange={e => setField(e.target.value as NumericField)}>{numericFields.map(f => <option key={f}>{f}</option>)}</select><label className="sr-only" htmlFor="bulk-amount">Nowa wartość</label><input id="bulk-amount" type="number" value={amount} onChange={e => setAmount(e.target.value)} /><button disabled={!checked.length || !amount.trim()} onClick={() => apply(selectedRows,field,Number(amount),true)}>Ustaw tę samą liczbę</button></div>}
    {set && set.pools?.some(p=>p.policy==='split') && <div className="bulk-toolbar"><button onClick={()=>{ const count=set.pools!.filter(p=>p.policy==='split').length; onChange({...set,pools:set.pools!.map(p=>p.policy==='split'?{...p,policy:'random-split' as const}:p)});setNotice(`Włączono losowy podział ${count} dotychczasowych pul. Budżety rodzin zachowane. Zapisz projekt i ustaw harmonogram rotacji.`); }}>Włącz losowy podział wszystkich stałych pul ({set.pools.filter(p=>p.policy==='split').length})</button></div>}
    {set && <details className="economy-percent"><summary>Zmiana procentowa ({checked.length} zaznaczonych pozycji)</summary><PercentageEditor report={report} set={set} sets={sets} rows={selectedRows} onChange={onChange} /></details>}
    {error && <p className="danger-text" role="alert">{error}</p>}{notice && <p className="hint" role="status">{notice}</p>}
    <div className="table-scroll"><table className="types-table"><thead><tr><th aria-label="Wybór" /><th>Rodzina / klasa i pochodzenie</th><th>Kategoria / usage</th>{(['nominal','min','lifetime','restock'] as const).map(f => <th className="numeric" key={f}>{f}{['lifetime','restock'].includes(f) && ' (s)'}</th>)}</tr></thead><tbody>{rows.map(row => {
      let effective = {},original = {},conflict = row.problem ?? '';
      try { effective = rowValues(row,set); original = rowValues(row); if (set && row.family) rowPool(row,set); } catch (e) { conflict = String(e); }
      const current = effective as ReturnType<typeof rowValues>,baseline = original as ReturnType<typeof rowValues>;
      const editable = !conflict && row.types.every(t => t.editable);
      return <tr key={row.id} data-economy-row={row.id} className={row.family ? 'economy-family-row' : ''}><td><input aria-label={`Zaznacz ${row.name}`} type="checkbox" disabled={!set || !editable} checked={checked.includes(row.id)} onChange={e => setChecked(previous => e.target.checked ? [...previous,row.id] : previous.filter(id => id!==row.id))} /></td><td><strong>{row.name}</strong>{row.family ? <><small className="economy-family-label">Rodzina · {row.types.length} wariantów · wspólny budżet</small><FamilyDetails row={row} set={set} onConfigure={changes => configure(row,changes)} onSource={onSource} /></> : <button className="source-link" onClick={() => onSource(row.types[0].origin.path)}>{row.types[0].origin.path}:{row.types[0].origin.line}</button>}{!editable && <span className="status warning">Zapis zablokowany</span>}{conflict && <span className="danger-text">{conflict}</span>}</td><td>{[...new Set(row.types.flatMap(t => t.category))].join(', ') || '—'}<small>{[...new Set(row.types.flatMap(t => t.usage))].join(', ') || 'Bez lokalnego usage'}</small></td>{(['nominal','min','lifetime','restock'] as const).map(f => <td className="numeric" key={f}><NumericCell field={f} value={current[f]} original={baseline[f]} mixed={!!row.family && current[f]===undefined && row.types.every(t => t.values[f]!==undefined)} disabled={!set || !editable || !rowFieldEditable(row,f)} onCommit={n => apply([row],f,n)} /></td>)}</tr>;
    })}</tbody></table>{!filtered.length && <Empty title="Brak pasujących rodzin i klas">Zmień filtry lub sprawdź aktywne źródła CE.</Empty>}</div>
    <Pager page={currentPage} total={filtered.length} change={setPage} />
    <p className="hint">Filtr pasujący do jednej skórki pokazuje całą rodzinę. Pierwsza edycja jej nominal/min tworzy wspólną pulę z losowym podziałem budżetu. Politykę, bazę spawnu i ochronę budżetu zmienisz po rozwinięciu rodziny. Ilości konfiguracji nie gwarantują limitu w persistence.</p>
    {set && <section className="panel"><h2>Reguły wybranego setu</h2>{set.rules.length ? <div className="rule-list">{set.rules.map(rule => <div key={rule.id}><span>Priorytet {rule.priority} · {rule.selector.ids?.length ?? 'filtr'} definicji</span><strong>{Object.entries(rule.changes).map(([f,v]) => `${f} = ${v}`).join(', ')}</strong><button onClick={() => onChange({ ...set,rules: set.rules.filter(item => item.id!==rule.id) })}>Usuń regułę</button></div>)}</div> : <p>Brak reguł liczbowych. Wspólne budżety rodzin są zapisane w pulach setu.</p>}</section>}
  </>;
}
