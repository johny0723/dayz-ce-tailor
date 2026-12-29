export interface Problem {
  severity: 'error' | 'warning' | 'info'; code: string; message: string;
  path?: string; line?: number;
}
export interface Source {
  path: string; hash: string; size: number;
  scope?: 'mission' | 'package'; packageId?: string; logicalPath?: string;
  status: 'active' | 'inactive' | 'resource' | 'unresolved';
  kind: string; encoding?: 'utf8' | 'utf16le' | 'utf16be' | 'unsupported';
}
export interface Origin { path: string; line: number }
export const numericFields = ['nominal', 'min', 'lifetime', 'restock', 'quantmin', 'quantmax', 'cost'] as const;
export type NumericField = typeof numericFields[number];
export interface TypeDefinition {
  id: string; name: string; origin: Origin; occurrence: number;
  values: Partial<Record<NumericField, number>>;
  category: string[]; usage: string[]; value: string[]; tag: string[];
  usageUser?: string[]; valueUser?: string[];
  flags: Record<string, string>; editable: boolean;
}
export interface GroupInstance {
  id: string; name: string; pos: [number, number, number]; origin: Origin;
  kind?: 'static' | 'dirt';
  prototype: 'known' | 'missing' | 'ambiguous'; points?: number; capacity?: number;
  rotation?: [number,number,number];
}
export interface AreaMetadata {
  columns: number; rows: number; worldWidth: number; worldHeight: number;
  usageBits: number; valueBits: number; usageNames: string[]; valueNames: string[];
  format: 'community-le-v1'; verifiedInEngine: false;
}
export interface LootSpawnerState { state:'active'|'inactive'|'missing'|'unknown'|'ambiguous';origins:Origin[] }
export interface MissionReport {
  snapshot: string; name: string; sources: Source[]; problems: Problem[];
  types: TypeDefinition[]; groups: GroupInstance[]; area?: AreaMetadata;
  counters: { events: number; eventPositions: number; clusters: number; prototypes: number };
  coverage: string[];
  packages?: PackageInfo[]; catalog?: ClassRecord[]; references?: Reference[];
  lootSpawner?:LootSpawnerState;
}
export interface PackageManifest {
  format: 1; id: string; kind: 'terrain' | 'catalog'; name: string; revision: string;
  gameVersion: string; terrain?: string; source: string; license: string;
  entries: { path: string; logicalPath: string }[]; catalog?: string;
}
export interface PackageInfo extends PackageManifest { hash: string }
export interface ClassRecord { name: string; parent?: string; equivalence?: string; packageId?: string }
export interface Reference {
  id: string; origin: Origin; owner: string; target: string;
  kind: 'class' | 'preset' | 'event' | 'eventgroup' | 'prototype' | 'category' | 'tag' | 'usage' | 'value';
  route: 'loot' | 'cargo' | 'attachments' | 'event' | 'dispatch' | 'proxy' | 'filter';
  status: 'resolved' | 'unresolved' | 'ambiguous'; targets: string[];
  attribute: string; start: number; end: number;
}
export interface Snapshot { report: MissionReport; files: Map<string, Buffer>; geometry?: GeometryModel }
export interface Filters { category: string[]; tag: string[]; usage: string[]; value: string[]; usageUser: string[]; valueUser: string[] }
export interface ContainerPrototype extends Filters { id: string; name: string; limit?: number; points: [number,number,number][]; origin: Origin }
export interface GroupPrototype extends Filters { name: string; limit?: number; containers: ContainerPrototype[]; origin: Origin; proxies: { name: string; pos: [number,number,number]; rotation?: [number,number,number] }[]; hasDispatch: boolean }
export interface GeometryModel { prototypes: GroupPrototype[]; aliases: { usage: Record<string,string[]>; value: Record<string,string[]> } }
export interface SpatialMatch { groupId: string; status: 'allowed' | 'rejected' | 'unresolved'; points?: number; capacity?: number; reasons: string[] }
export interface Metric { id: string; unit: string; value: number | null; evidence: 'configuration'; scope: string; numerator?: number; denominator?: number; sources: string[]; coverage: string }
export interface SpatialAnalysis { snapshot: string; typeId: string; setId?: string; matches: SpatialMatch[]; metrics: Metric[]; algorithm: 'ce-local-v1' | 'ce-local-v2' | 'ce-local-v3'; assumptions: string[] }
export interface WorldPoint { id: string; pos: [number,number,number]; route: 'loot' | 'proxy'; container: string; origin: Origin; accuracy: 'unverified-model-origin' }
export interface SetRule {
  id: string; priority: number;
  selector: { ids?: string[]; category?: string; usage?: string; value?: string; tag?: string; source?: string };
  changes: Partial<Record<NumericField, number>>;
}
export interface VariantFamily { id: string; name: string; members: string[]; excluded: string[]; detached?: string[]; evidence: 'manual' | 'name' | 'catalog'; matchKey?: string; discoverNew: boolean }
export interface VariantPool { id: string; name: string; familyId: string; members: string[]; autoInclude: boolean; policy: 'fixed' | 'split' | 'random-split' | 'rotation'; selected?: string; cycleId: string; nominal: number; min: number; spawnBase?: string; protectBudget?: boolean;
  weightedDraw?: boolean;
  inheritedTotals?: boolean;
  individual?: Array<{name:string;nominal:number;min:number}>;
}
export interface ClassSubstitution { id: string; from: string; to: string; routes: Reference['route'][] }
export interface EconomySet { id: string; name: string; snapshot: string; rules: SetRule[]; pools?: VariantPool[]; substitutions?: ClassSubstitution[]; excludedSuffixes?: string[] }
export interface ScheduleWindow {
  id: string; setId: string; days: number[]; start: string; end: string;
  priority: number; dateFrom?: string; dateTo?: string;
}
export interface Schedule { timezone: string; fallback?: string; windows: ScheduleWindow[] }
export interface ProjectState { version: 2; name: string; snapshot: string; sets: EconomySet[]; schedule: Schedule; families?: VariantFamily[]; excludedSuffixes?: string[]; mapTerrain?: import('./official-maps').OfficialTerrain; mapBackdrop?: MapBackdrop }
export interface MapPlace { name: string; localName: string; x: number; z: number; kind: string }
/** Read compatibility for older projects. Custom images are never used by the CETool renderer. */
export interface MapBackdrop { dataUrl: string; source: string; license: string; x: number; z: number; width: number; height: number; places?: MapPlace[]; calibration?: string }
export interface ProjectView { report: MissionReport; state: ProjectState }
export interface Progress { phase: string; done: number; total: number }
export interface AreaCell { column: number; row: number; usage: string[]; value: string[]; usageMask: number; valueMask: number; unknownUsage: number; unknownValue: number; usageByte: number; valueByte: number }
export interface AtlasBridge {
  checkUpdates(step: 'check' | 'download'): Promise<string>;
  openReleases(): Promise<void>;
  projectLocation(): Promise<{ project?: string; mission?: string }>;
  restoreProject(): Promise<ProjectView | null>;
  typesIndex():Promise<ReturnType<typeof import('./types-editor').typesIndex>>;
  saveTypes(state:ProjectState,changes:import('./types-editor').Change[]):Promise<ProjectView>;
  refreshMission(state: ProjectState): Promise<(ProjectView & { summary: import('./refresh').RefreshSummary }) | null>;
  importMission(zip?: boolean): Promise<ProjectView | null>;
  openProject(archive?: boolean): Promise<ProjectView | null>;
  attachPackage(state: ProjectState, zip?: boolean): Promise<ProjectView | null>;
  detachPackage(state: ProjectState, id: string): Promise<ProjectView>;
  exportProject(state: ProjectState): Promise<string | null>;
  saveProject(state: ProjectState, saveAs?: boolean,familyIds?:string[]): Promise<string | ProjectView | null>;
  exportMission(set?: EconomySet): Promise<string | null>;
  inspectSource(path: string): Promise<string>;
  sampleArea(x: number, z: number): Promise<AreaCell | null>;
  areaPreview(layer: 'usage' | 'value', bit: number): Promise<{ width: number; height: number; data: number[] } | null>;
  analyzeType(typeId: string,set?: EconomySet): Promise<SpatialAnalysis>;
  groupPoints(groupId: string): Promise<{ points: WorldPoint[]; problems: string[] }>;
  rotationEvents(setId:string): Promise<import('./activity').RotationEvent[]>;
  discord(action:string,url:string,target:string,setId:string):Promise<{attachments:boolean,plans:boolean,deploy:boolean,last?:string,paused:boolean,failure?:string,failed:number,pending:number}|undefined>;
  deploymentSettings(): Promise<{ config?: import('./agent').AgentConfig; status?: import('./agent').AgentStatus; active: boolean; configFile: string }>;
  configureDeployment(config: import('./agent').AgentConfig): Promise<void>;
  applyRotationNow(setId: string,target: string): Promise<import('./deployment').DeploymentResult>;
  pickPath(kind: 'folder' | 'executable'): Promise<string | null>;
  startAgent(): Promise<void>;
  agentCommand(operation: 'restart' | 'recover' | 'stop' | 'adopt',setId?: string): Promise<string>;
  setAgentAutostart(enabled: boolean): Promise<void>;
  checkUpdate(url: string): Promise<{ manifest: import('./updates').UpdateManifest; available: boolean }>;
  downloadUpdate(): Promise<string>;
  cancelUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  cancel(): Promise<void>;
  onProgress(callback: (progress: Progress) => void): () => void;
}
