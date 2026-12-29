import type { MapPlace } from './model';

export function terrainPlaces(config: string): MapPlace[] {
  const places: MapPlace[] = [];
  for (const match of config.matchAll(/class\s+(\w+)(?:\s*:\s*\w+)?\s*\{/g)) {
    const start = match.index!+match[0].length;
    let depth = 1,end = start,quoted = false;
    for (;end<config.length;end++) {
      const char = config[end];
      if (char === '"' && config[end-1] !== '\\') quoted = !quoted;
      if (quoted) continue;
      if (char === '{') depth++; else if (char === '}' && --depth === 0) break;
    }
    const body = config.slice(start,end);
    if (/\bclass\s+\w+/.test(body)) continue;
    const position = /position\s*\[\s*\]\s*=\s*\{\s*([\d.eE+-]+)\s*,\s*([\d.eE+-]+)\s*\}/.exec(body);
    const localName = /\bname\s*=\s*"([^"]+)"/.exec(body)?.[1];
    const kind = /\btype\s*=\s*"([^"]+)"/.exec(body)?.[1];
    if (!position || !localName || !kind) continue;
    const x = Number(position[1]),z = Number(position[2]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    places.push({ name: match[1].replace(/^(Settlement_|Name_|Village_|City_)/i,'').replaceAll('_',' '),localName,x,z,kind });
  }
  return places;
}
export function satelliteLayout(files: string[], width: number,height: number, material: string) {
  const tiles = files.flatMap(file => { const m = /^s_(\d+)_(\d+)_lco\.paa$/i.exec(file); return m ? [{ file,column: Number(m[1]),row: Number(m[2]) }] : []; });
  if (!tiles.length || tiles.length > 4096) throw new Error('Nie znaleziono obsługiwanej siatki satelitarnej s_*_lco.paa.');
  const columns = Math.max(...tiles.map(t => t.column))+1, rows = Math.max(...tiles.map(t => t.row))+1;
  if (tiles.length !== columns*rows || new Set(tiles.map(t => `${t.column}:${t.row}`)).size !== tiles.length) throw new Error('Siatka satelitarna jest niekompletna.');
  const transform = /class\s+TexGen3\s*\{[\s\S]*?aside\[\]\s*=\s*\{\s*([\d.eE+-]+),0,0\s*\}[\s\S]*?dir\[\]\s*=\s*\{0,\s*([\d.eE+-]+),0\s*\}[\s\S]*?pos\[\]\s*=\s*\{\s*([\d.eE+-]+),\s*([\d.eE+-]+)/.exec(material);
  if (!transform || Number(transform[1]) <= 0 || Math.abs(Number(transform[1])+Number(transform[2]))>1e-8) throw new Error('Nie rozpoznano kalibracji satelity w materiale terenu.');
  const tileWorldSpan = 1/Number(transform[1]);
  const overlapX = (tileWorldSpan-width/columns)/2,overlapZ = (tileWorldSpan-height/rows)/2;
  const fract = (n: number) => n-Math.floor(n);
  if (![width,height].every(n => Number.isFinite(n) && n>0) || overlapX<0 || overlapZ<0 || Math.abs(fract(Number(transform[3]))*tileWorldSpan-overlapX)>.01 || Math.abs(fract(Number(transform[4]))*tileWorldSpan-overlapZ)>.01) throw new Error('Wymiary rastra i kalibracja kafli nie są zgodne.');
  return { tiles,columns,rows,tileWorldSpan,overlapX,overlapZ };
}
