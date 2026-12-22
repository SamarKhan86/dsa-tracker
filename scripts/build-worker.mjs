import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('dist-worker');
fs.mkdirSync(outDir, { recursive: true });

await build({
  configFile: false,
  publicDir: false,
  logLevel: 'info',
  build: {
    outDir,
    emptyOutDir: true,
    minify: true,
    target: 'es2022',
    lib: {
      entry: path.resolve('worker/index.ts'),
      formats: ['es'],
      fileName: () => 'index.js',
    },
    rolldownOptions: {
      output: {
        entryFileNames: 'index.js',
      },
    },
  },
});
