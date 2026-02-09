import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import tsconfigPaths from 'vite-tsconfig-paths'

const tsconfigs = ['tsconfig.node.json', 'tsconfig.web.json']

export default defineConfig({
  main: {
    build: {
      outDir: 'dist-electron/main',
      lib: {
        entry: resolve(__dirname, 'electron/main/index.ts'),
      },
    },
    plugins: [
      tsconfigPaths({ configNames: tsconfigs }),
    ],
  },
  preload: {
    build: {
      outDir: 'dist-electron/preload',
      lib: {
        entry: resolve(__dirname, 'electron/preload/index.ts'),
      },
    },
    plugins: [tsconfigPaths({ configNames: tsconfigs })],
  },
  renderer: {
    root: 'src',
    build: {
      outDir: 'dist-electron/renderer',
      rollupOptions: {
        input: './src/index.html',
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      tsconfigPaths({ configNames: tsconfigs }),
    ],
  },
})
