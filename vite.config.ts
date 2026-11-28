import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const appVersion = process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA ?? process.env.COMMIT_REF ?? process.env.HEAD ?? 'dev'

function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    resolveId(id: string) {
      if (id.startsWith('figma:asset/')) {
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    figmaAssetResolver(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Web Push handlers live in public/push-sw.js (copied to the site root) and are pulled into the generated worker.
        importScripts: ['push-sw.js'],
        // Static pages under /docs (e.g. the coach's workout-review spec) are not app routes.
        navigateFallbackDenylist: [/^\/docs\//],
        // Cloudflare Pages answers /index.html with a 308 to /. When the precached shell is missing
        // (iOS evicts SW storage; a push opens a cold app), workbox falls back to the network and
        // returns that redirected response to a navigation, which Safari refuses with
        // "Response served by service worker has redirections". Precache and serve the shell as /.
        navigateFallback: '/',
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.map((entry) => (entry.url === 'index.html' ? { ...entry, url: '/' } : entry)),
            warnings: [],
          }),
        ],
        // The app chunk passed workbox's 2 MiB default; keep it precached so the app still opens offline.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // The drill player (3.4 MB) loads only when an athlete opens the dynamic warm-up; the strength figure
        // (3.3 MB) only when a strength exercise opens.
        globIgnores: ['**/node_modules/**/*', 'dyn/**', 'strength/**'],
      },
      includeAssets: ['favicon.ico', 'robots.txt', 'icons/apple-touch-icon.png'],
      manifest: {
        name: "Ofir's Running Club",
        short_name: "Ofir's Club",
        id: '/',
        description: 'Running performance comparison platform for coaches and athletes',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0f0e13',
        background_color: '#0f0e13',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/icons/apple-touch-icon.png',
            sizes: '180x180',
            type: 'image/png',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  assetsInclude: ['**/*.svg', '**/*.csv'],
  build: {
    rollupOptions: {
      output: {
        // Libraries in their own chunks: the app chunk stays under the 2 MiB precache limit and
        // library chunks stay cached across releases. Lazily imported libraries (maplibre-gl) keep their own chunk.
        manualChunks(id) {
          if (!id.includes('node_modules') || id.includes('maplibre-gl')) return undefined
          if (/node_modules[\\/](recharts|d3-|victory-vendor)/.test(id)) return 'vendor-charts'
          if (/node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/.test(id)) return 'vendor-react'
          return 'vendor'
        },
      },
    },
  },
})
