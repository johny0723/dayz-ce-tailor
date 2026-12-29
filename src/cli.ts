import { writeFile,mkdir,access } from 'node:fs/promises';
import path from 'node:path';
import { importMission } from './core/importer';
import { exportMission, initialState, saveProject, openProject } from './core/project';
import { openProjectArchive,exportProjectArchive } from './core/archive';
import { attachPackage,rebaseState } from './core/packages';
import { SpatialAnalyzer } from './core/spatial';
import { runAgent } from './core/agent';
const [command,input,target,extra] = process.argv.slice(2);
async function loadProject(input: string) { return path.extname(input).toLowerCase()==='.zip' ? openProjectArchive(input) : openProject(input); }
async function run() {
  if (!input || !['analyze','export','project','open','attach','archive','release','spatial','agent'].includes(command)) {
    console.log('CE Tailor\n  analyze <mission-folder|zip> [report.json]\n  export <mission-folder|zip> <new-output-folder>\n  project <mission-folder|zip> <project-folder>\n  open <project-folder|zip> [report.json]\n  attach <mission-or-project-folder> <package-folder|zip> <new-project-folder>\n  archive <project-folder> <project.zip>\n  release <project-folder|zip> <set-id> <new-output-folder>\n  spatial <mission-folder> <class-name> [report.json]\n  agent <agent.json> [--once]');
    process.exitCode = 1; return;
  }
  if (command==='agent') { await runAgent(input,process.argv.includes('--once')); return; }
  if (['export','project','attach','archive','release','spatial'].includes(command) && !target) throw new Error('Brak wymaganego argumentu docelowego.');
  const started = performance.now();
  if (command==='archive') { const { snapshot,state } = await loadProject(input); await exportProjectArchive(target,snapshot,state,input); console.log(target); return; }
  if (command==='release') {
    if (!extra) throw new Error('Brak katalogu wydania.');
    const { snapshot,state } = await loadProject(input); const set = state.sets.find(s => s.id===target); if (!set) throw new Error('Nieznany set.');
    console.log(JSON.stringify(await exportMission(extra,snapshot,set,input))); return;
  }
  if (command==='attach') {
    if (!extra) throw new Error('Brak nowego katalogu projektu.');
    let project;
    try { await access(path.join(input,'project.sqlite')); project = await openProject(input); } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; const snapshot = await importMission(input); project = { snapshot,state: initialState(snapshot) }; }
    const snapshot = await attachPackage(project.snapshot,target); await saveProject(extra,snapshot,rebaseState(project.state,snapshot),input); console.log(extra); return;
  }
  const snapshot = command==='open' ? (await loadProject(input)).snapshot : await importMission(input);
  if (command==='spatial') {
    const type = snapshot.report.types.find(t => t.name.toLowerCase()===target.toLowerCase()); if (!type) throw new Error('Nieznana klasa.');
    const result = new SpatialAnalyzer(snapshot).analyze(type.id); if (extra) { await mkdir(path.dirname(extra),{ recursive: true }); await writeFile(extra,JSON.stringify(result,null,2)); }
    console.log(JSON.stringify(result.metrics,null,2)); return;
  }
  if (command === 'export') console.log(JSON.stringify(await exportMission(target,snapshot,undefined,input)));
  else if (command === 'project') { await saveProject(target,snapshot,initialState(snapshot),input); console.log(target); }
  else {
    if (target) { await mkdir(path.dirname(target),{ recursive: true }); await writeFile(target,JSON.stringify(snapshot.report,null,2)); }
    console.log(JSON.stringify({ snapshot: snapshot.report.snapshot, files: snapshot.files.size, types: snapshot.report.types.length, groups: snapshot.report.groups.length, area: snapshot.report.area, problems: snapshot.report.problems.reduce((counts,p) => ({ ...counts,[p.code]: (counts[p.code] ?? 0) + 1 }),{} as Record<string,number>), milliseconds: Math.round(performance.now()-started), rssMiB: Math.round(process.memoryUsage().rss / 1024 / 1024) },null,2));
  }
}
run().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
