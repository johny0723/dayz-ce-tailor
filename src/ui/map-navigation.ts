import type { GroupInstance, MapPlace, SpatialAnalysis } from '../core/model';
export const gameGrid = (x: number,z: number) => `${String(Math.floor(x/100)).padStart(3,'0')} / ${String(Math.floor(z/100)).padStart(3,'0')}`;
export function nearestPlace(x: number,z: number,places: MapPlace[] = []): MapPlace | undefined {
  let closest: MapPlace | undefined,distance = 3000**2;
  for (const p of places) { const d = (p.x-x)**2+(p.z-z)**2; if (d<distance) { closest = p; distance = d; } }
  return closest;
}
export function buildingLabel(name: string): string {
  if (/barrack/i.test(name)) return 'Koszary';
  if (/hospital|medical|health/i.test(name)) return 'Budynek medyczny';
  if (/police/i.test(name)) return 'Posterunek policji';
  if (/firestation/i.test(name)) return 'Remiza';
  if (/mil_/i.test(name)) return 'Obiekt wojskowy';
  if (/house|village|city_/i.test(name)) return 'Budynek mieszkalny';
  if (/ind_|factory|warehouse/i.test(name)) return 'Obiekt przemysłowy';
  return name.replace(/^Land_/,'').replaceAll('_',' ');
}
export function locationRows(groups: GroupInstance[],analysis?: SpatialAnalysis,places: MapPlace[] = []) {
  const matches = new Map(analysis?.matches.map(m => [m.groupId,m]));
  return groups.map(group => ({ group,place: nearestPlace(group.pos[0],group.pos[2],places),match: matches.get(group.id) }));
}
