import { fileURLToPath } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // Relative-safe base so the app works on Vercel (root), GitHub Pages
  // (subpath) and Cloudflare Pages (root or preview URLs) without changes.
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [react()],
  build: {
    // Cloudflare static-readiness: keep every emitted JS chunk well under
    // 500 kB (edge caches, slow-3G first paints) by splitting the heavy
    // third-party runtimes into individually cacheable vendor chunks.
    chunkSizeWarningLimit: 480,
    rollupOptions: {
      output: {
        // Vite 8 (Rolldown) honours manualChunks; a function avoids the
        // "chunks should not be executable" pitfalls of object presets.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('lucide-react')) return 'vendor-lucide';
          if (id.includes('xlsx')) return 'vendor-xlsx';
          if (
            id.includes('framer-motion') ||
            id.includes('motion-dom') ||
            id.includes('motion-utils')
          ) {
            return 'vendor-motion';
          }
          if (
            id.includes('react-router') ||
            id.includes('@react') ||
            id.includes('react-dom') ||
            id.includes('/react/') ||
            id.includes('scheduler')
          ) {
            return 'vendor-react';
          }
          return 'vendor-misc';
        },
      },
    },
  },
})
