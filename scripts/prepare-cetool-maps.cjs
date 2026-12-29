// Rebuild the bundled reference images from a pinned, hash-checked CETool revision.
// Run with Electron; no game installation, Python or DayZ Tools is required.
const { app,nativeImage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const revision = '7d5a0298ed1382d36e1d95c86f4b88b981961a5f';
const sourceRoot = `https://raw.githubusercontent.com/BohemiaInteractive/DayZ-Central-Economy/${revision}/CETool`;
const definitions = [
  { id: 'chernarusplus',folder: 'ChernarusPlus',name: 'Chernarus',png: '803d15eb0204c3d0db66fee8342a7d5e12e302139d429c2e72cefa31ca5ef067',xml: 'ee3c37197a948963dfee5b9d2c3564dd73e74c5664379c6e2668a650296536ce' },
  { id: 'enoch',folder: 'Enoch',name: 'Livonia',png: '92ffcdc3323355e9936b8919264927ab12ab37d403705ead8aceea93a2657b7d',xml: '99cdb5fe5a79c3b95e812a9e1e4084136771d8ceb5262d6e03036a32f0422fd9' },
  { id: 'sakhal',folder: 'Sakhal',name: 'Sakhal',png: '8aa36ce362a91ba096656ad0f6c0749aaa5955ff19961643b839fac77bb40918',xml: '38094359f2a9f937e090785818539dc5552ea27629bde57c5a6c90648f3ae313' },
];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  try {
    const cache = path.resolve('.artifacts/cetool-source'),images = path.resolve('public/cetool'),metadata = path.resolve('resources/cetool');
    await fs.mkdir(cache,{ recursive: true }); await fs.mkdir(images,{ recursive: true }); await fs.mkdir(metadata,{ recursive: true });
    const catalog = [];
    async function read(folder,file,expected) {
      const cached = path.join(cache,folder+'-'+file);
      let bytes; try { bytes = await fs.readFile(cached); } catch { const response = await fetch(`${sourceRoot}/${folder}/${file}`); if (!response.ok) throw Error(`CETool: HTTP ${response.status}`); bytes = Buffer.from(await response.arrayBuffer()); await fs.writeFile(cached,bytes); }
      if (hash(bytes)!==expected) throw Error(`CETool: niezgodny SHA-256 ${folder}/${file}`);
      return bytes;
    }
    for (const d of definitions) {
      const png = await read(d.folder,'map.png',d.png),xml = await read(d.folder,d.id+'.xml',d.xml);
      const worldSize = Number(/<world\s+size="([\d.]+)"\s*\/>/.exec(xml.toString('utf8'))?.[1]);
      if (!Number.isFinite(worldSize) || worldSize<=0) throw Error('CETool: brak skali świata.');
      const image = nativeImage.createFromBuffer(png); if (image.isEmpty()) throw Error('CETool: nie można odczytać obrazu.');
      const dimensions = image.getSize(),jpeg = image.toJPEG(92);
      await fs.writeFile(path.join(images,d.id+'.jpg'),jpeg);
      const global = /<global>[\s\S]*?<\/global>/.exec(xml.toString('utf8'))?.[0];
      await fs.writeFile(path.join(metadata,d.id+'-global.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<zg-config>\n'+global+'\n</zg-config>\n');
      catalog.push({ id: d.id,name: d.name,worldSize,image: `cetool/${d.id}.jpg`,width: dimensions.width,height: dimensions.height,revision,source: `https://github.com/BohemiaInteractive/DayZ-Central-Economy/tree/${revision}/CETool/${d.folder}`,sourceMap: `${sourceRoot}/${d.folder}/map.png`,sourceProject: `${sourceRoot}/${d.folder}/${d.id}.xml`,sourceImageSha256: d.png,sourceProjectSha256: d.xml,imageSha256: hash(jpeg),author: 'Bohemia Interactive a.s.',license: 'ADPL-SA',licenseUrl: 'https://www.bohemia.net/community/licenses/arma-and-dayz-public-license-share-alike-adpl-sa' });
      console.log(`${d.name}: ${dimensions.width} x ${dimensions.height}, world ${worldSize} m, ${jpeg.length} bytes`);
    }
    await fs.writeFile(path.join(metadata,'catalog.json'),JSON.stringify(catalog,null,2)+'\n');
    const credit = `CETool reference map images\n\nCopyright Bohemia Interactive a.s.\nSource: https://github.com/BohemiaInteractive/DayZ-Central-Economy/tree/${revision}/CETool\nRevision: ${revision}\n\nLicense: Arma and DayZ Public License Share Alike (ADPL-SA)\nhttps://www.bohemia.net/community/licenses/arma-and-dayz-public-license-share-alike-adpl-sa\n\nThese map image adaptations (PNG to JPEG, same dimensions and orientation) are distributed under ADPL-SA.\nAttribution, noncommercial use, Arma and DayZ only, and share-alike conditions apply to these assets.\nTheir license is separate from application code. Bohemia Interactive does not endorse CE Atlas.\nOriginal image and project checksums are recorded in resources/cetool/catalog.json.\n`;
    await fs.writeFile(path.join(images,'ATTRIBUTION.txt'),credit);
    console.log('Prepared official CETool maps.'); app.exit(0);
  } catch (e) { console.error(e); app.exit(1); }
});
