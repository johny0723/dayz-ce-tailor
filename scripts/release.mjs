import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const { owner, repo } = pkg.build.publish;
const target = owner + '/' + repo;
const tag = 'v' + pkg.version;
const installer = 'release/' + pkg.build.artifactName.replace('${version}', pkg.version).replace('${ext}', 'exe');

execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'dist'], { stdio: 'inherit' });
execFileSync('gh', [
  'release', 'create', tag, '--repo', target, '--title', pkg.build.productName + ' ' + tag,
  '--notes', 'Windows x64', installer, installer + '.blockmap', 'release/latest.yml'
], { stdio: 'inherit' });
