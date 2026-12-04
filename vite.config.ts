import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

import { fileURLToPath, URL } from 'node:url'

// `--mode native` builds the bundle packaged inside the Android/iOS apps: no service worker
// (the store updates the app; a cached SW would only serve stale code inside the WebView).
const DEV_SUPABASE_REF = 'zqqpiitiejpmqzzohdpy'

export default defineConfig(({ mode }) => {
  if (mode === 'native') {
    // Store builds must talk to production. Put the production values in .env.native.local.
    const env = loadEnv(mode, process.cwd(), 'VITE_')
    if (!env.VITE_SUPABASE_URL || (env.VITE_SUPABASE_URL.includes(DEV_SUPABASE_REF) && process.env.ACTDRIVE_ALLOW_DEV_BACKEND !== '1')) {
      throw new Error(
        'Native build: set the production VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in .env.native.local ' +
          '(see .env.native.example). Set ACTDRIVE_ALLOW_DEV_BACKEND=1 only for a test build against dev.'
      )
    }
  }
  return {
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      disable: mode === 'native',
      registerType: 'autoUpdate',
      includeAssets: ['images/actdrive-logo.jpg', 'push-sw.js'],
      manifest: {
        name: 'ActDrive — Book Your Driver',
        short_name: 'ActDrive',
        description: 'Book a professional driver for your own car',
        theme_color: '#e5eee3',
        background_color: '#e5eee3',
        id: '/',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/images/actdrive-logo.jpg', sizes: '192x192', type: 'image/jpeg' },
          { src: '/images/actdrive-logo.jpg', sizes: '512x512', type: 'image/jpeg', purpose: 'any maskable' },
        ],
      },
      workbox: {
        importScripts: ['/push-sw.js'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/],
      },
      devOptions: { enabled: true },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('maplibre-gl')) return 'vendor-maplibre'
            if (id.includes('@supabase')) return 'vendor-supabase'
            if (id.includes('react-router') || id.includes('react-dom') || id.includes('/react/')) {
              return 'vendor-react'
            }
          }
        },
      },
    },
  },
}
})
