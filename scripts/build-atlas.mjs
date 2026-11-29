import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
const result = await build({
  entryPoints: ['src/lib/atlas-archives.ts'],
  write: false,
  bundle: true,
  format: 'iife',
  globalName: 'AtlasArchives',
  platform: 'browser',
  target: 'es2022',
  minify: true,
});
await writeFile('public/atlas/archive-store.js', result.outputFiles[0].contents);
