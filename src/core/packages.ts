import { createHash } from 'node:crypto';
import type { ClassRecord, PackageInfo, PackageManifest, ProjectState, Snapshot } from './model';
import { excluded, relativePath } from './paths';
import { reconcileFamilies } from './policies';
export const PACKAGE_ROOT = '.__ce_atlas_packages__';
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export function validatePackage(value: unknown): PackageManifest {
  const m = value as PackageManifest;
  if (!m || m.format !== 1 || !/^[a-z0-9][a-z0-9._-]{0,79}$/.test(m.id) || !['terrain','catalog'].includes(m.kind) || !Array.isArray(m.entries) || m.entries.length > 20000) throw new Error('Nieobsługiwany manifest atlas-package.json.');
  for (const field of ['name','revision','gameVersion','source','license'] as const) if (typeof m[field] !== 'string' || !m[field].trim() || m[field].length > 2000) throw new Error(`Pakiet wymaga pola ${field}.`);
  if (m.kind === 'terrain' && (typeof m.terrain !== 'string' || !m.terrain.trim())) throw new Error('Pakiet terenu wymaga identyfikatora terenu.');
  if (m.kind === 'catalog' && (m.entries.length || !m.catalog)) throw new Error('Katalog klas nie może aktywować dokumentów CE. Wymagany plik catalog.');
  const logical = new Set<string>();
  for (const entry of m.entries) {
    relativePath(entry.path); relativePath(entry.logicalPath);
    const lower = entry.logicalPath.toLowerCase();
    if (excluded(entry.path) || excluded(entry.logicalPath) || lower.startsWith(PACKAGE_ROOT.toLowerCase()) || logical.has(lower)) throw new Error('Niejednoznaczne lub niedozwolone mapowanie pakietu.');
    logical.add(lower);
  }
  if (m.catalog) relativePath(m.catalog);
  return m;
}
export function describePackages(files: Map<string,Buffer>): { packages: PackageInfo[]; catalog: ClassRecord[] } {
  const packages: PackageInfo[] = [], catalog: ClassRecord[] = [];
  const ids = new Set<string>();
  for (const [file,bytes] of files) {
    if (!file.startsWith(PACKAGE_ROOT + '/') || !file.endsWith('/atlas-package.json')) continue;
    const manifest = validatePackage(JSON.parse(bytes.toString('utf8')));
    const prefix = `${PACKAGE_ROOT}/${manifest.id}/`;
    if (file !== prefix + 'atlas-package.json' || ids.has(manifest.id)) throw new Error('Nieprawidłowa tożsamość pakietu.');
    ids.add(manifest.id);
    const digest = createHash('sha256');
    for (const [name,data] of [...files].filter(([name]) => name.startsWith(prefix)).sort(([a],[b]) => a < b ? -1 : 1)) digest.update(name.slice(prefix.length) + '\0' + hash(data) + '\n');
    for (const entry of manifest.entries) if (!files.has(prefix + entry.path)) throw new Error(`Brak zasobu pakietu: ${entry.path}`);
    packages.push({ ...manifest,hash: digest.digest('hex') });
    if (manifest.catalog) {
      const bytes = files.get(prefix + manifest.catalog);
      if (!bytes || bytes.length > 32 * 1024 * 1024) throw new Error('Brak katalogu klas lub przekroczony limit 32 MiB.');
      const items = JSON.parse(bytes.toString('utf8')) as ClassRecord[];
      if (!Array.isArray(items) || items.length > 200000) throw new Error('Nieprawidłowy katalog klas.');
      const names = new Set<string>();
      for (const item of items) {
        if (!item || typeof item.name !== 'string' || !/^[A-Za-z0-9_]+$/.test(item.name) || names.has(item.name.toLowerCase()) || (item.parent !== undefined && typeof item.parent !== 'string') || (item.equivalence !== undefined && typeof item.equivalence !== 'string')) throw new Error('Nieprawidłowy lub powtórzony rekord katalogu klas.');
        names.add(item.name.toLowerCase()); catalog.push({ ...item,packageId: manifest.id });
      }
    }
  }
  if (packages.filter(p => p.kind === 'terrain').length > 1) throw new Error('Projekt może mieć jeden aktywny pakiet terenu. Odłącz poprzedni przed zmianą terenu.');
  for (const name of files.keys()) if (name.startsWith(PACKAGE_ROOT + '/') && !packages.some(p => name.startsWith(`${PACKAGE_ROOT}/${p.id}/`))) throw new Error('Zasób bez manifestu pakietu.');
  return { packages: packages.sort((a,b) => a.id.localeCompare(b.id)),catalog };
}
export function packageSource(file: string, packages: PackageInfo[]): { scope: 'package'; packageId: string; logicalPath?: string } | undefined {
  const item = packages.find(p => file.startsWith(`${PACKAGE_ROOT}/${p.id}/`));
  if (!item) return;
  const local = file.slice(`${PACKAGE_ROOT}/${item.id}/`.length);
  return { scope: 'package',packageId: item.id,logicalPath: item.entries.find(e => e.path === local)?.logicalPath };
}
export async function attachPackage(snapshot: Snapshot, input: string,options:import('./operations').OperationOptions={}): Promise<Snapshot> {
  options.signal?.throwIfAborted();
  const { readInput,analyzeFiles } = await import('./importer');
  const { files: imported } = await readInput(input,{ ...options,rootMarker: 'atlas-package.json' });
  const bytes = imported.get('atlas-package.json');
  if (!bytes || bytes.length > 1024 * 1024) throw new Error('Brak atlas-package.json w katalogu głównym pakietu lub manifest przekracza 1 MiB.');
  const manifest = validatePackage(JSON.parse(bytes.toString('utf8')));
  const files = new Map([...snapshot.files].filter(([p]) => !p.startsWith(`${PACKAGE_ROOT}/${manifest.id}/`)));
  for (const [file,bytes] of imported) {
    options.signal?.throwIfAborted();
    if (file.startsWith(PACKAGE_ROOT + '/')) throw new Error('Zagnieżdżone pakiety nie są obsługiwane.');
    files.set(`${PACKAGE_ROOT}/${manifest.id}/${file}`,bytes);
  }
  return analyzeFiles(files,snapshot.report.name,[],progress=>{options.signal?.throwIfAborted();options.progress?.(progress);options.signal?.throwIfAborted();});
}
export async function detachPackage(snapshot: Snapshot, id: string,options:import('./operations').OperationOptions={}): Promise<Snapshot> {
  options.signal?.throwIfAborted();
  if (!snapshot.report.packages?.some(p => p.id === id)) throw new Error('Nieznany pakiet.');
  const { analyzeFiles } = await import('./importer');
  return analyzeFiles(new Map([...snapshot.files].filter(([p]) => !p.startsWith(`${PACKAGE_ROOT}/${id}/`))),snapshot.report.name,[],progress=>{options.signal?.throwIfAborted();options.progress?.(progress);options.signal?.throwIfAborted();});
}
export function rebaseState(state: ProjectState, snapshot: Snapshot): ProjectState {
  return reconcileFamilies({ ...state,snapshot: snapshot.report.snapshot,sets: state.sets.map(set => ({ ...set,snapshot: snapshot.report.snapshot })) },snapshot.report);
}
