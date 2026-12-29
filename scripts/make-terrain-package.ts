import { mkdir,lstat,writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readInput } from '../src/core/importer';
import { assertSeparate } from '../src/core/paths';
import { validatePackage } from '../src/core/packages';
const [input,output,id,gameVersion,source,license] = process.argv.slice(2);
if (![input,output,id,gameVersion,source,license].every(Boolean)) throw new Error('Użycie: npm run package:terrain -- <katalog-ce> <nowy-katalog-pakietu> <id-terenu> <wersja-gry> <pochodzenie> <licencja>');
await assertSeparate(input,output);
try { await lstat(output); throw new Error('Katalog pakietu już istnieje.'); } catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error; }
const { files } = await readInput(input);
if (!files.has('mapgroupproto.xml') || !files.has('cfglimitsdefinition.xml')) throw new Error('Wskaż katalog CE terenu z prototypami i definicjami flag.');
const digest = createHash('sha256');
for (const [file,bytes] of [...files].sort(([a],[b]) => a<b ? -1 : 1)) digest.update(file+'\0'+createHash('sha256').update(bytes).digest('hex')+'\n');
const manifest = validatePackage({ format:1,id,kind:'terrain',terrain:id,name:id,revision:digest.digest('hex'),gameVersion,source,license,entries:[...files.keys()].map(file => ({ path:'ce/'+file,logicalPath:file })) });
await mkdir(output,{ recursive: true });
for (const [file,bytes] of files) { const target = path.join(output,'ce',file); await mkdir(path.dirname(target),{ recursive:true }); await writeFile(target,bytes,{ flag:'wx' }); }
await writeFile(path.join(output,'atlas-package.json'),JSON.stringify(manifest,null,2),{ flag:'wx' });
console.log(JSON.stringify({ output,files:files.size,revision:manifest.revision }));
