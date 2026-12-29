import { createHash,randomUUID } from 'node:crypto';
import { mkdir,open,readFile,rename,rm } from 'node:fs/promises';
import path from 'node:path';
import { assertNoLink } from './paths';
export interface UpdateManifest { product: 'dayz-ce-tailor'; version: string; platform: 'win32-x64'; url: string; sha256: string; size: number }
function version(value: string): number[] { if (!/^\d+\.\d+\.\d+$/.test(value)) throw new Error('Aktualizator obsługuje stabilne wersje major.minor.patch.'); return value.split('.').map(Number); }
export function newer(candidate: string,current: string): boolean { const a=version(candidate),b=version(current); for (let i=0;i<3;i++) if (a[i]!==b[i]) return a[i]>b[i]; return false; }
function https(value: string): URL { const url=new URL(value); if (url.protocol!=='https:' || url.username || url.password) throw new Error('Źródło aktualizacji musi używać HTTPS bez danych logowania w URL.'); return url; }
export function validateUpdateManifest(value: unknown): UpdateManifest {
  const m=value as UpdateManifest;
  if (!m || m.product!=='dayz-ce-tailor' || m.platform!=='win32-x64' || typeof m.version!=='string' || typeof m.url!=='string' || !/^[a-f0-9]{64}$/.test(m.sha256) || !Number.isSafeInteger(m.size) || m.size<1 || m.size>1024*1024*1024) throw new Error('Nieprawidłowy manifest aktualizacji.');
  version(m.version); https(m.url); return m;
}
export async function checkUpdate(url: string,current: string,request: typeof fetch=fetch): Promise<{ manifest: UpdateManifest; available: boolean }> {
  https(url); const response=await request(url,{ redirect:'error',signal:AbortSignal.timeout(20000) });
  if (!response.ok || !response.body) throw new Error('Nie udało się odczytać manifestu aktualizacji.');
  const chunks: Uint8Array[]=[]; let size=0;
  for await (const chunk of response.body) { size+=chunk.length; if (size>65536) throw new Error('Manifest przekracza 64 KiB.'); chunks.push(chunk); }
  const manifest=validateUpdateManifest(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  return { manifest,available:newer(manifest.version,current) };
}
export async function downloadUpdate(manifest: UpdateManifest,directory: string,signal?: AbortSignal,progress?: (done: number,total: number)=>void,request: typeof fetch=fetch): Promise<string> {
  validateUpdateManifest(manifest); await mkdir(directory,{ recursive:true }); await assertNoLink(directory);
  const target=path.join(directory,`DayZ-CE-Tailor-Setup-${manifest.version}.exe`);
  try { await assertNoLink(target); const bytes=await readFile(target); if (bytes.length===manifest.size && createHash('sha256').update(bytes).digest('hex')===manifest.sha256) return target; throw new Error('Plik cache tej wersji ma inną zawartość.'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; }
  const temporary=path.join(directory,'.download-'+randomUUID());
  try {
    const response=await request(manifest.url,{ redirect:'error',signal:signal ?? AbortSignal.timeout(600000) });
    if (!response.ok || !response.body) throw new Error('Pobranie instalatora nie powiodło się.');
    const h=await open(temporary,'wx'),digest=createHash('sha256'); let size=0;
    try { for await (const chunk of response.body) { signal?.throwIfAborted(); size+=chunk.length; if (size>manifest.size) throw new Error('Instalator przekracza rozmiar z manifestu.'); digest.update(chunk); await h.writeFile(chunk); progress?.(size,manifest.size); } await h.sync(); }
    finally { await h.close(); }
    if (size!==manifest.size || digest.digest('hex')!==manifest.sha256) throw new Error('Rozmiar lub SHA-256 instalatora jest niezgodny z manifestem.');
    await rename(temporary,target); return target;
  } finally { await rm(temporary,{ force:true }); }
}
export async function verifyUpdate(file: string,manifest: UpdateManifest): Promise<void> {
  validateUpdateManifest(manifest); await assertNoLink(file); const bytes=await readFile(file);
  if (bytes.length!==manifest.size || createHash('sha256').update(bytes).digest('hex')!==manifest.sha256) throw new Error('Pobrany instalator zmienił się po weryfikacji.');
}
