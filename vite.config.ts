import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { assertStagingEnv } from './scripts/staging-guard.mjs'

export default defineConfig(({ mode }) => {
  // Fail closed: the staging build (npm run build:staging) refuses to run unless every staging setting is supplied explicitly and none points at the live project.
  if (mode === 'staging') assertStagingEnv(process.env)
  return {
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: `assets/[name]-[hash].js`,
        chunkFileNames: `assets/[name]-[hash].js`,
        assetFileNames: `assets/[name]-[hash].[ext]`
      }
    }
  },
  server: {
    port: 3000
  }
}
})
