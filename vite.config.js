import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { execFileSync } from 'node:child_process'

// Short commit the bundle was built from, shown in the faculty portal next to the college PC's.
function readBuildCommit() {
  try {
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim()
    if (/^[0-9a-f]{4,40}$/i.test(sha)) return sha.toLowerCase()
  } catch {
    // No git (for example a tarball build): fall back to the host's variable.
  }
  const vercelSha = String(process.env.VERCEL_GIT_COMMIT_SHA || '').trim()
  if (/^[0-9a-f]{7,40}$/i.test(vercelSha)) return vercelSha.slice(0, 7).toLowerCase()
  return 'dev'
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss()
  ],
  define: {
    'import.meta.env.VITE_BUILD_COMMIT': JSON.stringify(readBuildCommit())
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true
      }
    }
  },
  build: {
    // three-vendor is ~593 kB minified but is loaded on demand by the lazy
    // 3D views, never on first paint. 600 kB keeps the warning meaningful
    // for the initial bundle without flagging the deferred engine.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Keep the 3D engine out of the initial bundle and out of the
        // observatory component chunk so neither crosses 500 kB.
        // three/examples helpers go with the scenes that use them.
        manualChunks(id) {
          if (id.includes('node_modules/three') && !id.includes('three/examples')) return 'three-vendor'
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react-vendor'
          return undefined
        }
      }
    }
  }
})
