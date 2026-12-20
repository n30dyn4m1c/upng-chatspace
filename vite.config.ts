import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: {
    alias: {
      // Drop Firestore's Pipelines-only regex engine. See src/stubs/re2js.ts.
      re2js: fileURLToPath(new URL('./src/stubs/re2js.ts', import.meta.url))
    }
  },
  server: {
    watch: {
      usePolling: true
    }
  },
  build: {
    rolldownOptions: {
      output: {
        // Split the heavy vendor code from app code so campus connections
        // only re-download the small app chunk on each deploy
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/](firebase|@firebase|idb|re2js)[\\/]/ },
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|@remix-run)[\\/]/
            }
          ]
        }
      }
    }
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'mask-icon.svg'],
      manifest: {
        name: 'UPNG Chatspace',
        short_name: 'Chatspace',
        description:
          'Live, anonymous campus channel for UPNG. New identity every login, every message gone in 30 minutes.',
        theme_color: '#04070a',
        background_color: '#04070a',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // The moderation console is fetched on demand by admins only. Keeping
        // it out of the precache means regular users never download it.
        globIgnores: ['**/Admin-*.js'],
        // Firebase reserves /__/* on its hosting domains — most importantly
        // /__/auth/handler, which the sign-in popup navigates to. Without this
        // denylist the service worker serves the SPA shell there instead, the
        // popup shows the app boot screen, and authentication never completes.
        navigateFallbackDenylist: [/^\/__\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/firestore\.googleapis\.com\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'firestore-cache',
              networkTimeoutSeconds: 10,
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ]
})
