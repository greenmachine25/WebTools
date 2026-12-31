import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { safeSessionGet, safeSessionSet } from './utils/storage.js'
import './pwa'

const isStaleChunkMessage = (msg) => {
  const lower = String(msg || '').toLowerCase();
  return (
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('error loading dynamically imported module') ||
    lower.includes('importing a module script failed')
  );
};

// Auto-recover from stale dynamic module chunk fetches after new deployments
const recoverFromStaleChunk = async () => {
  const now = Date.now();
  const lastReload = parseInt(safeSessionGet('webtools-last-auto-chunk-reload', '0') || '0', 10);
  if (Number.isNaN(lastReload) || now - lastReload > 30000) {
    safeSessionSet('webtools-last-auto-chunk-reload', String(now));
    try {
      const appScope = new URL(import.meta.env.BASE_URL, window.location.origin).href;
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          regs
            .filter(r => r.scope.startsWith(appScope))
            .map(r => r.unregister().catch(() => {}))
        );
      }
      if (window.caches) {
        const keys = await caches.keys();
        // Only clear Workbox precache caches on chunk mismatch so offline FFmpeg/AI model caches stay intact
        await Promise.all(
          keys
            .filter(k => k.startsWith('workbox-precache'))
            .map(k => caches.delete(k).catch(() => {}))
        );
      }
    } catch (err) {
      void err;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('v', String(now));
    window.location.href = url.toString();
  }
};

window.addEventListener('vite:preloadError', (event) => {
  console.warn('Vite preload error detected, auto-recovering for latest deployment chunks...', event);
  if (event.preventDefault) event.preventDefault();
  recoverFromStaleChunk();
});

window.addEventListener('error', (event) => {
  if (isStaleChunkMessage(event.message)) {
    console.warn('Dynamic import chunk outdated, auto-recovering...', event);
    recoverFromStaleChunk();
  }
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const msg = typeof reason === 'string' ? reason : reason?.message;
  if (isStaleChunkMessage(msg)) {
    console.warn('Dynamic import promise rejected due to outdated chunk, auto-recovering...', event);
    recoverFromStaleChunk();
  }
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary name="Root Application">
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
