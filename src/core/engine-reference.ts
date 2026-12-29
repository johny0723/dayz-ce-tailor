/** DayZ Diag SpawnAnalyze("*") CSV. Raw engine counters are not probabilities. */
export const spawnAnalysisColumns = ['Class','Nominal','Total','Range','Group','GroupFree','Container','ContainerFree','Slot','SlotFree','Point','PointFree','Missing','PointWorked'] as const;
export type SpawnAnalysisRow = { Class: string } & Record<Exclude<typeof spawnAnalysisColumns[number],'Class'>,number>;
export interface SpawnProbeBinding {probeId:string;controlClass:string;worldName?:string}
export function assessSpawnProbe(binding:SpawnProbeBinding,record:unknown,csv:string|Buffer|undefined,attempt:number){
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(binding.probeId)||!/^\w+$/.test(binding.controlClass)||!Number.isInteger(attempt)||attempt<1||attempt>3)throw new Error('Nieprawidłowy kontrakt próby silnika.');
  const run=record as Record<string,unknown>;
  if(!run||typeof run!=='object'||run.ProbeId!==binding.probeId||run.Attempt!==attempt||typeof run.EngineVersion!=='string'||!/^\d+\.\d+\.[\d.]+$/.test(run.EngineVersion)||typeof run.WorldName!=='string'||!/^\w+$/.test(run.WorldName)||typeof run.GameTimeMs!=='number'||!Number.isSafeInteger(run.GameTimeMs)||run.GameTimeMs<0||(binding.worldName&&binding.worldName.toLowerCase()!==run.WorldName.toLowerCase()))throw new Error('Stary, niezgodny lub uszkodzony pomiar silnika.');
  const flag=(name:string)=>{const value=run[name];if(![true,false,0,1].includes(value as boolean|number))throw new Error('Nieprawidłowa flaga pomiaru: '+name);return value===true||value===1;};
  const spawnAnalyzeStarted=flag('SpawnAnalyzeStarted'),csvCopied=flag('CsvCopied');
  if(csvCopied&&csv===undefined)throw new Error('Brak zadeklarowanego eksportu próby.');
  const rows=csvCopied?parseSpawnAnalysis(csv!):[];
  const control=rows.find(row=>row.Class.toLowerCase()===binding.controlClass.toLowerCase());
  return {probeId:binding.probeId,engineVersion:run.EngineVersion,worldName:run.WorldName,attempt,gameTimeMs:run.GameTimeMs,spawnAnalyzeStarted,csvCopied,rows:rows.length,control,passed:spawnAnalyzeStarted&&csvCopied&&!!control&&control.Group>0&&control.Container>0&&control.Slot>0&&control.Point>0};
}
export interface EngineMapGroup { kind:'Static'|'Dynamic';name:string;position:[number,number];usageMask:number;valueMask:number;containers:number;points:number;slots:number }

/** map_complete.csv: section, group and container rows have different trailing lengths. */
export function parseEngineMapGroups(input: string | Buffer): EngineMapGroup[] {
  if(Buffer.byteLength(input)>32*1024*1024)throw new Error('Eksport map_complete przekracza 32 MiB.');
  const text=(typeof input==='string'?input:new TextDecoder('utf-8',{fatal:true}).decode(input)).replace(/^\uFEFF/,'');
  const lines=text.split(/\r\n|\n|\r/).filter(line=>line.trim());
  const expected=['Type','Group','Pos','UsageFlags','ValueFlags','Container','GroupCount','ContainerCount','PointCount','Points','Proxies','Slots','Loot','Occupied'];
  if(lines.shift()?.trim()!==expected.join(','))throw new Error('Nieobsługiwany nagłówek map_complete.');
  let kind:EngineMapGroup['kind']|undefined;
  const rows:EngineMapGroup[]=[];
  const uint=(raw:string|undefined,mask=false)=>{const n=Number(raw);if(!raw?.trim()||!Number.isSafeInteger(n)||n<0||(mask&&n>0xffffffff))throw new Error('Nieprawidłowy licznik lub maska map_complete.');return n;};
  for(const line of lines){
    const values=line.split(',').map(value=>value.trim());
    if(values.length>expected.length)throw new Error('Nieprawidłowa liczba kolumn map_complete.');
    if(values[0]){if(values[0]!=='Static'&&values[0]!=='Dynamic')throw new Error('Nieznana sekcja map_complete.');kind=values[0];continue;}
    if(!values[1])continue;
    const position=values[2]?.split(/\s+/).map(Number);
    if(!kind||!position||position.length!==2||!position.every(Number.isFinite)||!/^\w+$/.test(values[1]))throw new Error('Nieprawidłowa instancja grupy map_complete.');
    rows.push({kind,name:values[1],position:position as [number,number],usageMask:uint(values[3],true),valueMask:uint(values[4],true),containers:uint(values[7]),points:uint(values[8]),slots:uint(values[11])});
  }
  if(!rows.length)throw new Error('map_complete nie zawiera instancji grup.');return rows;
}

export function parseSpawnAnalysis(input: string | Buffer): SpawnAnalysisRow[] {
  if (Buffer.byteLength(input)>16*1024*1024) throw new Error('Referencja SpawnAnalyze przekracza 16 MiB.');
  const text = (typeof input==='string' ? input : new TextDecoder('utf-8',{fatal:true}).decode(input)).replace(/^\uFEFF/,'');
  const lines = text.split(/\r\n|\n|\r/).filter(line=>line.trim());
  const header = lines.shift()?.split(',').map(value=>value.trim());
  if (!header || header.length!==spawnAnalysisColumns.length || !spawnAnalysisColumns.every(name=>header.includes(name)) || new Set(header).size!==header.length) throw new Error('Nieobsługiwany nagłówek SpawnAnalyze; zachowaj oryginalny eksport Diag.');
  if (lines.length>100000) throw new Error('Referencja ma zbyt wiele wierszy.');
  const rows: SpawnAnalysisRow[] = [],names = new Set<string>();
  for (const [index,line] of lines.entries()) {
    const values = line.split(',').map(value=>value.trim());
    if (values.length!==header.length) throw new Error(`SpawnAnalyze: nieprawidłowa liczba kolumn w wierszu ${index+2}.`);
    const row = {} as SpawnAnalysisRow;
    for (const [column,name] of header.entries()) {
      const raw = values[column];
      if (name==='Class') {
        if (!/^[a-zA-Z0-9_]+$/.test(raw) || names.has(raw.toLowerCase())) throw new Error(`SpawnAnalyze: brak lub duplikat klasy w wierszu ${index+2}.`);
        names.add(raw.toLowerCase()); row.Class = raw;
      } else {
        const value = Number(raw);
        if (!raw || !Number.isFinite(value) || (name!=='Range'&&!Number.isSafeInteger(value)) || (name!=='Missing'&&value<0)) throw new Error(`SpawnAnalyze: nieprawidłowe ${name} w wierszu ${index+2}.`);
        row[name as keyof Omit<SpawnAnalysisRow,'Class'>] = value;
      }
    }
    rows.push(row);
  }
  if (!rows.length) throw new Error('Eksport SpawnAnalyze nie zawiera pomiarów.');
  return rows;
}
