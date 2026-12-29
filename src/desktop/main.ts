import { installTray } from './tray';
import { recentEvents,recordEvent } from '../core/activity';
import { app, BrowserWindow, dialog, ipcMain, protocol, net, shell } from 'electron';
import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { configure,startSender } from '../core/discord';
import { recoverReports } from '../core/activity';
import { spawn,execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { mkdir,readFile,writeFile,rename,rm,stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { runAgent,readAgentConfig,queueAgentCommand,validateAgentConfig,type AgentConfig,type AgentStatus } from '../core/agent';
import { assertSeparate,assertProjectLocation } from '../core/paths';
import { applyRotationNow } from '../core/rotation-agent';
import { embeddedMission,projectSaveDirectory,resolveProjectDirectory } from '../core/project-location';
import { checkUpdate,downloadUpdate,verifyUpdate,type UpdateManifest } from '../core/updates';
import type { EconomySet, ProjectState } from '../core/model';

protocol.registerSchemesAsPrivileged([{ scheme: 'atlas', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
// Reuse existing profiles on upgrade; fresh installations use the new package name.
if (['CE Tailor','dayz-ce-tailor'].includes(path.basename(app.getPath('userData')))) {
  const profiles=['dayz-ce-tailor','DayZ CE Atlas','dayz-ce-atlas'].map(name=>path.join(app.getPath('appData'),name));
  app.setPath('userData',profiles.find(directory=>existsSync(directory)) ?? profiles[0]);
}
let window: BrowserWindow;
let current: Engine | undefined;
let importing: Engine | undefined;
let busy = false;
let missionInput: string | undefined;
let openedProject: string | undefined;
const bindingKey = (project: string) => path.resolve(project).toLowerCase();
async function rememberProject(project:string|undefined) {
  if (!project) return;
  const file=path.join(app.getPath('userData'),'last-project.json');
  await mkdir(path.dirname(file),{recursive:true});
  await writeFile(file,JSON.stringify({project}));
}
async function sourceBindings(): Promise<Record<string,string>> {
  try {
    const data = JSON.parse(await readFile(path.join(app.getPath('userData'),'mission-sources.json'),'utf8'));
    if (!data || typeof data!=='object' || Array.isArray(data) || !Object.values(data).every(v=>typeof v==='string')) throw new Error('Nieprawidłowa lokalna lista powiązań projektów z misjami.');
    return data;
  } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; return {}; }
}
async function rememberSource() {
  if (!openedProject || !missionInput) return;
  const bindings = await sourceBindings(); bindings[bindingKey(openedProject)] = missionInput;
  const file=path.join(app.getPath('userData'),'mission-sources.json'),temporary=file+'.tmp-'+randomUUID();
  await mkdir(path.dirname(file),{ recursive: true });
  try { await writeFile(temporary,JSON.stringify(bindings,null,2),{ flag: 'wx' }); await rename(temporary,file); }
  finally { await rm(temporary,{ force: true }); }
}
async function sourceForProject(project:string):Promise<string|undefined>{
  const embedded = await embeddedMission(project);
  if (embedded) return embedded;
  const bound=(await sourceBindings())[bindingKey(project)];
  if(bound)return bound;
  try{
    const config=JSON.parse(await readFile(path.join(app.getPath('userData'),'deployment','agent.json'),'utf8'));
    if(typeof config.project==='string'&&bindingKey(config.project)===bindingKey(project)&&typeof config.target==='string'&&path.isAbsolute(config.target))return config.target;
  }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
}
class Engine {
  private worker = new Worker(path.join(__dirname,'worker.cjs'));
  private sequence = 0;
  private stopped = false;
  private pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void;cancel:Int32Array }>();
  constructor() {
    this.worker.on('message', message => {
      if (message.progress) { if (window && !window.isDestroyed()) window.webContents.send('atlas:progress',message.progress); return; }
      const request = this.pending.get(message.id); if (!request) return;
      this.pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error)); else request.resolve(message.result);
    });
    this.worker.on('error', error => this.fail(error));
    this.worker.on('exit', code => this.fail(new Error(code === 0 ? 'Operacja anulowana.' : `Proces analizy zakończył się (${code}).`)));
  }
  private fail(error: Error) { this.stopped = true; for (const request of this.pending.values()) request.reject(error); this.pending.clear(); }
  request(op: string, ...args: unknown[]): Promise<any> {
    if (this.stopped) return Promise.reject(new Error('Proces analizy został zakończony. Otwórz ponownie misję lub projekt.'));
    const id = ++this.sequence;
    const cancel=new Int32Array(new SharedArrayBuffer(4));
    return new Promise((resolve,reject) => { this.pending.set(id,{ resolve,reject,cancel }); this.worker.postMessage({ id,op,args,cancel:cancel.buffer }); });
  }
  cancel(){for(const request of this.pending.values())Atomics.store(request.cancel,0,1);}
  stop() { this.fail(new Error('Operacja anulowana.')); void this.worker.terminate(); }
}
async function chooseInput(op: 'import' | 'open', zip = false) {
  const result = await dialog.showOpenDialog(window,{ title: op === 'open' ? 'Otwórz projekt CE Tailor lub folder misji' : 'Wybierz misję DayZ', properties: zip ? ['openFile'] : ['openDirectory'], ...(zip ? { filters: [{ name: 'Archiwum misji', extensions: ['zip'] }] } : {}) });
  if (result.canceled) return null;
  const candidate = new Engine(); importing = candidate;
  try {
    const view = await candidate.request(op,result.filePaths[0],zip);
    const nextProject = op==='open' && !zip ? await resolveProjectDirectory(result.filePaths[0]) : undefined;
    const nextInput = op==='import' ? result.filePaths[0] : nextProject ? await sourceForProject(nextProject) : undefined;
    await rememberProject(nextProject);
    openedProject = nextProject; missionInput = nextInput;
    current?.stop(); current = candidate; return view;
  } catch (error) { candidate.stop(); throw error; }
  finally { importing = undefined; }
}
function register(name: string, handler: (...args: any[]) => Promise<any>, exclusive = false) {
  ipcMain.handle('atlas:' + name,async (event,...args) => {
    const url = event.senderFrame?.url ?? '';
    const trusted = app.isPackaged || !process.env.CE_ATLAS_DEV ? url.startsWith('atlas://app/') : url.startsWith('http://127.0.0.1:5173/');
    if (event.sender !== window.webContents || !trusted) throw new Error('Nieznany nadawca.');
    if (exclusive && busy) throw new Error('Inna operacja jest w toku.');
    if (exclusive) busy = true;
    try { return await handler(...args); } finally { if (exclusive) busy = false; }
  });
}
async function createWindow() {
  window = new BrowserWindow({ width: 1460, height: 960, minWidth: 840, minHeight: 620, backgroundColor: '#f1f4f2', title: 'CE Tailor', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname,'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_contents,_permission,callback) => callback(false));
  register('import',(zip: boolean) => chooseInput('import',zip === true),true);
  register('open',(archive?: boolean) => chooseInput('open',archive === true),true);
  register('project-location',async () => ({project:openedProject,mission:missionInput}));
  register('restore-project',async () => {
    let project: string;
    try { project=JSON.parse(await readFile(path.join(app.getPath('userData'),'last-project.json'),'utf8')).project; }
    catch(error) {
      if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error;
      try { project=JSON.parse(await readFile(path.join(app.getPath('userData'),'deployment','agent.json'),'utf8')).project; }
      catch(fallbackError){if((fallbackError as NodeJS.ErrnoException).code==='ENOENT')return null;throw fallbackError;}
    }
    if (typeof project!=='string' || !path.isAbsolute(project)) return null;
    project=await resolveProjectDirectory(project);
    const candidate=new Engine();importing=candidate;
    try {
      const view=await candidate.request('open',project,false);
      const input=await sourceForProject(project);
      await rememberProject(project);openedProject=project;missionInput=input;current?.stop();current=candidate;return view;
    } catch(error) { candidate.stop();if ((error as Error).message?.includes('ENOENT')) return null;throw error; }
    finally {importing=undefined;}
  },true);
  register('types-index',async()=>current?.request('types-index'));
  register('types-save',async(state:ProjectState,changes:unknown[])=>{
    if(!current)throw Error('Otwórz misję');
    return current.request('types-save',state,changes);
  },true);
  register('refresh',async (state: ProjectState) => {
    if (!current) throw new Error('Najpierw otwórz misję lub projekt.');
    let input = missionInput;
    if (input) try { await stat(input); } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; input = undefined; }
    if (!input) {
      const result = await dialog.showOpenDialog(window,{ title: 'Wskaż źródłowy folder misji do odświeżania projektu',properties: ['openDirectory'] });
      if (result.canceled) return null;
      input = result.filePaths[0];
    }
    const result = await current.request('refresh',input,state);
    missionInput = input; await rememberSource(); return result;
  },true);
  register('attach',async (state: ProjectState,zip?: boolean) => {
    if (!current) throw new Error('Brak projektu.');
    const result = await dialog.showOpenDialog(window,{ title: 'Dołącz pakiet terenu lub katalog klas z atlas-package.json',properties: zip ? ['openFile'] : ['openDirectory'],...(zip ? { filters: [{ name: 'Pakiet ZIP',extensions: ['zip'] }] } : {}) });
    return result.canceled ? null : current.request('attach',result.filePaths[0],state);
  },true);
  register('detach',async (state: ProjectState,id: string) => current?.request('detach',id,state),true);
  register('archive',async (state: ProjectState) => {
    if (!current) throw new Error('Brak projektu.');
    const result = await dialog.showSaveDialog(window,{ title: 'Eksport przenośnego projektu',defaultPath: 'projekt-ce-tailor.zip',filters: [{ name: 'Projekt ZIP',extensions: ['zip'] }] });
    return result.canceled || !result.filePath ? null : current.request('archive',result.filePath,state);
  },true);
  register('save',async (state: ProjectState,saveAs = false,familyIds:string[] = []) => {
    if (!current) throw new Error('Brak projektu.');
    let target=openedProject;
    if (!target || saveAs) {
      const result = await dialog.showOpenDialog(window,{ title: 'Wybierz katalog projektu lub misję — zapis w .dayz-ce-tailor', defaultPath: missionInput, properties: ['openDirectory','createDirectory'] });
      if (result.canceled) return null;
      target=await projectSaveDirectory(result.filePaths[0]);
    }
    const saved = await current.request('save',target,state,familyIds);
    openedProject = target; missionInput = await embeddedMission(target) ?? missionInput; await rememberSource();await rememberProject(openedProject); return saved;
  },true);
  register('export',async (set?: EconomySet) => {
    if (!current) throw new Error('Brak misji.');
    const result = await dialog.showSaveDialog(window,{ title: 'Nowy katalog wydania misji', defaultPath: 'misja-ce-tailor-' + new Date().toISOString().replace(/[:.]/g,'-'), buttonLabel: 'Eksportuj do nowego katalogu', properties: ['createDirectory'] });
    if (result.canceled || !result.filePath) return null;
    await current.request('export',result.filePath,set); return result.filePath;
  },true);
  register('source',async (file: string) => {
    if (typeof file !== 'string') throw new Error('Nieprawidłowe źródło.');
    return current?.request('source',file);
  });
  register('sample',async (x: number,z: number) => current?.request('sample',x,z));
  register('analyze-type',async (typeId: string,set?: EconomySet) => current?.request('analyze-type',typeId,set));
  register('group-points',async (id: string) => current?.request('group-points',id));
  const configFile = path.join(app.getPath('userData'),'deployment','agent.json');
  register('discord',async (action:string,url:string,target:string,setId:string)=>{
    const project=openedProject;
    if(!project)return;
    const {config}=await settings();
    const workspace=config&&bindingKey(config.project)===bindingKey(project)?config.workspace:path.join(path.dirname(configFile),'workspace-'+path.basename(setId));
    if(action==='status')await recoverReports(project,workspace);
    return configure(project,target||missionInput||project,workspace,action,url);
  });
  async function settings() {
    let config: AgentConfig | undefined,status: AgentStatus | undefined;
    try { config = await readAgentConfig(configFile); } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT' && !(error instanceof Error && error.message==='Brak konfiguracji automatu.')) throw error; }
    if (config) try {
      status = JSON.parse(await readFile(path.join(config.workspace,'status.json'),'utf8'));
    } catch (error) {
      // The lock still has to be checked when Windows is replacing the heartbeat.
      if (!['ENOENT','EPERM','EBUSY','EACCES'].includes((error as NodeJS.ErrnoException).code??'') && !(error instanceof SyntaxError)) throw error;
    }
    let active = false;
    if (config) try {
      const owner = JSON.parse(await readFile(path.join(config.workspace,'agent.lock'),'utf8'));
      if (Number.isInteger(owner.pid) && owner.pid>0) {
        process.kill(owner.pid,0);
        active = true;
        if (status?.pid!==owner.pid) status=undefined;
      }
    } catch {}
    return { config,status,active,configFile };
  }
  register('deployment-settings',settings);
  register('rotation-events',async (setId:string) => {
    if (!openedProject || typeof setId!=='string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(setId)) return [];
    const {config}=await settings();
    const workspace=config && bindingKey(config.project)===bindingKey(openedProject)
      ? config.workspace : path.join(path.dirname(configFile),'workspace-'+setId);
    return recentEvents(workspace);
  });
  if (process.platform==='win32') {
    try {
      installTray(window,settings,async ()=>{
        const {config,active}=await settings();
        if (!active || !config?.rotationOnly) throw Error('Brak aktywnej rotacji.');
        return queueAgentCommand(config,'stop');
      });
    } catch (error) { console.error('Zasobnik Windows:',error); }
  }
  register('apply-rotation-now',async (setId: string,target: string) => {
    if (!openedProject) throw new Error('Najpierw zapisz projekt.');
    if (typeof setId!=='string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(setId) || typeof target!=='string' || !path.isAbsolute(target)) throw new Error('Wybierz konfigurację i folder misji docelowej.');
    const { config,active } = await settings();
    if (active) throw new Error('Zatrzymaj automat przed ręcznym zastosowaniem konfiguracji.');
    const workspace = config && bindingKey(config.project)===bindingKey(openedProject) ? config.workspace : path.join(path.dirname(configFile),'workspace-'+setId);
    return applyRotationNow({project:openedProject,target,workspace},setId,async conflict => {
      const result = await dialog.showMessageBox(window,{
        type: 'question',message: 'Przyjąć aktualną misję jako bazę i zastosować reguły?',
        detail: conflict+'\n'+target+'\nWymagana zgodność plików CE z zapisanym projektem. Po edycji XML wybierz Projekt → Wczytaj zmiany z misji i zapisz projekt.',
        buttons: ['Anuluj','Przyjmij bazę i zastosuj'],defaultId: 0,cancelId: 0,
      });
      return result.response===1;
    });
  },true);
  register('configure-deployment',async (config: AgentConfig) => {
    if ((await settings()).active) throw new Error('Najpierw zatrzymaj automat przed zmianą jego konfiguracji.');
    validateAgentConfig(config); await assertSeparate(config.target,config.workspace); await assertProjectLocation(config.target,config.project);
    await mkdir(path.dirname(configFile),{ recursive: true });
    await writeFile(configFile+'.tmp',JSON.stringify(config,null,2)); await rename(configFile+'.tmp',configFile);
    if (config.rotationOnly && config.restartPlan) await recordEvent(config,{kind:'plan',message:'Zapisano harmonogram: '+config.restartPlan.times.join(', ')+' · '+config.restartPlan.timezone+' · '+config.restartPlan.leadMinutes+' min przed restartem'});
  },true);
  register('pick-path',async (kind: string) => {
    const result = await dialog.showOpenDialog(window,{ title: kind==='executable' ? 'Wybierz program wykonywalny' : 'Wybierz katalog',properties: kind==='executable' ? ['openFile'] : ['openDirectory','createDirectory'],...(kind==='executable' ? { filters: [{ name: 'Program',extensions: ['exe'] }] } : {}) }); return result.canceled ? null : result.filePaths[0];
  });
  register('start-agent',async () => {
    if ((await settings()).active) return;
    await readAgentConfig(configFile);
    const args = [...(app.isPackaged ? [] : [app.getAppPath()]),'--agent',configFile];
    const environment = { ...process.env }; delete environment.ELECTRON_RUN_AS_NODE;
    const child = spawn(process.execPath,args,{ detached: true,windowsHide: true,stdio: 'ignore',env: environment });
    await new Promise<void>((resolve,reject) => { child.once('spawn',resolve); child.once('error',reject); }); child.unref();
    for (let attempt=0;attempt<100;attempt++) {
      if ((await settings()).active) return;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw new Error('Automat nie potwierdził uruchomienia. Sprawdź katalog kopii i spróbuj ponownie.');
  },true);
  register('agent-command',async (operation: string,setId?: string) => {
    if (!['restart','recover','stop','adopt'].includes(operation)) throw new Error('Nieznane polecenie automatu.');
    const { config,active } = await settings(); if (!config || !active) throw new Error('Najpierw uruchom automat.');
    return queueAgentCommand(config,operation as 'restart' | 'recover' | 'stop' | 'adopt',setId);
  });
  register('agent-autostart',async (enabled: boolean) => {
    if (process.platform!=='win32' || !app.isPackaged) throw new Error('Autostart jest dostępny w zainstalowanej aplikacji Windows.');
    const startup = path.join(app.getPath('appData'),'Microsoft','Windows','Start Menu','Programs','Startup','DayZ CE Atlas Agent.lnk');
    if (!enabled) { await rm(startup,{ force: true }); return; }
    await readAgentConfig(configFile);
    const quote = (value: string) => "'"+value.replaceAll("'","''")+"'";
    const script = `$shell=New-Object -ComObject WScript.Shell; $shortcut=$shell.CreateShortcut(${quote(startup)}); $shortcut.TargetPath=${quote(process.execPath)}; $shortcut.Arguments=${quote('--agent "'+configFile+'"')}; $shortcut.WindowStyle=7; $shortcut.Save()`;
    await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{ windowsHide: true,timeout: 20000 });
  });
  let update: UpdateManifest | undefined,updateFile: string | undefined,downloadAbort: AbortController | undefined;
  register('check-update',async (url: string) => {
    if (typeof url!=='string' || url.length>4000) throw new Error('Nieprawidłowy adres manifestu.');
    const result=await checkUpdate(url,app.getVersion()); update=result.available ? result.manifest : undefined; updateFile=undefined; return result;
  },true);
  register('download-update',async () => {
    if (!update) throw new Error('Najpierw sprawdź dostępną aktualizację.');
    downloadAbort=new AbortController();
    try { updateFile=await downloadUpdate(update,path.join(app.getPath('userData'),'updates'),downloadAbort.signal,(done,total)=>window.webContents.send('atlas:progress',{ phase:'Pobieranie aktualizacji',done,total })); return updateFile; }
    finally { downloadAbort=undefined; }
  },true);
  register('cancel-update',async () => { downloadAbort?.abort(); });
  register('install-update',async () => {
    if (!app.isPackaged || process.platform!=='win32' || !update || !updateFile) throw new Error('Wymagana pobrana aktualizacja i zainstalowana aplikacja Windows.');
    if ((await settings()).active) throw new Error('Zatrzymaj automat i serwer przed aktualizacją aplikacji.');
    await verifyUpdate(updateFile,update);
    const child=spawn(updateFile,[],{ detached:true,windowsHide:true,stdio:'ignore' });
    await new Promise<void>((resolve,reject)=>{ child.once('spawn',resolve); child.once('error',reject); }); child.unref(); app.quit();
  });
  register('preview',async (layer: string,bit: number) => {
    if (!['usage','value'].includes(layer)) throw new Error('Nieprawidłowa warstwa.');
    return current?.request('preview',layer,bit);
  });
  register('cancel',async () => { importing?.stop();current?.cancel(); });
  if (!app.isPackaged && process.env.CE_ATLAS_DEV === 'http://127.0.0.1:5173') await window.loadURL(process.env.CE_ATLAS_DEV);
  else await window.loadURL('atlas://app/index.html');
}
app.whenReady().then(async () => {
  startSender();
  const verifyIndex=process.argv.indexOf('--verify-mission');
  if(verifyIndex>=0){
    let verifier:Engine|undefined;
    try{
      const input=process.argv[verifyIndex+1],output=process.argv[verifyIndex+2];
      if(!input||!output||!path.isAbsolute(input)||!path.isAbsolute(output))throw new Error('Wymagane bezwzględne ścieżki misji i nowego katalogu weryfikacji.');
      await assertSeparate(input,output);await mkdir(output);
      const profile=path.join(output,'runtime-profile');await mkdir(profile);app.setPath('userData',profile);
      const started=performance.now();verifier=new Engine();
      const initial=await verifier.request('import',input);
      const exported=await verifier.request('export',path.join(output,'mission'));
      await verifier.request('save',path.join(output,'project'),initial.state);
      const reopened=await verifier.request('open',path.join(output,'project'),false);
      const roundtrip=await verifier.request('import',path.join(output,'mission'));
      const unchanged=await verifier.request('import',input);
      const expected=initial.report.snapshot;
      if([reopened,roundtrip,unchanged].some(view=>view.report.snapshot!==expected))throw new Error('Niezgodny hash projektu, eksportu lub źródła po weryfikacji.');
      await writeFile(path.join(output,'verification.json'),JSON.stringify({applicationVersion:app.getVersion(),packaged:app.isPackaged,runtime:process.version,electron:process.versions.electron,snapshot:expected,files:initial.report.sources.length,types:initial.report.types.length,groups:initial.report.groups.length,release:exported.releaseId,byteIdenticalExport:true,portableProjectReopened:true,unchangedInput:true,milliseconds:Math.round(performance.now()-started)},null,2));
      verifier.stop();app.exit(0);
    }catch(error){console.error(error);verifier?.stop();app.exit(1);}
    return;
  }
  const agentIndex = process.argv.indexOf('--agent');
  if (agentIndex>=0) {
    try { if (!process.argv[agentIndex+1]) throw new Error('Wymagany plik konfiguracji automatu.'); await runAgent(process.argv[agentIndex+1],process.argv.includes('--once')); app.quit(); }
    catch (error) { console.error(error); app.exit(1); }
    return;
  }
  if (process.platform==='win32' && app.isPackaged && !app.requestSingleInstanceLock()) { app.quit(); return; }
  const root = path.resolve(__dirname,'../ui');
  protocol.handle('atlas',request => {
    const url = new URL(request.url);
    const file = path.resolve(root,'.' + decodeURIComponent(url.pathname));
    if (url.host !== 'app' || !file.startsWith(root + path.sep)) return new Response('Forbidden',{ status: 403 });
    return net.fetch(pathToFileURL(file).href);
  });
  register('check-updates', checkUpdates);
  register('open-releases', async () => {
    await shell.openExternal('https://github.com/johny0723/dayz-ce-tailor/releases/latest');
  });
  await createWindow();
});

let availableVersion: string | undefined;
let updating = false;

async function checkUpdates(step: 'check' | 'download') {
  if (updating) throw new Error('Aktualizacja jest w toku.');
  if (!app.isPackaged || process.platform !== 'win32') return 'manual';

  updating = true;
  try {
    const { autoUpdater } = require('electron-updater') as typeof import('electron-updater');
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    if (!autoUpdater.listenerCount('error')) {
      autoUpdater.on('error', error => console.warn('Update failed', error));
    }
    if (step === 'check') {
      availableVersion = undefined;
      const result = await autoUpdater.checkForUpdates();
      if (!result) throw new Error('Brak odpowiedzi');
      if (!result.isUpdateAvailable) return 'current';
      availableVersion = result.updateInfo.version;
      return result.updateInfo.version;
    }
    if (step === 'download' && availableVersion) {
      await autoUpdater.downloadUpdate();
      availableVersion = undefined;
      autoUpdater.quitAndInstall(true, true);
      return 'installing';
    }
    throw new Error('Sprawdź wersję ponownie.');
  } finally {
    updating = false;
  }
}
app.on('window-all-closed',() => app.quit());
app.on('before-quit',() => { current?.stop(); importing?.stop(); });
