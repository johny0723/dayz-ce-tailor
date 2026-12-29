import path from 'node:path';
import { lstat, realpath } from 'node:fs/promises';
export function relativePath(value: string): string {
  const normalized = value.replaceAll('\\', '/');
  if (!normalized || normalized.startsWith('/') || normalized.split('/').some(part => !part || part === '.' || part === '..' || /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part))) throw new Error(`Niebezpieczna ścieżka: ${value}`);
  return normalized;
}
export function excluded(value: string): boolean { return value.split(/[\\/]/).some(part => /^storage_/i.test(part) || ['.git', '.svn', 'node_modules', '.ce-atlas', PROJECT_DIRECTORY].includes(part.toLowerCase()) || part.toLowerCase().startsWith('.dayz-ce-tailor-tmp-')); }
export function isWithin(parent: string, target: string): boolean {
  const relative = path.relative(parent, target);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}
export const PROJECT_DIRECTORY = '.dayz-ce-tailor';
async function resolvedTarget(target: string): Promise<string> {
  let b: string,ancestor=path.resolve(target);
  const missing:string[]=[];
  for (;;) {
    try { b=path.join(await realpath(ancestor),...missing);break; }
    catch(error) {
      if ((error as NodeJS.ErrnoException).code!=='ENOENT' || path.dirname(ancestor)===ancestor) throw error;
      missing.unshift(path.basename(ancestor));ancestor=path.dirname(ancestor);
    }
  }
  return b;
}
/** Project data may live in the reserved, import-excluded mission subdirectory. */
export async function assertProjectLocation(mission: string | undefined, project: string): Promise<void> {
  if (!mission) return;
  const a = await realpath(mission), b = await resolvedTarget(project);
  if (path.basename(b).toLowerCase() === PROJECT_DIRECTORY && path.relative(a,path.dirname(b)) === '') return;
  await assertSeparate(mission,project);
}
export async function assertSeparate(input: string | undefined, target: string): Promise<void> {
  if (!input) return;
  const a = await realpath(input), b = await resolvedTarget(target);
  if (isWithin(a, b) || isWithin(b, a)) throw new Error('Wybierz osobny katalog poza źródłową misją lub projektem.');
}
export async function assertNoLink(target: string): Promise<void> {
  if ((await lstat(target)).isSymbolicLink()) throw new Error(`Dowiązanie nie jest obsługiwane: ${target}`);
}
