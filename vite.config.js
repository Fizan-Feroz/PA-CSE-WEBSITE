import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss()
  ],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true
      }
    }
  },
  build: {
    // three-vendor is ~548 kB minified but is loaded on demand by the lazy
    // observatory, never on first paint. 600 kB keeps the warning meaningful
    // for the initial bundle without flagging the deferred engine.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Keep the 3D engine out of the initial bundle and out of the
        // observatory component chunk so neither crosses 500 kB.
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three-vendor'
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react-vendor'
          return undefined
        }
      }
    }
  }
})
