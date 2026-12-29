import { mkdir, readFile, open, rename, rm, realpath } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { EconomySet, Snapshot, ProjectState } from './model';
import { materialize } from './sets';
import { isRuntimeFile } from './runtime-path';
import { prepareRuntime, readRuntimeRegistration } from './runtime-types';
import { assertNoLink, assertSeparate, excluded, isWithin, relativePath } from './paths';
const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
export interface ServerController { assertStopped(): Promise<void>; stop(): Promise<void>; start(): Promise<void> }
interface FileChange { path: string; before: string; after: string }
export interface DeploymentJournal {
  version: 1; cycle: string; release: string; snapshot: string; setId: string; target: string;
  status: 'prepared' | 'installing' | 'committed' | 'rollingback' | 'rolledback' | 'blocked';
  changes: FileChange[]; createdAt: string; error?: string;
  files: Record<string,string>; setRevision: string;
}
export interface DeploymentResult { cycle: string; release: string; setId: string; changedFiles: number; repeated: boolean }
async function durableJson(file: string,value: unknown) { await durableWrite(file,Buffer.from(JSON.stringify(value,null,2))); }
async function durableWrite(file: string,bytes: Buffer) {
  const temporary = path.join(path.dirname(file),'.atlas-write-' + randomUUID());
  const handle = await open(temporary,'wx');
  try { try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); } await rename(temporary,file); }
  finally { await rm(temporary,{ force: true }); }
}
async function readJson<T>(file: string): Promise<T | undefined> {
  try { await assertNoLink(file); return JSON.parse(await readFile(file,'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
}
export class BaselineConflict extends Error {}
export class DeploymentManager {
  constructor(readonly workspace: string,readonly target: string,private controller: ServerController,private progress?: (message: string) => void, private scheduledWrite?: { project: ProjectState; assertWindow(): Promise<void> }) {}
  private async assertWritable() {
    if (this.scheduledWrite) await this.scheduledWrite.assertWindow();
    else await this.controller.assertStopped();
  }
  private async initialize() {
    await assertSeparate(this.target,this.workspace);
    await assertNoLink(this.target);
    await mkdir(this.workspace,{ recursive: true }); await assertNoLink(this.workspace);
    await mkdir(path.join(this.workspace,'objects'),{ recursive: true }); await assertNoLink(path.join(this.workspace,'objects'));
    await mkdir(path.join(this.workspace,'cycles'),{ recursive: true }); await assertNoLink(path.join(this.workspace,'cycles'));
  }
  private async lock<T>(work: () => Promise<T>): Promise<T> {
    await this.initialize();
    const file = path.join(this.workspace,'lock.json');
    let handle;
    try { handle = await open(file,'wx'); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const owner = await readJson<{ pid: number }>(file);
      if (!owner || !Number.isInteger(owner.pid) || owner.pid <= 0) throw new Error('Nieprawidłowa blokada wdrożenia. Sprawdź dziennik przed jej usunięciem.');
      try { process.kill(owner.pid,0); throw new Error('Inny wykonawca zarządza tym celem.'); }
      catch (probe) { if ((probe as NodeJS.ErrnoException).code !== 'ESRCH') throw probe; }
      await rm(file); handle = await open(file,'wx');
    }
    try { await handle.writeFile(JSON.stringify({ pid: process.pid })); await handle.sync(); return await work(); }
    finally { await handle.close(); await rm(file,{ force: true }); }
  }
  private async file(name: string): Promise<string> {
    relativePath(name); if (excluded(name) || name.startsWith('.atlas-') || name.startsWith('.__ce_atlas_')) throw new Error('Niedozwolony plik wdrożenia.');
    const root = await realpath(this.target); const target = path.resolve(root,name);
    if (!isWithin(root,target)) throw new Error('Plik wychodzi poza cel wdrożenia.');
    let current = root;
    for (const part of name.split('/')) { current = path.join(current,part); await assertNoLink(current); }
    return target;
  }
  private async store(bytes: Buffer): Promise<string> {
    const digest = hash(bytes),file = path.join(this.workspace,'objects',digest);
    try { await assertNoLink(file); if (hash(await readFile(file))!==digest) throw new Error('Uszkodzony magazyn kopii wdrożenia.'); }
    catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; await durableWrite(file,bytes); }
    return digest;
  }
  private async object(digest: string): Promise<Buffer> {
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Nieprawidłowy hash dziennika.');
    const file = path.join(this.workspace,'objects',digest); await assertNoLink(file);
    const bytes = await readFile(file); if (hash(bytes) !== digest) throw new Error('Uszkodzona kopia przywracania.'); return bytes;
  }
  private journalPath() { return path.join(this.workspace,'journal.json'); }
  private cyclePath(cycle: string) { return path.join(this.workspace,'cycles',hash(cycle)+'.json'); }
  private validateJournal(journal: DeploymentJournal) {
    if (journal.version !== 1 || journal.target !== path.resolve(this.target) || !Array.isArray(journal.changes) || journal.changes.length>20000 || !journal.files || !['prepared','installing','committed','rollingback','rolledback','blocked'].includes(journal.status) || typeof journal.cycle !== 'string') throw new Error('Nieprawidłowy dziennik lub inny cel wdrożenia.');
    const paths = new Set<string>();
    for (const change of journal.changes) {
      relativePath(change.path);
      if (paths.has(change.path.toLowerCase()) || !/^[a-f0-9]{64}$/.test(change.before) || !/^[a-f0-9]{64}$/.test(change.after)) throw new Error('Nieprawidłowy plan plików w dzienniku.');
      paths.add(change.path.toLowerCase());
    }
  }
  private async rollback(journal: DeploymentJournal): Promise<void> {
    this.validateJournal(journal); await this.assertWritable();
    journal.status = 'rollingback'; await durableJson(this.journalPath(),journal);
    try {
      for (const change of [...journal.changes].reverse()) {
        await this.assertWritable(); const file = await this.file(change.path); const actual = hash(await readFile(file));
        if (actual === change.before) continue;
        if (actual !== change.after) throw new Error(`Obca zmiana podczas odzyskiwania: ${change.path}. Start zablokowany.`);
        await durableWrite(file,await this.object(change.before));
        if (hash(await readFile(file))!==change.before) throw new Error('Weryfikacja przywrócenia nie powiodła się.');
      }
      journal.status = 'rolledback'; await durableJson(this.journalPath(),journal); await durableJson(this.cyclePath(journal.cycle),journal);
    } catch (error) { journal.status = 'blocked'; journal.error = String(error); await durableJson(this.journalPath(),journal); throw error; }
  }
  private async recoverUnlocked(): Promise<void> {
    const journal = await readJson<DeploymentJournal>(this.journalPath()); if (!journal) return;
    this.validateJournal(journal);
    if (journal.status === 'committed') {
      const files: Record<string,string> = {};
      for (const [file,digest] of Object.entries(journal.files)) {
        let current = file;
        try {
          await this.file(file);
        } catch (error) {
          if (!this.scheduledWrite || !isRuntimeFile(file) || (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          const { registered } = await readRuntimeRegistration(this.target);
          if (!registered || registered === file) throw error;
          current = registered;
        }
        if (!/^[a-f0-9]{64}$/.test(digest) || hash(await readFile(await this.file(current)))!==digest) throw new BaselineConflict(`Obca zmiana po zatwierdzonym wdro?eniu: ${current}.`);
        files[current] = digest;
      }
      await durableJson(path.join(this.workspace,'baseline.json'),{ files,release: journal.release,setId: journal.setId,snapshot: journal.snapshot });
      await durableJson(this.cyclePath(journal.cycle),journal); return;
    }
    if (journal.status === 'rolledback') return;
    await this.rollback(journal);
  }
  async recover(): Promise<void> { await this.lock(() => this.recoverUnlocked()); }
  async acceptImportedBaseline(snapshot: Snapshot): Promise<void> {
    await this.lock(async () => {
      await this.assertWritable();
      const current=await readJson<DeploymentJournal>(this.journalPath());
      if (current && !['committed','rolledback'].includes(current.status)) throw new Error('Najpierw odzyskaj przerwaną operację. Nie można przyjąć nowej bazy przy niekompletnym zapisie.');
      const files:Record<string,string>={};
      for (const source of snapshot.report.sources.filter(s=>s.scope!=='package'&&s.status==='active'&&s.kind!=='resource')) {
        if (hash(await readFile(await this.file(source.path)))!==source.hash) throw new Error(`Źródłowa wersja ${source.path} nie odpowiada docelowemu plikowi. Zaimportuj cel ponownie.`);
        files[source.path]=source.hash;
      }
      if (current) { this.validateJournal(current); await durableJson(this.cyclePath(current.cycle),current); }
      const journal:DeploymentJournal={ version:1,cycle:'adopt:'+randomUUID(),release:hash(JSON.stringify(Object.entries(files).sort())),snapshot:snapshot.report.snapshot,setId:'__sources__',setRevision:'',target:path.resolve(this.target),status:'committed',changes:[],files,createdAt:new Date().toISOString() };
      await durableJson(this.journalPath(),journal);
      await this.recoverUnlocked();
    });
  }
  async deploy(snapshot: Snapshot,set: EconomySet,cycle: string): Promise<DeploymentResult> {
    return this.lock(() => this.install(snapshot,set,cycle));
  }
  async cycle<T>(work: (install: (snapshot: Snapshot,set: EconomySet,cycle: string) => Promise<DeploymentResult>) => Promise<T>): Promise<T> {
    return this.lock(() => work((snapshot,set,cycle) => this.install(snapshot,set,cycle)));
  }
  private async install(snapshot: Snapshot,set: EconomySet,cycle: string): Promise<DeploymentResult> {
    if (!cycle || cycle.length>300) throw new Error('Wymagany stały identyfikator cyklu.');
      await this.assertWritable(); await this.recoverUnlocked();
      const prior = await readJson<DeploymentJournal>(this.cyclePath(cycle));
      const setRevision = hash(JSON.stringify({ ...set,name: '' }));
      if (prior) {
        this.validateJournal(prior);
        if (prior.status === 'committed' && prior.snapshot === snapshot.report.snapshot && prior.setId === set.id && prior.setRevision === setRevision) {
          for (const change of prior.changes) if (hash(await readFile(await this.file(change.path)))!==change.after) throw new Error('Zawartość celu zmieniła się po zatwierdzonym cyklu.');
          return { cycle,release: prior.release,setId: set.id,changedFiles: prior.changes.length,repeated: true };
        }
        throw new Error('Identyfikator cyklu jest już użyty lub jego poprzednia operacja została wycofana.');
      }
      if (snapshot.report.problems.some(p => p.severity === 'error')) throw new Error('Wdrożenie wymaga usunięcia błędów konfiguracji z diagnostyki.');
      const runtime = this.scheduledWrite;
      const output = runtime ? new Map<string,Buffer>() : materialize(snapshot,set);
      const baseline = await readJson<{ files: Record<string,string> }>(path.join(this.workspace,'baseline.json'));
      const managed = snapshot.report.sources.filter(source => source.scope!=='package' && source.status==='active' && source.kind!=='resource');
      let inputs: Snapshot['report']['sources'] = [];
      if (runtime) {
        const plan = await prepareRuntime(this.target,snapshot,this.scheduledWrite!.project,set,()=>this.assertWritable());
        inputs=plan.inputs;
        output.set(plan.runtimeFile,plan.output);
        managed.length = 0;
        managed.push({path:plan.runtimeFile,hash:plan.hash,size:plan.output.length,status:'active',kind:'types'});
      }
      const changes: FileChange[] = [];
      const after: Record<string,string> = {};
      for (const source of managed) {
        const bytes = output.get(source.path); if (!bytes) throw new Error('Wydanie nie zawiera zarządzanego źródła.');
        const file = await this.file(source.path),current = await readFile(file),beforeHash = hash(current),afterHash = hash(bytes);
        const expected = baseline?.files[source.path] ?? source.hash;
        if (beforeHash !== expected) throw new BaselineConflict(`Obca modyfikacja ${source.path}. Zaimportuj aktualną misję zamiast nadpisywać.`);
        after[source.path] = afterHash;
        if (beforeHash!==afterHash) changes.push({ path: source.path,before: await this.store(current),after: await this.store(bytes) });
      }
      for (const input of inputs) {
        if (hash(await readFile(await this.file(input.path)))!==input.hash) throw new Error('Zmieniono źródło podczas losowania: '+input.path);
      }
      const release = hash(JSON.stringify(Object.entries(after).sort()));
      const journal: DeploymentJournal = { version: 1,cycle,release,snapshot: snapshot.report.snapshot,setId: set.id,setRevision,target: path.resolve(this.target),status: 'prepared',changes,files: after,createdAt: new Date().toISOString() };
      await durableJson(this.journalPath(),journal);
      try {
        journal.status = 'installing'; await durableJson(this.journalPath(),journal);
        for (const change of changes) {
          await this.assertWritable(); const file = await this.file(change.path);
          if (hash(await readFile(file))!==change.before) throw new Error(`Plik ${change.path} zmienił się po walidacji.`);
          await durableWrite(file,await this.object(change.after));
          if (hash(await readFile(file))!==change.after) throw new Error('Weryfikacja instalacji nie powiodła się.');
          this.progress?.(change.path);
        }
        await this.assertWritable();
        journal.status = 'committed'; await durableJson(this.journalPath(),journal);
        await durableJson(path.join(this.workspace,'baseline.json'),{ files: after,release,setId: set.id,snapshot: snapshot.report.snapshot });
        await durableJson(this.cyclePath(cycle),journal);
        return { cycle,release,setId: set.id,changedFiles: changes.length,repeated: false };
      } catch (error) {
        if (journal.status !== 'committed') { journal.error = String(error); await this.rollback(journal); }
        throw error;
      }
  }
  async status(): Promise<{ journal?: DeploymentJournal; deployed?: { release: string; setId: string; snapshot: string } }> {
    await this.initialize();
    return { journal: await readJson(this.journalPath()),deployed: await readJson(path.join(this.workspace,'baseline.json')) };
  }
}
