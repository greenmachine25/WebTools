import React from 'react';
import { safeSessionGet, safeSessionSet } from '../utils/storage';

const CHUNK_RELOAD_KEY = 'webtools-last-auto-chunk-reload';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo });
    console.error("ErrorBoundary caught an error:", error, errorInfo);

    const errorMessage = (error?.message || error?.toString() || '').toLowerCase();
    const isChunkOrPwaError = 
      errorMessage.includes('dynamically imported module') ||
      errorMessage.includes('loading chunk') ||
      errorMessage.includes('importing a module script failed') ||
      errorMessage.includes('chunkloaderror');

    if (isChunkOrPwaError) {
      const now = Date.now();
      const lastReload = parseInt(safeSessionGet(CHUNK_RELOAD_KEY, '0') || '0', 10);
      // Auto-recover once within 30 seconds to fetch fresh deployment chunks
      if (Number.isNaN(lastReload) || now - lastReload > 30000) {
        this.handleReset(String(now));
      }
    }
  }

  handleReset = async (preserveReloadTimestamp = null) => {
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith('webtools-') && key !== CHUNK_RELOAD_KEY) {
          sessionStorage.removeItem(key);
        }
      }
      if (preserveReloadTimestamp) {
        safeSessionSet(CHUNK_RELOAD_KEY, preserveReloadTimestamp);
      }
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
        await Promise.all(
          keys
            .filter(k => k.includes(import.meta.env.BASE_URL) || k.toLowerCase().includes('webtools'))
            .map(k => caches.delete(k).catch(() => {}))
        );
      }
    } catch (e) {
      console.warn("Reset cache error:", e);
    }
    const url = new URL(window.location.href);
    url.searchParams.set('v', String(Date.now()));
    window.location.href = url.toString();
  };

  render() {
    if (this.state.hasError) {
      const isInline = Boolean(this.props.inline);
      const containerStyle = isInline
        ? {
            minHeight: '50vh',
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: 'sans-serif',
            color: '#f43f5e'
          }
        : {
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: '#0a0a0a', color: '#f43f5e', zIndex: 999999,
            padding: '2rem', overflow: 'auto', fontFamily: 'sans-serif',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center'
          };

      return (
        <div
          role="alertdialog"
          aria-modal={!isInline}
          aria-labelledby="error-boundary-title"
          style={containerStyle}
        >
          <div style={{ background: 'rgba(244, 63, 94, 0.1)', border: '1px solid #f43f5e', padding: '2rem', borderRadius: '12px', maxWidth: '600px', width: '100%', textAlign: 'center' }}>
            <h2 id="error-boundary-title" style={{ color: '#ffffff', marginTop: 0 }}>Application Notice</h2>
            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.9rem' }}>
              An error or stale Service Worker cache issue was detected in {this.props.name || 'Component'}.
            </p>
            <details style={{ whiteSpace: 'pre-wrap', marginTop: '1rem', textAlign: 'left', background: 'rgba(0,0,0,0.5)', padding: '1rem', borderRadius: '6px', fontSize: '0.8rem', color: '#fda4af' }}>
              <summary style={{ cursor: 'pointer', color: '#ffffff', fontWeight: 'bold' }}>View Technical Error Log</summary>
              <div style={{ marginTop: '0.5rem' }}>
                {this.state.error && this.state.error.toString()}
                <br />
                {this.state.errorInfo && this.state.errorInfo.componentStack}
              </div>
            </details>
            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', marginTop: '1.5rem' }}>
              <button 
                type="button"
                onClick={() => this.handleReset()}
                style={{ background: '#3b82f6', color: '#ffffff', border: 'none', padding: '0.75rem 1.5rem', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer' }}
              >
                Reset Cache & Reload App
              </button>
              <button 
                type="button"
                onClick={() => this.setState({ hasError: false, error: null, errorInfo: null })} 
                style={{ background: 'rgba(255,255,255,0.1)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.2)', padding: '0.75rem 1.5rem', borderRadius: '6px', cursor: 'pointer' }}
              >
                Dismiss & Retry
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
