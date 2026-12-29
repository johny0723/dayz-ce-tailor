import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import { realpath,readdir,readlink } from 'node:fs/promises';
import path from 'node:path';
import type { ServerController } from './deployment';
const execute = promisify(execFile);
export interface ProcessCommand { executable: string; args: string[] }
export interface ProcessConfig { executable: string; args: string[]; cwd: string; shutdown?: ProcessCommand; stopTimeoutMs: number; startup?: { timeoutMs: number; minUptimeMs: number; probe?: ProcessCommand } }
export function validateProcessConfig(config: ProcessConfig): void {
  if (!config || !path.isAbsolute(config.executable) || !path.isAbsolute(config.cwd) || !Array.isArray(config.args) || !config.args.every(a => typeof a === 'string') || !Number.isSafeInteger(config.stopTimeoutMs) || config.stopTimeoutMs < 1000 || config.stopTimeoutMs > 600000 || (config.shutdown && (!path.isAbsolute(config.shutdown.executable) || !Array.isArray(config.shutdown.args) || !config.shutdown.args.every(a => typeof a === 'string')))) throw new Error('Nieprawidłowa konfiguracja lokalnego kontrolera procesu.');
  const startup = config.startup;
  if (startup && (!Number.isSafeInteger(startup.timeoutMs) || startup.timeoutMs<1000 || startup.timeoutMs>600000 || !Number.isSafeInteger(startup.minUptimeMs) || startup.minUptimeMs<100 || startup.minUptimeMs>startup.timeoutMs || (startup.probe && (!path.isAbsolute(startup.probe.executable) || !Array.isArray(startup.probe.args) || !startup.probe.args.every(a=>typeof a==='string'))))) throw new Error('Nieprawidłowe warunki potwierdzenia startu.');
}
/** Positive OS process inventory. Probe errors block deployment; no RCON timeout is treated as stopped. */
export async function runningExecutable(executable: string): Promise<number[]> {
  const resolved = await realpath(executable);
  if (process.platform === 'win32') {
    const literal = resolved.replaceAll("'","''");
    const image = path.basename(resolved).replaceAll("'","''");
    const script = `$ErrorActionPreference='Stop'; $matches=@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq '${image}' }); foreach($item in $matches){if(-not $item.ExecutablePath){throw 'Cannot identify a matching process'}}; @($matches | Where-Object { $_.ExecutablePath -eq '${literal}' } | ForEach-Object { [int]$_.ProcessId }) | ConvertTo-Json -Compress`;
    const { stdout } = await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{ windowsHide: true,timeout: 20000,maxBuffer: 1024*1024 });
    if (!stdout.trim()) return [];
    const value = JSON.parse(stdout); const values = Array.isArray(value) ? value : [value];
    if (!values.every(pid => Number.isInteger(pid) && pid>0)) throw new Error('Nieprawidłowa odpowiedź kontroli procesów.'); return values;
  }
  if (process.platform === 'linux') {
    const pids: number[] = [];
    for (const name of await readdir('/proc')) {
      if (!/^\d+$/.test(name)) continue;
      try { if (await readlink(`/proc/${name}/exe`)===resolved) pids.push(Number(name)); }
      catch (error) { if (!['ENOENT','ESRCH'].includes((error as NodeJS.ErrnoException).code ?? '')) throw new Error('Brak dostępu do pełnego spisu procesów.'); }
    }
    return pids;
  }
  throw new Error('Lokalny kontroler obsługuje Windows i Linux.');
}
export class LocalProcessController implements ServerController {
  private child?: ChildProcess;
  private exited = true;
  private confirmed = false;
  private starting?: Promise<void>;
  constructor(private config: ProcessConfig) { validateProcessConfig(config); }
  async assertStopped(): Promise<void> {
    if (!this.exited) throw new Error('Zarządzany serwer nadal działa.');
    const pids = await runningExecutable(this.config.executable);
    if (pids.length) throw new Error(`Wykryto działający proces serwera (${pids.join(', ')}). Brak potwierdzenia zatrzymania.`);
  }
  async stop(): Promise<void> {
    if (this.exited) { await this.assertStopped(); return; }
    if (!this.config.shutdown) throw new Error('Skonfiguruj polecenie łagodnego zamknięcia serwera. Kontroler nie wymusza zabicia procesu.');
    try { await execute(this.config.shutdown.executable,this.config.shutdown.args,{ cwd: this.config.cwd,windowsHide: true,timeout: this.config.stopTimeoutMs,maxBuffer: 1024*1024 }); }
    catch { throw new Error('Polecenie łagodnego zamknięcia nie powiodło się. Wdrożenie i kolejny start są zablokowane.'); }
    const started = Date.now();
    while (!this.exited) {
      if (Date.now()-started > this.config.stopTimeoutMs) throw new Error('Serwer nie zakończył procesu w wyznaczonym czasie. Wdrożenie i start zablokowane.');
      await new Promise(resolve => setTimeout(resolve,200));
    }
    await this.assertStopped();
  }
  start(): Promise<void> {
    if (this.starting) return this.starting;
    if (!this.exited && this.confirmed) return Promise.resolve();
    if (!this.exited) return Promise.reject(new Error('Proces działa bez potwierdzenia gotowości. Najpierw zatrzymaj go skonfigurowanym poleceniem.'));
    this.starting = this.startAndConfirm().finally(()=>{ this.starting=undefined; });
    return this.starting;
  }
  private async startAndConfirm(): Promise<void> {
    await this.assertStopped();
    const child = spawn(this.config.executable,this.config.args,{ cwd: this.config.cwd,windowsHide: true,shell: false,stdio: 'ignore' });
    this.child = child; this.exited = false; this.confirmed=false;
    child.once('exit',() => { this.exited = true; this.confirmed=false; });
    child.once('error',()=>{ this.exited=true;this.confirmed=false; });
    await new Promise<void>((resolve,reject) => { child.once('spawn',resolve); child.once('error',reject); });
    const startup=this.config.startup ?? { timeoutMs:30000,minUptimeMs:1000 },started=Date.now();
    while (Date.now()-started<startup.timeoutMs) {
      if (this.exited) throw new Error('Proces zakończył się przed potwierdzeniem startu.');
      let ready = Date.now()-started>=startup.minUptimeMs;
      if (ready && startup.probe) {
        try { await execute(startup.probe.executable,startup.probe.args,{ cwd:this.config.cwd,windowsHide:true,timeout:Math.max(1,Math.min(3000,startup.timeoutMs-(Date.now()-started))),maxBuffer:65536 }); }
        catch { ready=false; }
      }
      if (ready) {
        const pids=await runningExecutable(this.config.executable);
        if (this.exited || !child.pid || !pids.includes(child.pid)) throw new Error('System nie potwierdził uruchomionego procesu.');
        if (pids.length!==1) throw new Error('Wykryto dodatkowy proces tego samego serwera; gotowość jest niejednoznaczna.');
        if (Date.now()-started>startup.timeoutMs) break;
        this.confirmed=true;return;
      }
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw new Error('Nie potwierdzono gotowości serwera w wyznaczonym czasie. Proces pozostawiono do łagodnego zatrzymania; cykl nie jest potwierdzony.');
  }
  isOwnedRunning(): boolean { return !this.exited && !!this.child?.pid; }
}
