import test from 'node:test';
import assert from 'node:assert/strict';
import { patchTypes } from '../src/core/types-editor';
import { encodeXml } from '../src/core/xml';

test('patch a single occurrence and preserve adjacent bytes',()=>{
  for(const encoding of ['utf8','utf16le','utf16be'] as const) for(const bom of [false,true]){
    const xml="<types>\r\n\t<type name='X'/><!-- Ż -->\r\n\t<type name='X'><nominal> 10 </nominal><flags crafted = '0' other='2'/></type></types>";
    const bytes=encodeXml(xml,encoding,bom);
    assert.deepEqual(patchTypes(bytes,[{file:'db/types.xml',index:1,fields:{nominal:'0',crafted:'1'}}]),encodeXml(xml.replace(' 10 ',' 0 ').replace("'0'","'1'"),encoding,bom));
  }
});
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { importMission } from '../src/core/importer';
import { initialState } from '../src/core/project';
import { saveTypes } from '../src/core/types-save';
import { typesIndex,flags,numbers } from '../src/core/types-editor';

test('registration, drafts, conflict and real file save',async()=>{
 const folder=await mkdtemp(path.join(tmpdir(),'types-test-'));
 await mkdir(path.join(folder,'db'));
 await mkdir(path.join(folder,'mods'));
 const file='mods/a.xml';
 const core='cfgeconomycore.xml';
 const xml='<types>\n  <type name="A"><nominal>10</nominal></type>\n</types>';
 await writeFile(path.join(folder,core),'<economycore>\n</economycore>');
 await writeFile(path.join(folder,'db/types.xml'),xml);
 await writeFile(path.join(folder,file),xml);
 const snap=await importMission(folder);
 const state=initialState(snap);
 const index=typesIndex(snap);
 assert.deepEqual(index.entries.map(e=>e.active),[true,false]);
 const edits:import("../src/core/types-editor").Change[]=[{file,index:0,fields:{nominal:'0'}},{file,index:-1,register:true,fields:{}}];
 const next=await saveTypes(snap,folder,state,edits);
 assert.equal((await readFile(path.join(folder,file),'utf8')),xml.replace('10','0'));
 assert.equal(typesIndex(next.snapshot).entries.filter(e=>e.active).length,2);
 await writeFile(path.join(folder,file),xml);
 await assert.rejects(saveTypes(next.snapshot,folder,next.state,[edits[0]]));
 assert.equal(await readFile(path.join(folder,file),'utf8'),xml);
});

test('lists and unknown content',()=>{
 const b=Buffer.from('<types><type name="X"><usage name="Unknown"/><!--c--><flags '+flags[0]+'="0"/></type></types>');
 const result=patchTypes(b,[{file:'a',index:0,fields:{usage:'Unknown|user:Group',[numbers[5]]:'-1',[flags[0]]:'1'}}]).toString();
 assert.ok(result.includes('<usage name="Unknown"/><!--c-->'));
 assert.ok(result.includes('user="Group"'));
 assert.ok(result.includes('>-1<'));
});
test('add fields inside a self-closing entry and edit a copied class',()=>{
 const file='db/types.xml';
 const original=Buffer.from('<types>\n\t<type name="A"/>\n</types>');
 const changed=patchTypes(original,[{file,index:0,fields:{nominal:'0',min:'0'}}]);
 assert.match(changed.toString(),/<nominal>0<\/nominal>/);
 const copy=patchTypes(changed,[{file,index:-1,copy:{file,index:0},name:'B',fields:{nominal:'12'}}],new Map([[file,changed]]));
 assert.ok(copy.toString().includes('name="B"'));
 assert.ok(copy.toString().includes('<nominal>12</nominal>'));
});