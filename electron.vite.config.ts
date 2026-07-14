import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {
    build: {
      outDir: 'dist-electron/main',
      lib: {
        entry: resolve(__dirname, 'electron/main/index.ts'),
      },
    },
    resolve: {
      tsconfigPaths: true,
    },
  },
  preload: {
    build: {
      outDir: 'dist-electron/preload',
      lib: {
        entry: resolve(__dirname, 'electron/preload/index.ts'),
      },
    },
    resolve: {
      tsconfigPaths: true,
    },
  },
  renderer: {
    root: 'src',
    build: {
      outDir: 'dist-electron/renderer',
      rollupOptions: {
        input: './src/index.html',
      },
    },
    resolve: {
      tsconfigPaths: true,
    },
    plugins: [
      react(),
      tailwindcss(),
    ],
  },
})
