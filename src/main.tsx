import React from 'react'
import ReactDOM from 'react-dom/client'
import { Toaster } from 'react-hot-toast'
import App from './App'
import { setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import './index.css'

if (typeof window !== 'undefined' && typeof setWorkerUrl === 'function') {
  setWorkerUrl(workerUrl)
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <Toaster
      position="top-center"
      toastOptions={{
        style: {
          background: 'rgba(255, 255, 255, 0.94)',
          color: '#0f172a',
          border: '1px solid rgba(226, 232, 240, 0.9)',
          boxShadow: '0 12px 36px rgba(0, 0, 0, 0.08), inset 0 1px 1px #fff',
          backdropFilter: 'blur(16px)',
          borderRadius: '0.875rem',
          fontSize: '0.9rem',
          maxWidth: '340px',
        },
        success: { iconTheme: { primary: '#10b981', secondary: '#ffffff' } },
        error: { iconTheme: { primary: '#ef4444', secondary: '#ffffff' } },
      }}
    />
  </React.StrictMode>
)
