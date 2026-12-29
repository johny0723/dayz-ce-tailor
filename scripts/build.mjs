import { build } from 'esbuild';
import { build as viteBuild } from 'vite';
await build({ entryPoints: ['src/desktop/main.ts', 'src/desktop/preload.ts', 'src/desktop/worker.ts'], outdir: 'dist/main', outExtension: { '.js': '.cjs' }, bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'node:sqlite'], sourcemap: true });
await viteBuild();
