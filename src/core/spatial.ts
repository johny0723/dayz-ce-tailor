import type { ContainerPrototype, EconomySet, Filters, GeometryModel, GroupInstance, GroupPrototype, MissionReport, Snapshot, SpatialAnalysis, SpatialMatch, WorldPoint } from './model';
import { child, children, descendants, type XmlNode } from './xml';
import { AreaFlags } from './areaflags';
import { effectiveValues } from './resolution';
import { spawnProfile } from './scenario-operations';
type Vec = [number,number,number];
const vector = (text?: string): Vec | undefined => { const values = text?.trim().split(/\s+/).map(Number); return values?.length === 3 && values.every(Number.isFinite) ? values as Vec : undefined; };
const limit = (value: string | undefined, fallback?: number) => value === undefined ? fallback : Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : undefined;
function filters(node: XmlNode): Filters {
  const names = (name: string,attribute = 'name') => children(node,name).map(n => n.attrs[attribute]).filter(Boolean);
  return { category: names('category'),tag: names('tag'),usage: names('usage'),value: names('value'),usageUser: names('usage','user'),valueUser: names('value','user') };
}
export function buildGeometry(report: MissionReport, trees: Map<string,XmlNode>): GeometryModel {
  const prototypes: GroupPrototype[] = [];
  const aliases: GeometryModel['aliases'] = { usage: {},value: {} };
  for (const source of report.sources.filter(s => s.status === 'active')) {
    const root = trees.get(source.path); if (!root) continue;
    if (source.kind === 'userlimits') for (const kind of ['usage','value'] as const) for (const user of children(child(root,kind + 'flags'),'user')) aliases[kind][user.attrs.name] = children(user,kind).map(n => n.attrs.name);
    if (source.kind !== 'prototypes') continue;
    const defaults = children(child(root,'defaults'),'default');
    const groupLimit = limit(defaults.find(n => n.attrs.name === 'group')?.attrs.lootmax);
    const containerLimit = limit(defaults.find(n => n.attrs.name === 'container')?.attrs.lootmax);
    for (const group of children(root,'group')) {
      const containers: ContainerPrototype[] = children(group,'container').map((container,index) => ({ ...filters(container),id: source.path + ':' + group.start + ':' + index,name: container.attrs.name ?? `container-${index}`,limit: limit(container.attrs.lootmax,containerLimit),points: children(container,'point').map(n => vector(n.attrs.pos)).filter((v): v is Vec => !!v),origin: { path: source.path,line: container.line } }));
      prototypes.push({ ...filters(group),name: group.attrs.name,limit: limit(group.attrs.lootmax,groupLimit),containers,origin: { path: source.path,line: group.line },hasDispatch: descendants(group,'dispatch').length > 0,proxies: descendants(group,'proxy').filter(n => n.attrs.name).map(node => ({ name: node.attrs.name,pos: vector(node.attrs.pos) ?? [0,0,0],rotation: vector(node.attrs.rpy) })) });
    }
  }
  return { prototypes,aliases };
}
/** DayZ 1.30 Diag basis samples: Ry(yaw) · Rx(-pitch) · Rz(-roll). Model origins remain separate. */
export function rotate(point: Vec, rpy: Vec): Vec {
  const [roll,pitch,yaw] = rpy.map((value,index) => value * Math.PI / 180 * (index<2 ? -1 : 1));
  const x = point[0]*Math.cos(roll) - point[1]*Math.sin(roll);
  const y = point[0]*Math.sin(roll) + point[1]*Math.cos(roll);
  const z = point[2];
  const yy = y*Math.cos(pitch) - z*Math.sin(pitch), zz = y*Math.sin(pitch) + z*Math.cos(pitch);
  return [x*Math.cos(yaw) + zz*Math.sin(yaw),yy,-x*Math.sin(yaw) + zz*Math.cos(yaw)];
}
const add = (a: Vec,b: Vec): Vec => [a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export class SpatialIndex {
  private buckets = new Map<string,GroupInstance[]>();
  constructor(groups: GroupInstance[], private cellSize = 512) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) throw new Error('Rozmiar komórki indeksu musi być dodatni.');
    for (const group of groups) { const key = this.key(group.pos[0],group.pos[2]); this.buckets.set(key,[...(this.buckets.get(key) ?? []),group]); }
  }
  private key(x: number,z: number) { return `${Math.floor(x/this.cellSize)}:${Math.floor(z/this.cellSize)}`; }
  query(x: number,z: number,width: number,height: number): GroupInstance[] {
    if (![x,z,width,height].every(Number.isFinite) || width < 0 || height < 0) throw new Error('Nieprawidłowy zakres indeksu.');
    const output: GroupInstance[] = [];
    const minX = Math.floor(x/this.cellSize),maxX = Math.floor((x+width)/this.cellSize),minZ = Math.floor(z/this.cellSize),maxZ = Math.floor((z+height)/this.cellSize);
    const inspect = (groups: GroupInstance[]) => { for (const group of groups) if (group.pos[0] >= x && group.pos[0] <= x+width && group.pos[2] >= z && group.pos[2] <= z+height) output.push(group); };
    if ((maxX-minX+1)*(maxZ-minZ+1) > this.buckets.size) for (const groups of this.buckets.values()) inspect(groups);
    else for (let cx=minX;cx<=maxX;cx++) for (let cz=minZ;cz<=maxZ;cz++) inspect(this.buckets.get(`${cx}:${cz}`) ?? []);
    return output;
  }
}
export class SpatialAnalyzer {
  private byName = new Map<string,GroupPrototype[]>();
  private area?: AreaFlags;
  readonly index: SpatialIndex;
  constructor(private snapshot: Snapshot) {
    for (const prototype of snapshot.geometry?.prototypes ?? []) this.byName.set(prototype.name.toLowerCase(),[...(this.byName.get(prototype.name.toLowerCase()) ?? []),prototype]);
    const source = snapshot.report.sources.find(s => s.kind === 'areaflags' && s.status === 'active');
    if (source && snapshot.report.area) this.area = new AreaFlags(snapshot.files.get(source.path)!,snapshot.report.area.usageNames,snapshot.report.area.valueNames);
    this.index = new SpatialIndex(snapshot.report.groups);
  }
  points(groupId: string): { points: WorldPoint[]; problems: string[] } {
    const group = this.snapshot.report.groups.find(g => g.id === groupId); if (!group) throw new Error('Nieznana instancja grupy.');
    const points: WorldPoint[] = [],problems: string[] = [];
    if (!group.rotation) return { points,problems: ['Brak jawnego rpy grupy; transformacja punktów nierozstrzygnięta.'] };
    const visit = (name: string,transform: (v: Vec) => Vec,seen: string[],route: WorldPoint['route'],trail = '') => {
      if (seen.includes(name.toLowerCase()) || seen.length >= 16) { problems.push(`Cykl lub zbyt głębokie proxy: ${name}`); return; }
      const matches = this.byName.get(name.toLowerCase());
      if (matches?.length !== 1) { problems.push(`Prototyp ${name} nie jest jednoznaczny.`); return; }
      const proto = matches[0];
      for (const container of proto.containers) for (const [index,point] of container.points.entries()) {
        if (points.length >= 20000) { problems.push('Przekroczono limit 20 000 punktów jednej grupy.'); return; }
        points.push({ id: `${group.id}/${trail}/${container.id}/${index}`,pos: transform(point),route,container: container.name,origin: container.origin,accuracy: 'unverified-model-origin' });
      }
      for (const [proxyIndex,proxy] of proto.proxies.entries()) {
        if (!proxy.rotation) { problems.push(`Proxy ${proxy.name} nie ma jawnego rpy.`); continue; }
        visit(proxy.name,point => transform(add(rotate(point,proxy.rotation!),proxy.pos)),[...seen,name.toLowerCase()],'proxy',trail + '/' + proxyIndex);
      }
    };
    visit(group.name,point => add(rotate(point,group.rotation!),group.pos),[],'loot');
    return { points,problems };
  }
  analyze(typeId: string,set?: EconomySet): SpatialAnalysis {
    const { report,geometry } = this.snapshot;
    const originalType = report.types.find(t => t.id === typeId); if (!originalType) throw new Error('Nieznana definicja przedmiotu.');
    const type = spawnProfile(originalType,report,set);
    if (set && set.snapshot !== report.snapshot) throw new Error('Set odnosi się do innej wersji źródeł.');
    if (set) effectiveValues(type,set); // Surface rule conflicts before returning a preview.
    const ambiguousType=report.types.filter(candidate=>candidate.name.toLowerCase()===type.name.toLowerCase()).length!==1;
    const expand = (values: string[],users: string[],kind: 'usage' | 'value') => {
      const result = [...values]; let unknown = false;
      for (const user of users) { const names = geometry?.aliases[kind][user]; if (!names) unknown = true; else result.push(...names); }
      return { names: [...new Set(result)],unknown };
    };
    const matches: SpatialMatch[] = report.groups.map(group => {
      if(ambiguousType)return {groupId:group.id,status:'unresolved',reasons:['Klasa ma kilka definicji; nie wybrano konfiguracji efektywnej na podstawie kolejności ładowania.']};
      if (type.flags.deloot === '1') return { groupId: group.id,status: 'unresolved',reasons: ['Klasa z deloot wymaga osobnego kontekstu wydarzenia.'] };
      if(report.lootSpawner&&['missing','inactive'].includes(report.lootSpawner.state))return {groupId:group.id,status:'rejected',points:0,capacity:0,reasons:['Zwykły loot jest wyłączony: brak aktywnego systemowego zdarzenia Loot.']};
      if(report.lootSpawner&&report.lootSpawner.state!=='active')return {groupId:group.id,status:'unresolved',reasons:['Nie potwierdzono jednoznacznego aktywnego systemowego zdarzenia Loot.']};
      const prototypes = this.byName.get(group.name.toLowerCase());
      if (prototypes?.length !== 1) return { groupId: group.id,status: 'unresolved',reasons: ['Brak jednoznacznego prototypu.'] };
      const proto = prototypes[0];
      const reasons = new Set<string>(); let eligiblePoints = 0,capacity = 0,uncertain = false,possible = false;
      const areaCell = this.area?.sample(group.pos[0],group.pos[2]);
      for (const container of proto.containers) {
        const category = container.category.length ? container.category : proto.category;
        const tags = container.tag.length ? container.tag : proto.tag;
        if (type.category.length && !category.some(name => type.category.includes(name))) continue;
        if (type.tag.length && !tags.some(name => type.tag.includes(name))) continue;
        let spatialUnknown = false,spatialRejected = false;
        for (const kind of ['usage','value'] as const) {
          const itemFlags = expand(type[kind],type[kind === 'usage' ? 'usageUser' : 'valueUser'] ?? [],kind);
          if (itemFlags.unknown) { spatialUnknown = true; reasons.add(`Nieznana grupa flag ${kind} przedmiotu.`); }
          if (!itemFlags.names.length && !itemFlags.unknown) continue;
          const flags = expand(proto[kind],proto[kind === 'usage' ? 'usageUser' : 'valueUser'],kind);
          if (flags.unknown) { spatialUnknown = true; reasons.add(`Nieznana grupa flag ${kind}.`); }
          // Controlled SpawnAnalyze 1.30.164484.93: literal container usage/value
          // do not filter ordinary loot. Container user aliases remain unverified.
          if (container[kind==='usage'?'usageUser':'valueUser'].length) { spatialUnknown=true;reasons.add(`Aliasy ${kind} kontenera wymagają osobnego potwierdzenia.`); }
          // map_complete, DayZ 1.30.164484: instance masks = prototype OR raster.
          const available = [...new Set([...flags.names,...(areaCell?.[kind] ?? [])])];
          if(this.area && !areaCell){spatialUnknown=true;reasons.add('Pozycja poza zakresem rastra.');}
          if(areaCell && areaCell[kind==='usage'?'unknownUsage':'unknownValue']){spatialUnknown=true;reasons.add(`Raster zawiera nierozpoznane bity ${kind}.`);}
          if (this.snapshot.report.area && itemFlags.names.some(name=>!this.snapshot.report.area![kind==='usage'?'usageNames':'valueNames'].includes(name))) { spatialUnknown=true;reasons.add(`Przedmiot używa niezdefiniowanej flagi ${kind}.`); }
          if (!itemFlags.names.some(name => available.includes(name))) {
            if (areaCell && !itemFlags.unknown && !flags.unknown && !spatialUnknown) spatialRejected=true;
            else { spatialUnknown=true;reasons.add(`Brak pełnego potwierdzenia dostępnych flag ${kind}.`); }
          }
        }
        if (spatialRejected) continue;
        possible=true;
        if (container.limit === undefined || proto.limit === undefined) { uncertain = true; reasons.add('Brak rozpoznanych limitów grupy lub kontenera.'); }
        if (spatialUnknown) { uncertain = true; continue; }
        eligiblePoints += container.points.length;
        if (container.limit !== undefined) capacity += Math.min(container.points.length,container.limit);
      }
      if (proto.proxies.length) { uncertain = true; reasons.add('Proxy wymagają osobnego rozstrzygnięcia filtrów i współdzielonych ograniczeń.'); }
      if (proto.hasDispatch) { uncertain=true;reasons.add('Dispatch wymaga osobnego rozstrzygnięcia ograniczeń i pojemności.'); }
      if (!possible && !proto.proxies.length && !proto.hasDispatch) return { groupId: group.id,status: 'rejected',points: 0,capacity: 0,reasons: ['Nie pasują filtry żadnego lokalnego kontenera.'] };
      if (uncertain) return { groupId: group.id,status: 'unresolved',points: eligiblePoints || undefined,capacity: undefined,reasons: [...reasons] };
      return { groupId: group.id,status: 'allowed',points: eligiblePoints,capacity: Math.min(capacity,proto.limit!),reasons: ['Pasujące filtry lokalnego modelu; flagi grupy i rastra połączono przez OR.'] };
    });
    const allowed = matches.filter(m => m.status === 'allowed'),unresolved = matches.filter(m => m.status === 'unresolved');
    const sources = [...new Set([type.origin.path,...report.sources.filter(s => s.status==='active' && ['prototypes','groups','dirt','areaflags','limits','userlimits','events'].includes(s.kind)).map(s => s.path)])];
    const scope = `Zwykły loot, ${type.name}, w kontekście systemowego Loot; poza lootem wydarzeń, dispatch i pomiarami serwera.`;
    const coverage = `${allowed.length} dopuszczonych, ${unresolved.length} nierozstrzygniętych, ${matches.length} lokalnych grup.`;
    return { snapshot: report.snapshot,typeId,setId: set?.id,matches,algorithm: 'ce-local-v3',metrics: [
      { id: 'allowed-groups',unit: 'grupy',value: allowed.length,evidence: 'configuration',scope,sources,coverage },
      { id: 'unresolved-groups',unit: 'grupy',value: unresolved.length,evidence: 'configuration',scope,sources,coverage },
      { id: 'points-confirmed-subset',unit: 'punkty',value: allowed.reduce((sum,m) => sum + (m.points ?? 0),0),evidence: 'configuration',scope,sources,coverage },
      { id: 'capacity-confirmed-subset',unit: 'przedmioty',value: allowed.reduce((sum,m) => sum + (m.capacity ?? 0),0),evidence: 'configuration',scope,sources,coverage },
      { id: 'resolved-share',unit: '%',value: matches.length ? (matches.length-unresolved.length)/matches.length*100 : null,numerator: matches.length-unresolved.length,denominator: matches.length,evidence: 'configuration',scope,sources,coverage },
    ],assumptions: ['DayZ Diag 1.30.164484.93 potwierdził OR flag grupy i rastra oraz 22 kontrolowane przypadki filtrów zwykłego lootu bez duplikatów; poza próbą pozostają aliasy kontenera, proxy, dispatch i dynamika spawnu.','Pojemność dotyczy wyłącznie lokalnych limitów rozstrzygniętego podzbioru; nie jest zajęciem świata ani potwierdzoną pojemnością po uwzględnieniu powiązań między grupami.','Każdy kontener i limit grupy są zliczane raz, niezależnie od liczby pasujących kategorii.','Współrzędne punktów wynikają z jawnej transformacji RPY; brak zweryfikowanych początków wszystkich modeli.'] };
  }
}
