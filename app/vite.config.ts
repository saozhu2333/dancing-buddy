import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  ...(mode === 'portable' ? {
    resolve: {
      alias: {
        './skins/local-skins': fileURLToPath(new URL('./src/features/dancer/skins/portable-skins.ts', import.meta.url)),
      },
    },
    build: {
      outDir: fileURLToPath(new URL('../desktop/dist/game-portable', import.meta.url)),
      emptyOutDir: true,
    },
  } : {}),
  server: { proxy: { '/api': 'http://127.0.0.1:3016' } },
}))
