import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { detectOfficialTerrain, officialMaps,parseCEToolProject,selectOfficialMap } from '../src/core/official-maps';
import { analyzeFiles } from '../src/core/importer';
import { initialState,validateState } from '../src/core/project';

test('official CETool images and calibration are pinned, attributed and self-contained', async () => {
  assert.equal(officialMaps.length,3);
  for (const map of officialMaps) {
    assert.match(map.source,/^https:\/\/github\.com\/BohemiaInteractive\/DayZ-Central-Economy\/tree\/[a-f0-9]{40}\/CETool\//);
    assert.equal(map.license,'ADPL-SA'); assert.equal(map.author,'Bohemia Interactive a.s.');
    const bytes = await readFile(new URL('../public/'+map.image,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),map.imageSha256);
    assert.equal(bytes.readUInt16BE(0),0xffd8);
    const project = parseCEToolProject(await readFile(new URL('../resources/cetool/'+map.id+'-global.xml',import.meta.url),'utf8'));
    assert.equal(map.worldSize,project.worldSize); assert.equal(project.background,'map.png');
  }
  const credit = await readFile(new URL('../public/cetool/ATTRIBUTION.txt',import.meta.url),'utf8'); assert.match(credit,/Bohemia Interactive/); assert.match(credit,/ADPL-SA/);
});
test('mission or terrain-package identity selects the corresponding official map without local game files', () => {
  assert.equal(detectOfficialTerrain({ name: 'thelastalive.chernarusplus' }),'chernarusplus');
  assert.equal(detectOfficialTerrain({ name: 'dayzOffline.enoch' }),'enoch');
  assert.equal(detectOfficialTerrain({ name: 'dayzOffline.Sakhal' }),'sakhal');
  assert.equal(detectOfficialTerrain({ name: 'Livonia' }),'enoch');
  assert.equal(detectOfficialTerrain({ name: 'notchernarusplus' }),undefined);
  assert.equal(detectOfficialTerrain({ name: 'custom.chernarusplus',packages: [{ kind: 'terrain',id: 'my-terrain',terrain: 'enoch' } as any] }),'enoch');
});
test('unknown missions are not assigned a guessed background; conflicting world dimensions block the image', () => {
  assert.equal(selectOfficialMap({ name: 'mission-alpha' }).map,undefined);
  assert.equal(selectOfficialMap({ name: 'custom' },'sakhal').map?.id,'sakhal');
  const area = { worldWidth: 12800,worldHeight: 12800 } as any;
  assert.equal(selectOfficialMap({ name: 'test.chernarusplus',area }).map,undefined);
  assert.match(selectOfficialMap({ name: 'test.chernarusplus',area }).reason!,/nie został nałożony/);
  assert.equal(selectOfficialMap({ name: 'test.chernarusplus',area },'enoch').map?.worldSize,12800);
  assert.throws(() => parseCEToolProject('<zg-config><global><world size="0"/><background file="map.png"/></global></zg-config>'),/Nieprawidłowy/);
});
test('official terrain choice is validated independently of legacy custom map data', () => {
  const s = analyzeFiles(new Map([['db/types.xml',Buffer.from('<types><type name="Item"><nominal>1</nominal></type></types>')]]));
  const state = { ...initialState(s),mapTerrain: 'enoch' as const };
  assert.doesNotThrow(() => validateState(state,s));
  assert.throws(() => validateState({ ...state,mapTerrain: 'arbitrary-image' as any },s),/Nieznany teren/);
});
