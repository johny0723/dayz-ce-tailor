import catalog from '../../resources/cetool/catalog.json';
import type { MissionReport } from './model';
import { child, parseXml } from './xml';

export type OfficialTerrain = 'chernarusplus' | 'enoch' | 'sakhal';
export interface OfficialMap {
  id: OfficialTerrain; name: string; worldSize: number; image: string; width: number; height: number;
  revision: string; source: string; sourceMap: string; sourceProject: string;
  sourceImageSha256: string; sourceProjectSha256: string; imageSha256: string;
  author: string; license: string; licenseUrl: string;
}
export const officialMaps = catalog as OfficialMap[];
export function detectOfficialTerrain(report: Pick<MissionReport,'name'|'packages'>): OfficialTerrain | undefined {
  const candidates = [...(report.packages ?? []).filter(p => p.kind==='terrain').flatMap(p => [p.terrain ?? '',p.id]),report.name];
  for (const candidate of candidates) {
    const terrain = /(?:^|[.\s/\\_-])(chernarusplus|enoch|livonia|sakhal)(?:$|[.\s/\\_-])/i.exec(candidate)?.[1].toLowerCase();
    if (terrain) return terrain==='livonia' ? 'enoch' : terrain as OfficialTerrain;
  }
}
export function selectOfficialMap(report: Pick<MissionReport,'name'|'packages'|'area'>,preferred?: OfficialTerrain): { map?: OfficialMap; reason?: string } {
  const id = preferred ?? detectOfficialTerrain(report),map = officialMaps.find(m => m.id===id);
  if (!map) return { reason: 'Brak rozpoznanego terenu CETool. Wybierz Chernarus, Livonię lub Sakhal, jeśli nazwa misji nie identyfikuje terenu.' };
  if (report.area && (report.area.worldWidth!==map.worldSize || report.area.worldHeight!==map.worldSize)) return { reason: `Mapa ${map.name} ma rozmiar ${map.worldSize} m, a dane misji ${report.area.worldWidth} × ${report.area.worldHeight} m. Podkład nie został nałożony.` };
  return { map };
}
export function parseCEToolProject(xml: string): { worldSize: number; background: string } {
  const root = parseXml(xml),global = child(root,'global');
  const worldSize = Number(child(global,'world')?.attrs.size),background = child(global,'background')?.attrs.file;
  if (root.name!=='zg-config' || !Number.isFinite(worldSize) || worldSize<=0 || background!=='map.png') throw new Error('Nieprawidłowy projekt mapy CETool.');
  return { worldSize,background };
}
