/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Django do ./scripts/dev.sh. O Vite repassa a ele tudo o que não é do front,
// então front e API ficam na mesma origem (cookies de sessão e CSRF funcionam).
const DJANGO = process.env.DJANGO_DEV_URL ?? 'http://127.0.0.1:8100'
const proxied = ['/api', '/_allauth', '/accounts', '/static']

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  // Links para telas do Yamtrack: no dev elas ficam no Django, em outra porta.
  define: { __YAMTRACK_URL__: JSON.stringify(command === 'serve' ? DJANGO : '') },
  // Dev: http://127.0.0.1:5173/app/. Build: arquivos servidos pelo Django em
  // /static/shelfaware/app/ e index.html servido na rota /app/ (src/shelfaware/spa.py).
  base: command === 'build' ? '/static/shelfaware/app/' : '/app/',
  build: {
    outDir: '../src/shelfaware/static/shelfaware/app',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
    // changeOrigin: false preserva o Host do navegador (127.0.0.1:5173). A forma
    // curta ('/api': url) o reescreveria para o do Django, e a checagem de origem
    // do CSRF do Django recusaria todo POST com 403.
    proxy: Object.fromEntries(proxied.map((path) => [path, { target: DJANGO, changeOrigin: false }])),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
}))
