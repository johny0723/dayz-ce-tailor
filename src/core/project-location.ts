import path from 'node:path';
import { stat } from 'node:fs/promises';
import { PROJECT_DIRECTORY, assertNoLink } from './paths';

async function fileExists(file: string): Promise<boolean> {
  try { return (await stat(file)).isFile(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; }
}
async function isMission(directory: string): Promise<boolean> {
  return await fileExists(path.join(directory,'cfgeconomycore.xml')) || await fileExists(path.join(directory,'db','types.xml'));
}
/** Accept both an existing project directory and its containing mission. */
export async function resolveProjectDirectory(directory: string): Promise<string> {
  if (await fileExists(path.join(directory,'project.sqlite'))) return directory;
  const embedded = path.join(directory,PROJECT_DIRECTORY);
  return await fileExists(path.join(embedded,'project.sqlite')) ? embedded : directory;
}
/** Selecting the mission in Save creates its reserved project directory. */
export async function projectSaveDirectory(directory: string): Promise<string> {
  if (await fileExists(path.join(directory,'project.sqlite'))) return directory;
  return await isMission(directory) ? path.join(directory,PROJECT_DIRECTORY) : directory;
}
/** Infer the binding from the layout so moving/cloning the mission needs no local settings. */
export async function embeddedMission(directory: string): Promise<string | undefined> {
  if (path.basename(directory).toLowerCase() !== PROJECT_DIRECTORY) return;
  await assertNoLink(directory);
  const mission = path.dirname(path.resolve(directory));
  if (await isMission(mission)) return mission;
}
