import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueJsx(),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // The dev server forwards /api to the backend, so the browser only ever
    // talks to one origin and there is no CORS configuration to maintain.
    proxy: {
      // Optional override for a single path prefix, used while the other half
      // of the project is still being written: point it at a stand-in and
      // everything else keeps going to the real backend. Listed first because
      // Vite matches these keys in order, so the specific one has to win.
      ...(process.env.VITE_PROXY_ITEMS
        ? { '/api/items': process.env.VITE_PROXY_ITEMS }
        : {}),
      '/api': process.env.VITE_PROXY_API ?? 'http://localhost:3000',
    },
  },
})
