import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// `--mode guest` and `--mode host` build the two sites into dist/guest and dist/host (see App.tsx).
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  build: mode === 'guest' || mode === 'host' ? { outDir: `dist/${mode}`, emptyOutDir: true } : {},
}))
