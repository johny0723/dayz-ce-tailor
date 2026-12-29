import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AreaCell, EconomySet, GroupInstance, MissionReport, SpatialAnalysis, WorldPoint, ProjectState } from '../core/model';
import { number } from './shared';
import { officialMaps,selectOfficialMap,type OfficialTerrain } from '../core/official-maps';
import { MapLocations } from './MapLocations';
import { buildingLabel,gameGrid } from './map-navigation';
interface Bounds { x: number; z: number; width: number; height: number }
export function MapView({ report, set,state,busy,onSelectTerrain,compact = false, onSource }: { report: MissionReport; set?: EconomySet; state?: ProjectState; onSelectTerrain?: (terrain?: OfficialTerrain) => void; compact?: boolean; busy?: boolean; onSource: (path: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { map: reference,reason: mapReason } = useMemo(() => selectOfficialMap(report,state?.mapTerrain),[report,state?.mapTerrain]);
  const [dimensions,setDimensions] = useState({ width: 600,height: compact ? 300 : 500 });
  const [query,setQuery] = useState('');
  const [showRaster,setShowRaster] = useState(false);
  const clusterHits = useRef<{ x: number; y: number; groups: GroupInstance[] }[]>([]);
  const [onlyMissing,setOnlyMissing] = useState(false);
  const [layer,setLayer] = useState<'usage' | 'value'>('usage');
  const [bit,setBit] = useState(-1);
  const [raster,setRaster] = useState<HTMLCanvasElement>();
  const [selected,setSelected] = useState<GroupInstance>();
  const [cell,setCell] = useState<AreaCell | null>();
  const [point,setPoint] = useState<{ x: number; z: number }>();
  const [error,setError] = useState('');
  const [typeId,setTypeId] = useState('');
  const [typeQuery,setTypeQuery] = useState('');
  const [backdrop,setBackdrop] = useState<HTMLImageElement>();
  useEffect(() => { let active = true; setBackdrop(undefined); if (reference) { const image = new Image(); image.onload = () => { if (active) setBackdrop(image); }; image.onerror = () => { if (active) setError('Nie można odczytać wbudowanej mapy CETool.'); }; const url = new URL(reference.image,document.baseURI); url.searchParams.set('v',reference.imageSha256); image.src = url.href; } return () => { active = false; }; },[reference]);
  const [analysis,setAnalysis] = useState<SpatialAnalysis>();
  const [analyzing,setAnalyzing] = useState(false);
  const [matchFilter,setMatchFilter] = useState('');
  const [display,setDisplay] = useState('groups');
  const [worldPoints,setWorldPoints] = useState<WorldPoint[]>([]);
  const [pointProblems,setPointProblems] = useState<string[]>([]);
  const matchByGroup = useMemo(() => new Map(analysis?.matches.map(m => [m.groupId,m])),[analysis]);
  useEffect(() => {
    let active = true; setAnalysis(undefined); setError('');
    if (!typeId || !window.atlas) return;
    setAnalyzing(true);
    void window.atlas.analyzeType(typeId,set).then(result => { if (active) setAnalysis(result); }).catch(error => { if (active) setError(String(error)); }).finally(() => { if (active) setAnalyzing(false); });
    return () => { active = false; };
  },[typeId,set,report]);
  useEffect(() => {
    let active = true; setWorldPoints([]); setPointProblems([]);
    if (!selected || !window.atlas || compact) return;
    void window.atlas.groupPoints(selected.id).then(result => { if (active) { setWorldPoints(result.points); setPointProblems(result.problems); } }).catch(error => { if (active) setPointProblems([String(error)]); });
    return () => { active = false; };
  },[selected,report]);
  const drag = useRef<{ x: number; y: number; bounds: Bounds; moved: boolean } | null>(null);
  const base = useMemo(() => {
    if (reference) return { x: 0,z: 0,width: reference.worldSize,height: reference.worldSize };
    if (report.area) return { x: 0,z: 0,width: report.area.worldWidth,height: report.area.worldHeight };
    let minX = Infinity,maxX = -Infinity,minZ = Infinity,maxZ = -Infinity;
    for (const group of report.groups) { minX = Math.min(minX,group.pos[0]); maxX = Math.max(maxX,group.pos[0]); minZ = Math.min(minZ,group.pos[2]); maxZ = Math.max(maxZ,group.pos[2]); }
    return report.groups.length ? { x: minX - 100,z: minZ - 100,width: Math.max(200,maxX - minX + 200),height: Math.max(200,maxZ - minZ + 200) } : { x: 0,z: 0,width: 1,height: 1 };
  },[report,reference]);
  const [bounds,setBounds] = useState(base);
  useEffect(() => { setBounds(base); setSelected(undefined); setPoint(undefined); setCell(undefined); },[base]);
  const visible = useMemo(() => report.groups.filter(g => g.name.toLowerCase().includes(query.toLowerCase()) && (!onlyMissing || g.prototype !== 'known') && (!analysis || !matchFilter || matchByGroup.get(g.id)?.status === matchFilter)),[report,query,onlyMissing,analysis,matchFilter,matchByGroup]);
  const heat = useMemo(() => {
    const bins = new Float64Array(32*32); let included = 0;
    if (display !== 'groups') for (const group of visible) {
      const x = Math.floor((group.pos[0]-bounds.x)/bounds.width*32),z = Math.floor((group.pos[2]-bounds.z)/bounds.height*32);
      if (x<0 || z<0 || x>=32 || z>=32) continue;
      const value = display === 'density' ? 1 : analysis ? matchByGroup.get(group.id)?.capacity : group.capacity;
      if (value !== undefined) { bins[z*32+x] += value; included++; }
    }
    return { bins,max: Math.max(...bins),included };
  },[display,visible,bounds,analysis,matchByGroup]);
  useLayoutEffect(() => {
    const container = canvas.current?.parentElement; if (!container) return;
    const measure = () => { const r = container.getBoundingClientRect(); setDimensions(previous => previous.width === r.width && previous.height === r.height ? previous : { width: r.width,height: r.height }); };
    const observer = new ResizeObserver(measure); observer.observe(container); measure();
    return () => observer.disconnect();
  },[]);
  useEffect(() => {
    let active = true;
    setRaster(undefined);
    if (!window.atlas || !report.area) return;
    void window.atlas.areaPreview(layer,bit).then(preview => {
      if (!active || !preview) return;
      const image = document.createElement('canvas'); image.width = preview.width; image.height = preview.height;
      const context = image.getContext('2d')!;
      const pixels = context.createImageData(image.width,image.height);
      preview.data.forEach((value,index) => { pixels.data[index * 4] = 27; pixels.data[index * 4 + 1] = 108; pixels.data[index * 4 + 2] = 128; pixels.data[index * 4 + 3] = value ? 65 : 0; });
      context.putImageData(pixels,0,0); setRaster(image);
    }).catch(error => { if (active) setError(String(error)); });
    return () => { active = false; };
  },[report,layer,bit]);
  const geometry = useMemo(() => {
    const { width,height } = dimensions;
    const scale = Math.min((width - 72) / bounds.width,(height - 52) / bounds.height);
    return { scale,left: (width - bounds.width * scale) / 2,top: 12 + (height - 52 - bounds.height * scale) / 2 };
  },[dimensions,bounds]);
  const project = (x: number,z: number) => ({ x: geometry.left + (x - bounds.x) * geometry.scale,y: geometry.top + (bounds.z + bounds.height - z) * geometry.scale });
  const unproject = (x: number,y: number) => ({ x: bounds.x + (x - geometry.left) / geometry.scale,z: bounds.z + bounds.height - (y - geometry.top) / geometry.scale });
  useEffect(() => {
    const element = canvas.current; if (!element) return;
    const context = element.getContext('2d')!;
    const dpr = devicePixelRatio || 1;
    element.width = dimensions.width * dpr; element.height = dimensions.height * dpr;
    context.scale(dpr,dpr);
    context.fillStyle = '#f6f8f6'; context.fillRect(0,0,dimensions.width,dimensions.height);
    const lower = project(base.x,base.z + base.height);
    context.save(); context.beginPath(); context.rect(geometry.left,geometry.top,bounds.width * geometry.scale,bounds.height * geometry.scale); context.clip();
    if (backdrop && reference) { const p = project(0,reference.worldSize); context.drawImage(backdrop,p.x,p.y,reference.worldSize*geometry.scale,reference.worldSize*geometry.scale); }
    if (showRaster && raster && display === 'groups') { context.imageSmoothingEnabled = false; context.drawImage(raster,lower.x,lower.y,base.width * geometry.scale,base.height * geometry.scale); }
    if (display !== 'groups') for (let z=0;z<32;z++) for (let x=0;x<32;x++) {
      const value = heat.bins[z*32+x]; if (!value || !heat.max) continue;
      const pos = project(bounds.x+x/32*bounds.width,bounds.z+(z+1)/32*bounds.height);
      context.fillStyle = `rgba(27,108,128,${.15+.75*value/heat.max})`;
      context.fillRect(pos.x,pos.y,bounds.width/32*geometry.scale+.5,bounds.height/32*geometry.scale+.5);
    }
    const clusters = new Map<string,{ x: number; y: number; groups: GroupInstance[] }>();
    const clusterSize = compact ? 28 : 42;
    for (const group of visible) {
      const p = project(group.pos[0],group.pos[2]);
      if (p.x<geometry.left || p.y<geometry.top || p.x>geometry.left+bounds.width*geometry.scale || p.y>geometry.top+bounds.height*geometry.scale) continue;
      const key = Math.floor(p.x/clusterSize)+':'+Math.floor(p.y/clusterSize);
      const c = clusters.get(key) ?? { x: 0,y: 0,groups: [] }; c.x+=p.x; c.y+=p.y; c.groups.push(group); clusters.set(key,c);
    }
    clusterHits.current = [];
    context.globalAlpha = 1;
    for (const c of clusters.values()) {
      const x = c.x/c.groups.length,y = c.y/c.groups.length;
      clusterHits.current.push({ x,y,groups: c.groups });
      const allowed = c.groups.some(g => matchByGroup.get(g.id)?.status === 'allowed');
      const unresolved = c.groups.some(g => matchByGroup.get(g.id)?.status === 'unresolved');
      context.fillStyle = analysis ? allowed ? '#ffd400' : unresolved ? '#d82c32' : '#969e99' : '#325849';
      const radius = c.groups.length>1 ? compact ? 7 : 11 : compact ? 2 : 4;
      context.beginPath(); context.arc(x,y,radius,0,Math.PI*2); context.fill();
      context.strokeStyle = '#fff'; context.lineWidth = 1; context.stroke();
      if (c.groups.length>1 && !compact) { context.fillStyle = allowed ? '#191919' : '#fff'; context.font = '10px "IBM Plex Sans",sans-serif'; context.textAlign = 'center'; context.fillText(String(c.groups.length),x,y+3.5); }
    }
    context.textAlign = 'left';
    context.globalAlpha = 1;
    context.fillStyle = '#131416';
    for (const point of worldPoints) { const pos = project(point.pos[0],point.pos[2]); context.beginPath(); context.arc(pos.x,pos.y,2.5,0,Math.PI*2); context.fill(); }
    if (selected) { const pos = project(selected.pos[0],selected.pos[2]); context.beginPath(); context.arc(pos.x,pos.y,6,0,Math.PI * 2); context.strokeStyle = '#131416'; context.lineWidth = 2; context.stroke(); }
    context.restore();
    context.font = '12px "IBM Plex Sans", sans-serif'; context.fillStyle = '#5d5f60';
    context.fillText('z ↑',8,20); context.fillText('x →',dimensions.width - 35,dimensions.height - 10);
    const divisions = bounds.width * geometry.scale < 400 ? 2 : 4;
    for (let i = 0; i <= divisions; i++) {
      context.textAlign = i === divisions ? 'right' : i === 0 ? 'left' : 'center';
      context.fillText(Math.round(bounds.x + i / divisions * bounds.width).toLocaleString('pl-PL') + ' m',geometry.left + i / divisions * bounds.width * geometry.scale,dimensions.height - 12);
    }
    context.textAlign = 'left'; context.fillText(Math.round(bounds.z + bounds.height).toLocaleString('pl-PL') + ' m',8,40);
  },[bounds,dimensions,visible,raster,selected,base,compact,analysis,matchByGroup,display,heat,worldPoints,backdrop,reference,showRaster]);
  useEffect(() => {
    const element = canvas.current; if (!element || compact) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rectangle = element.getBoundingClientRect();
      const point = unproject(event.clientX - rectangle.left,event.clientY - rectangle.top);
      const factor = event.deltaY > 0 ? 1.25 : .8;
      setBounds(current => {
        const width = Math.min(base.width * 4,Math.max(base.width / 100,current.width * factor));
        const ratio = width / current.width;
        return { x: point.x - (point.x - current.x) * ratio,z: point.z - (point.z - current.z) * ratio,width,height: current.height * ratio };
      });
    };
    element.addEventListener('wheel',wheel,{ passive: false }); return () => element.removeEventListener('wheel',wheel);
  },[bounds,dimensions,compact]);
  function focusGroup(group: GroupInstance) {
    setSelected(group); setPoint({ x: group.pos[0],z: group.pos[2] });
    const width = Math.min(base.width,800); setBounds({ x: group.pos[0]-width/2,z: group.pos[2]-width/2,width,height: width });
  }
  async function inspect(x: number,y: number) {
    const cluster = clusterHits.current.find(c => Math.hypot(c.x-x,c.y-y)<15);
    if (cluster && cluster.groups.length>1 && bounds.width>80) {
      const xs = cluster.groups.map(g => g.pos[0]),zs = cluster.groups.map(g => g.pos[2]);
      const width = Math.min(bounds.width*.55,Math.max(60,Math.max(...xs)-Math.min(...xs)+80,Math.max(...zs)-Math.min(...zs)+80));
      setBounds({ x: (Math.min(...xs)+Math.max(...xs)-width)/2,z: (Math.min(...zs)+Math.max(...zs)-width)/2,width,height: width }); return;
    }
    if (cluster?.groups.length===1) { focusGroup(cluster.groups[0]); return; }
    const world = unproject(x,y); setPoint(world);
    let closest: GroupInstance | undefined; let distance = 144;
    for (const group of visible) { const pos = project(group.pos[0],group.pos[2]); const d = (x-pos.x) ** 2 + (y-pos.y) ** 2; if (d < distance) { distance = d; closest = group; } }
    setSelected(closest);
    try { setCell(await window.atlas?.sampleArea(world.x,world.z) ?? null); } catch (error) { setError(String(error)); }
  }
  const map = <div className={compact ? 'map-canvas compact' : 'map-canvas'}><canvas ref={canvas} aria-label="Mapa początków grup misji w układzie świata x/z" onPointerDown={event => {
    if (compact) return;
    canvas.current!.setPointerCapture(event.pointerId); drag.current = { x: event.clientX,y: event.clientY,bounds,moved: false };
  }} onPointerMove={event => {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x,dy = event.clientY - drag.current.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.current.moved = true;
    if (drag.current.moved) setBounds({ ...drag.current.bounds,x: drag.current.bounds.x - dx / geometry.scale,z: drag.current.bounds.z + dy / geometry.scale });
  }} onPointerUp={event => {
    if (!drag.current || compact) return;
    if (!drag.current.moved) { const rect = event.currentTarget.getBoundingClientRect(); void inspect(event.clientX - rect.left,event.clientY - rect.top); }
    drag.current = null;
  }} onPointerCancel={() => { drag.current = null; }} />
    {!report.groups.length && !report.area && !reference && <div className="map-empty">Brak lokalnych pozycji i rastra do wyświetlenia.</div>}</div>;
  if (compact) return <>{!reference && <p className="hint">Podgląd pozycji budynków. W atlasie wybierz jeden z terenów dostępnych w CETool.</p>}{map}<div className="map-caption"><span><i className="legend-dot" /> Grupy z prototypem</span><span><i className="legend-dot missing" /> Brak rozstrzygnięcia</span><span>{number(report.groups.length)} instancji</span></div>{reference && <p className="hint">Mapa: {reference.author} · CETool · {reference.license}</p>}</>;
  const dictionary = layer === 'usage' ? report.area?.usageNames : report.area?.valueNames;
  return <><div className="map-start"><div><h2>{reference ? 'Mapa CETool · '+reference.name : 'Mapa miejsc lootu'}</h2><p>Kliknij skupisko, aby przybliżyć. Wybierz miejsce z listy, aby zobaczyć jego pozycję i wynik analizy.</p></div>{onSelectTerrain && <label>Teren<select aria-label="Teren CETool" disabled={busy} value={state?.mapTerrain ?? ''} onChange={e => onSelectTerrain(e.target.value ? e.target.value as OfficialTerrain : undefined)}><option value="">Automatycznie z misji</option>{officialMaps.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}</div>{mapReason && <p className="hint" role="status">{mapReason}</p>}<div className="toolbar map-item-search"><label>Szukaj przedmiotu<input value={typeQuery} onChange={e => { setTypeQuery(e.target.value); const exact = report.types.find(t => t.name.toLowerCase()===e.target.value.toLowerCase()); if (exact) setTypeId(exact.id); }} placeholder="Np. M4A1" /></label><label>Analiza przedmiotu<select aria-label="Analiza przedmiotu" value={typeId} onChange={event => setTypeId(event.target.value)}><option value="">Bez dopasowania lootu</option>{report.types.filter(t => t.id === typeId || t.name.toLowerCase().includes(typeQuery.toLowerCase())).map(type => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label><label>Wynik<select disabled={!analysis} value={matchFilter} onChange={event => setMatchFilter(event.target.value)}><option value="">Wszystkie</option><option value="allowed">Dopuszczone</option><option value="rejected">Odrzucone</option><option value="unresolved">Nierozstrzygnięte</option></select></label></div>
    {analyzing && <p role="status">Obliczanie dopasowania poza wątkiem interfejsu…</p>}
    {analysis && <div className="analysis-strip map-result-summary"><strong>{analysis.matches.filter(m => m.status === 'allowed').length} dopuszczonych miejsc</strong><span>{analysis.matches.filter(m => m.status === 'unresolved').length} wymaga sprawdzenia</span><span>{analysis.matches.filter(m => m.status === 'rejected').length} odrzuconych</span></div>}
    {analysis && !analysis.matches.some(m => m.status === 'allowed') && analysis.matches.some(m => m.status === 'unresolved') && <details className="map-incomplete"><summary>Brakuje danych do potwierdzenia spawnu — sprawdź przyczynę</summary><div><p>{[...new Set(analysis.matches.filter(m => m.status==='unresolved').flatMap(m => m.reasons))].slice(0,2).join(' ')}</p><p>Czerwone skupiska oznaczają miejsca wymagające sprawdzenia. Wybierz miejsce z listy, aby zobaczyć przyczynę.</p></div></details>}
    {error && <p className="danger-text" role="alert">{error}</p>}
    <div className="map-grid"><section className="panel map-panel">{map}<div className="map-caption"><span><i className={analysis ? "legend-dot allowed" : "legend-dot"} /> {analysis ? 'Dopuszczone' : 'Grupa'}</span><span><i className={analysis ? "legend-dot unresolved" : "legend-dot missing"} /> Nierozstrzygnięte</span>{analysis && <span>Szary: odrzucone</span>}<span>{number(visible.length)} wyników</span></div><p className="hint">Kółko myszy: przybliżenie. Przeciągnięcie: przesunięcie. Liczba w kółku: budynki w skupisku; kliknij, aby je rozdzielić.</p>{display !== 'groups' && <p className="hint">Skala heatmapy: 0–{number(heat.max)} {display === 'density' ? 'grup' : 'przedmiotów'} / komórkę {number(Math.round(bounds.width/32))} × {number(Math.round(bounds.height/32))} m. Uwzględniono {number(heat.included)} grup z danymi. Brak danych pozostaje poza sumą.</p>}{analysis && <details><summary>Zakres i ograniczenia analizy</summary><ul className="hint">{analysis.assumptions.map(text => <li key={text}>{text}</li>)}</ul></details>}</section><aside className="panel map-detail"><MapLocations groups={visible} analysis={analysis} selected={selected} onSelect={focusGroup} /><h2>{selected ? buildingLabel(selected.name) : 'Wybierz miejsce z listy'}</h2>{selected && <p>{'Siatka mapy'} · {gameGrid(selected.pos[0],selected.pos[2])}<br /><small>{selected.name}</small></p>}{selected ? <><dl><div><dt>Pozycja x / y / z</dt><dd>{selected.pos.map(v => number(Math.round(v))).join(' / ')} m</dd></div><div><dt>Prototyp</dt><dd>{selected.prototype === 'known' ? 'Rozpoznany lokalnie' : 'Nierozstrzygnięty'}</dd></div><div><dt>Punkty po transformacji</dt><dd>{number(worldPoints.length)}</dd></div><div><dt>Ograniczenie konfiguracji</dt><dd>{number(selected.capacity)} przedmiotów</dd></div><div><dt>Dokładność pozycji</dt><dd>Transformacja RPY, niezweryfikowany początek modelu</dd></div></dl>{matchByGroup.get(selected.id)?.reasons.map(reason => <p key={reason}>{reason}</p>)}{pointProblems.map(problem => <p key={problem}>{problem}</p>)}<button onClick={() => onSource(selected.origin.path)}>Źródło · linia {selected.origin.line}</button></> : <p>Kliknij grupę albo dowolną komórkę rastra. Brak danych pozostaje stanem nierozstrzygniętym.</p>}
      {point && <div className="cell-detail"><h2>Komórka pod kursorem</h2><p>x {number(Math.round(point.x))} · z {number(Math.round(point.z))} m</p>{cell ? <dl><div><dt>Kolumna / wiersz</dt><dd>{cell.column} / {cell.row}</dd></div><div><dt>Usage</dt><dd>{cell.usage.join(', ') || 'Brak znanych flag'}</dd></div><div><dt>Value</dt><dd>{cell.value.join(', ') || 'Brak znanych flag'}</dd></div><div><dt>Maski usage / value</dt><dd>{cell.usageMask} / {cell.valueMask}</dd></div><div><dt>Nieznane bity</dt><dd>{cell.unknownUsage} / {cell.unknownValue}</dd></div><div><dt>Offset bajtowy usage / value</dt><dd>{cell.usageByte} / {cell.valueByte}</dd></div></dl> : <p>Brak rastra lub pozycja poza jego zakresem.</p>}</div>}
      {report.area && <p className="hint">Raster {number(report.area.columns)} × {number(report.area.rows)}, teren {number(report.area.worldWidth)} × {number(report.area.worldHeight)} m. Flagi prototypu i rastra łączone są przez OR. Dopasowanie jest analizą konfiguracji, nie pomiarem spawnu.</p>}</aside></div>
    <details className="panel map-options"><summary>Warstwy i ustawienia techniczne mapy</summary><div className="toolbar"><label>Widok<select value={display} onChange={event => setDisplay(event.target.value)}><option value="groups">Budynki</option><option value="density">Zagęszczenie grup</option><option value="capacity">Pojemność rozpoznanego podzbioru</option></select></label><label className="inline-check"><input type="checkbox" checked={showRaster} onChange={e => setShowRaster(e.target.checked)} />Pokaż raster flag CE</label></div>
    <div className="toolbar"><label>Szukaj grupy<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nazwa klasy budynku" /></label><label>Warstwa<select value={layer} onChange={event => { setLayer(event.target.value as 'usage' | 'value'); setBit(-1); }}><option value="usage">Usage</option><option value="value">Value</option></select></label><label>Flaga<select disabled={!report.area} value={bit} onChange={event => setBit(Number(event.target.value))}><option value={-1}>Dowolny ustawiony bit</option>{dictionary?.map((name,index) => <option key={index} value={index}>{name}</option>)}</select></label><label className="check"><input type="checkbox" checked={onlyMissing} onChange={event => setOnlyMissing(event.target.checked)} /> Brak prototypu</label><button onClick={() => setBounds(base)}>Cały zakres</button></div>
    </details>
    {reference && <div className="map-source" data-official-terrain={reference.id}><small>Mapa: {reference.author} · CETool · {reference.license} · wersja {reference.revision.slice(0,12)}</small><details><summary>Pochodzenie mapy</summary><p>{reference.source}</p><p>{reference.licenseUrl}</p></details></div>}
  </>;
}
