import AdmZip from 'adm-zip';
import { mkdtemp, mkdir, writeFile, readFile, rm, rename, lstat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import type { Snapshot, ProjectState } from './model';
import { readInput } from './importer';
import { saveProject, openProject } from './project';
import { assertSeparate, relativePath } from './paths';
import { operationProgress,type OperationOptions } from './operations';
export async function exportProjectArchive(target: string, snapshot: Snapshot, state: ProjectState, sourcePath?: string,options:OperationOptions={}): Promise<void> {
  options.signal?.throwIfAborted();
  await assertSeparate(sourcePath,target);
  try { await lstat(target); throw new Error('Archiwum docelowe już istnieje.'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const directory = await mkdtemp(path.join(os.tmpdir(),'ce-atlas-project-'));
  const temporary = path.join(path.dirname(target),'.atlas-archive-' + randomUUID());
  try {
    await saveProject(directory,snapshot,state,undefined,options);
    const zip = new AdmZip();
    zip.addFile('project.sqlite',await readFile(path.join(directory,'project.sqlite')));
    zip.addFile('.gitattributes',await readFile(path.join(directory,'.gitattributes')));
    const hashes=[...new Set(snapshot.report.sources.map(s => s.hash))].sort();let done=0;
    for (const hash of hashes){operationProgress(options,'Przygotowanie archiwum',done++,hashes.length);zip.addFile('objects/' + hash,await readFile(path.join(directory,'objects',hash)));}
    operationProgress(options,'Kompresja archiwum',done,hashes.length);
    const compressed=zip.toBuffer();options.signal?.throwIfAborted();
    await writeFile(temporary,compressed,{ flag: 'wx' });
    options.signal?.throwIfAborted();
    await rename(temporary,target);
  } finally { await rm(directory,{ recursive: true,force: true }); await rm(temporary,{ force: true }); }
}
export async function openProjectArchive(input: string,options:OperationOptions={}): Promise<Awaited<ReturnType<typeof openProject>>> {
  const { files } = await readInput(input,{ ...options,rootMarker: 'project.sqlite' });
  if (!files.has('project.sqlite') || [...files.keys()].some(file => file !== 'project.sqlite' && file !== '.gitattributes' && !/^objects\/[a-f0-9]{64}$/.test(file))) throw new Error('Archiwum musi zawierać projekt SQLite i jego magazyn objects.');
  const directory = await mkdtemp(path.join(os.tmpdir(),'ce-atlas-import-'));
  try {
    for (const [file,bytes] of files) {
      options.signal?.throwIfAborted();
      relativePath(file); const target = path.join(directory,file);
      await mkdir(path.dirname(target),{ recursive: true }); await writeFile(target,bytes,{ flag: 'wx' });
    }
    return await openProject(directory,options);
  } finally { await rm(directory,{ recursive: true,force: true }); }
}
