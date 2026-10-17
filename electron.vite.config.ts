import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

const root = import.meta.dirname;
const outDir = (name: string) => resolve(root, 'dist-electron', name);

export default defineConfig({
  main: {
    resolve: { tsconfigPaths: true },
    build: {
      outDir: outDir('main'),
      lib: { entry: resolve(root, 'electron/main/index.ts') },
    },
  },
  preload: {
    resolve: { tsconfigPaths: true },
    build: {
      outDir: outDir('preload'),
      lib: { entry: resolve(root, 'electron/preload/index.ts') },
      // Sandboxed preload scripts cannot be ES modules
      rolldownOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } },
    },
  },
  renderer: {
    root: resolve(root, 'src'),
    resolve: { tsconfigPaths: true },
    build: {
      outDir: outDir('renderer'),
      rolldownOptions: { input: resolve(root, 'src/index.html') },
    },
    plugins: [react(), tailwindcss()],
  },
});
