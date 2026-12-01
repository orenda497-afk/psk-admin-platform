import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('./harness', import.meta.url))
export default defineConfig({
  root,
  plugins: [react()],
  css: { postcss: fileURLToPath(new URL('../..', import.meta.url)) },
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://mock.invalid'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('anon-test-key'),
    'import.meta.env.VITE_WEBSITE_OPERATIONS': JSON.stringify('true')
  },
  build: { outDir: fileURLToPath(new URL('./dist', import.meta.url)), emptyOutDir: true },
  server: { fs: { allow: ['../../..'] } }
})
