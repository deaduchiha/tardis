import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { loadEnv } from 'vite';

const root = import.meta.dirname;
const outDir = (name: string) => resolve(root, 'dist-electron', name);

export default defineConfig(({ command, mode }) => {
  // The database folder and file are named after VITE_APP_NAME (platform-dir.ts): a build without it
  // cannot start, and a build with a different name opens a new, empty database. Never change it.
  if (command === 'build' && !loadEnv(mode, root, 'VITE_').VITE_APP_NAME?.trim())
    throw new Error(
      'VITE_APP_NAME is empty: set it (same value as earlier releases) before building',
    );
  return {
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
  };
});
