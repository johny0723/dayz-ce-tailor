import { contextBridge, ipcRenderer } from 'electron';
import type { AtlasBridge, EconomySet, ProjectState, Progress } from '../core/model';
const bridge: AtlasBridge = {
  checkUpdates: step => ipcRenderer.invoke('atlas:check-updates', step),
  openReleases: () => ipcRenderer.invoke('atlas:open-releases'),
  projectLocation: () => ipcRenderer.invoke('atlas:project-location'),
  restoreProject: () => ipcRenderer.invoke('atlas:restore-project'),
  typesIndex:()=>ipcRenderer.invoke('atlas:types-index'),
  saveTypes:(state,changes)=>ipcRenderer.invoke('atlas:types-save',state,changes),
  refreshMission: state => ipcRenderer.invoke('atlas:refresh',state),
  importMission: (zip = false) => ipcRenderer.invoke('atlas:import',zip),
  openProject: archive => ipcRenderer.invoke('atlas:open',archive),
  attachPackage: (state,zip) => ipcRenderer.invoke('atlas:attach',state,zip),
  detachPackage: (state,id) => ipcRenderer.invoke('atlas:detach',state,id),
  exportProject: state => ipcRenderer.invoke('atlas:archive',state),
  saveProject: (state: ProjectState,saveAs = false,familyIds:string[] = []) => ipcRenderer.invoke('atlas:save',state,saveAs,familyIds),
  exportMission: (set?: EconomySet) => ipcRenderer.invoke('atlas:export',set),
  inspectSource: (path: string) => ipcRenderer.invoke('atlas:source',path),
  sampleArea: (x: number,z: number) => ipcRenderer.invoke('atlas:sample',x,z),
  areaPreview: (layer,bit) => ipcRenderer.invoke('atlas:preview',layer,bit),
  analyzeType: (typeId,set) => ipcRenderer.invoke('atlas:analyze-type',typeId,set),
  groupPoints: groupId => ipcRenderer.invoke('atlas:group-points',groupId),
  rotationEvents: setId => ipcRenderer.invoke('atlas:rotation-events',setId),
  discord:(...args)=>ipcRenderer.invoke('atlas:discord',...args),
  deploymentSettings: () => ipcRenderer.invoke('atlas:deployment-settings'),
  configureDeployment: config => ipcRenderer.invoke('atlas:configure-deployment',config),
  applyRotationNow: (setId,target) => ipcRenderer.invoke('atlas:apply-rotation-now',setId,target),
  pickPath: kind => ipcRenderer.invoke('atlas:pick-path',kind),
  startAgent: () => ipcRenderer.invoke('atlas:start-agent'),
  agentCommand: (operation,setId) => ipcRenderer.invoke('atlas:agent-command',operation,setId),
  setAgentAutostart: enabled => ipcRenderer.invoke('atlas:agent-autostart',enabled),
  checkUpdate: url => ipcRenderer.invoke('atlas:check-update',url),
  downloadUpdate: () => ipcRenderer.invoke('atlas:download-update'),
  cancelUpdate: () => ipcRenderer.invoke('atlas:cancel-update'),
  installUpdate: () => ipcRenderer.invoke('atlas:install-update'),
  cancel: () => ipcRenderer.invoke('atlas:cancel'),
  onProgress: callback => {
    const listener = (_event: unknown,progress: Progress) => callback(progress);
    ipcRenderer.on('atlas:progress',listener); return () => { ipcRenderer.removeListener('atlas:progress',listener); };
  },
};
contextBridge.exposeInMainWorld('atlas',bridge);
