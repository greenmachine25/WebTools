import { useState, useRef, useEffect, useCallback } from 'react';
import {
  DevicePhoneMobileIcon,
  CameraIcon,
  ClipboardDocumentIcon,
  CheckIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowPathIcon,
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  GlobeAltIcon,
  StopCircleIcon
} from '@heroicons/react/24/solid';
import SendToDropdown from '../components/SendToDropdown';
import { downloadBlob, copyBlobToClipboard } from '../utils/downloadUtils';
import { formatBytes } from '../utils/formatters';
import { playDing } from '../utils/audio';
import { fetchHtmlWithProxies, resolveUrl } from './AssetExtractor/webScraper';
import {
  MOBILE_LOGICAL_WIDTH,
  MOBILE_LOGICAL_HEIGHT,
  FHD_WIDTH,
  FHD_HEIGHT,
  SAMPLE_MOBILE_SITES,
  normalizeWebsiteUrl,
  buildScreenshotFilename,
  buildSanitizedProxyDocument
} from './MobileScreenshots/mobileScreenshotUtils';
import {
  isCaptureStreamLive,
  stopCaptureStream,
  captureViewportFromDisplayStream,
  captureProxyIframeToFhdPng
} from './MobileScreenshots/screenshotCapture';

function computePreviewScale() {
  if (typeof window === 'undefined') return 0.78;
  // Reserve comfortable room for header, URL bar, and Back/Reload/Forward controls below
  const availableHeight = Math.max(460, window.innerHeight - 310);
  const availableWidth = Math.max(260, window.innerWidth - 64);
  const scaleByHeight = availableHeight / MOBILE_LOGICAL_HEIGHT;
  const scaleByWidth = availableWidth / MOBILE_LOGICAL_WIDTH;
  return Math.max(0.55, Math.min(0.88, scaleByHeight, scaleByWidth));
}

export default function MobileScreenshots() {
  const [urlInput, setUrlInput] = useState('');
  const [viewMode, setViewMode] = useState('live'); // 'live' | 'proxy'
  const [historyStack, setHistoryStack] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [reloadKey, setReloadKey] = useState(0);

  const [proxyResult, setProxyResult] = useState({ key: '', html: '', error: '' });
  const [urlError, setUrlError] = useState('');

  const [isCapturing, setIsCapturing] = useState(false);
  const [isStreamActive, setIsStreamActive] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null); // { text, type: 'success' | 'error' }
  const [copiedSuccess, setCopiedSuccess] = useState(false);
  const [lastSnapshot, setLastSnapshot] = useState(null); // { url, blob, file, filename, size }
  const [previewScale, setPreviewScale] = useState(computePreviewScale);

  const viewportScreenRef = useRef(null);
  const proxyIframeRef = useRef(null);
  const captureStreamRef = useRef(null);
  const proxyAbortRef = useRef(null);
  const copyTimerRef = useRef(null);
  const statusTimerRef = useRef(null);

  const currentUrl = historyIndex >= 0 ? historyStack[historyIndex] : '';
  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex >= 0 && historyIndex < historyStack.length - 1;
  const activeProxyKey = viewMode === 'proxy' && currentUrl ? `${currentUrl}::${reloadKey}` : '';
  const isLoadingPage = Boolean(activeProxyKey) && proxyResult.key !== activeProxyKey;
  const proxyHtml = activeProxyKey && proxyResult.key === activeProxyKey ? proxyResult.html : '';
  const pageError = urlError || (activeProxyKey && proxyResult.key === activeProxyKey ? proxyResult.error : '');

  // Responsive scale for 20:9 phone viewport
  useEffect(() => {
    const handleResize = () => setPreviewScale(computePreviewScale());
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Revoke last snapshot Object URL on replacement or unmount
  useEffect(() => {
    return () => {
      if (lastSnapshot?.url && lastSnapshot.url.startsWith('blob:')) {
        URL.revokeObjectURL(lastSnapshot.url);
      }
    };
  }, [lastSnapshot]);

  // Cleanup active streams, fetches, and timers on unmount
  useEffect(() => {
    return () => {
      proxyAbortRef.current?.abort();
      stopCaptureStream(captureStreamRef.current);
      captureStreamRef.current = null;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, []);

  const showStatus = useCallback((text, type = 'success') => {
    setStatusMessage({ text, type });
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      setStatusMessage(null);
    }, 4500);
  }, []);

  const handleStopCaptureStream = useCallback(() => {
    stopCaptureStream(captureStreamRef.current);
    captureStreamRef.current = null;
    setIsStreamActive(false);
  }, []);

  // Fetch sanitized HTML whenever Proxy mode is active and currentUrl/reloadKey changes
  useEffect(() => {
    if (!activeProxyKey || !currentUrl) {
      proxyAbortRef.current?.abort();
      return;
    }

    proxyAbortRef.current?.abort();
    const controller = new AbortController();
    proxyAbortRef.current = controller;

    let active = true;

    fetchHtmlWithProxies(currentUrl, null, controller.signal)
      .then((rawHtml) => {
        if (!active || controller.signal.aborted) return;
        const sanitized = buildSanitizedProxyDocument(rawHtml, currentUrl);
        setProxyResult({ key: activeProxyKey, html: sanitized, error: '' });
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError') return;
        setProxyResult({
          key: activeProxyKey,
          html: '',
          error: err.message || 'Could not load this website in Proxy mode.'
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [activeProxyKey, currentUrl]);

  const navigateToUrl = useCallback((rawTarget) => {
    setUrlError('');
    try {
      const safeUrl = normalizeWebsiteUrl(rawTarget);
      setUrlInput(safeUrl);
      const truncated = historyIndex >= 0 ? historyStack.slice(0, historyIndex + 1) : [];
      if (truncated[truncated.length - 1] === safeUrl) {
        setReloadKey((k) => k + 1);
        return;
      }
      const next = [...truncated, safeUrl];
      setHistoryStack(next);
      setHistoryIndex(next.length - 1);
    } catch (err) {
      setUrlError(err.message || 'Please enter a valid website URL.');
    }
  }, [historyIndex, historyStack]);

  const handleSubmitUrl = (e) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    navigateToUrl(urlInput);
  };

  const handleBack = () => {
    if (!canGoBack) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setUrlInput(historyStack[nextIdx]);
    setUrlError('');
  };

  const handleForward = () => {
    if (!canGoForward) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setUrlInput(historyStack[nextIdx]);
    setUrlError('');
  };

  const handleReload = () => {
    if (!currentUrl) return;
    setUrlError('');
    setReloadKey((k) => k + 1);
  };

  // Intercept link clicks inside the sanitized Proxy iframe so browsing updates history
  const handleProxyIframeLoad = useCallback(() => {
    const doc = proxyIframeRef.current?.contentDocument;
    if (!doc) return;

    const handleLinkClick = (e) => {
      const anchor = e.target?.closest?.('a[href]');
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#')) return;
      e.preventDefault();
      const resolved = resolveUrl(rawHref, currentUrl);
      if (resolved) {
        navigateToUrl(resolved);
      }
    };

    doc.addEventListener('click', handleLinkClick);
  }, [currentUrl, navigateToUrl]);

  // Capture a 1080x2400 FHD PNG Blob of the 20:9 mobile viewport
  const captureMobilePng = useCallback(async () => {
    if (!currentUrl) {
      throw new Error('Load a website first before taking a snapshot.');
    }

    // In Proxy mode without an active display capture stream, try zero-prompt 3x DOM rendering first
    if (viewMode === 'proxy' && !isCaptureStreamLive(captureStreamRef.current) && proxyIframeRef.current) {
      try {
        return await captureProxyIframeToFhdPng(proxyIframeRef.current);
      } catch (proxyErr) {
        console.warn('Direct proxy DOM capture fell back to live capture:', proxyErr);
      }
    }

    const { blob, stream } = await captureViewportFromDisplayStream(
      viewportScreenRef.current,
      captureStreamRef.current
    );

    if (captureStreamRef.current !== stream) {
      captureStreamRef.current = stream;
      setIsStreamActive(true);
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener('ended', () => {
          if (captureStreamRef.current === stream) {
            captureStreamRef.current = null;
            setIsStreamActive(false);
          }
        }, { once: true });
      }
    }

    return blob;
  }, [currentUrl, viewMode]);

  const recordSnapshot = useCallback((blob, filename) => {
    const url = URL.createObjectURL(blob);
    const file = new File([blob], filename, { type: 'image/png' });
    setLastSnapshot({ url, blob, file, filename, size: blob.size });
  }, []);

  const handleSnapshot = async () => {
    if (isCapturing || !currentUrl) return;
    setIsCapturing(true);
    try {
      const blob = await captureMobilePng();
      const filename = buildScreenshotFilename(currentUrl);
      recordSnapshot(blob, filename);
      downloadBlob(blob, filename, { categoryLabel: 'Mobile Screenshot (FHD)' });
      playDing();
      showStatus(`Saved ${filename} (${FHD_WIDTH}x${FHD_HEIGHT} PNG)`, 'success');
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        showStatus('Screen capture permission was cancelled.', 'error');
      } else {
        showStatus(err?.message || 'Failed to capture screenshot.', 'error');
      }
    } finally {
      setIsCapturing(false);
    }
  };

  const handleCopyToClipboard = async () => {
    if (isCapturing || !currentUrl) return;
    setIsCapturing(true);
    try {
      const blob = await captureMobilePng();
      const filename = buildScreenshotFilename(currentUrl);
      recordSnapshot(blob, filename);
      const copied = await copyBlobToClipboard(blob, filename, { categoryLabel: 'Mobile Screenshot (FHD)' });
      if (copied) {
        setCopiedSuccess(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopiedSuccess(false), 2200);
        playDing();
        showStatus(`Copied ${FHD_WIDTH}x${FHD_HEIGHT} FHD PNG to clipboard.`, 'success');
      } else {
        showStatus('Clipboard image copy is blocked in this browser. Use Snapshot to save PNG.', 'error');
      }
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        showStatus('Screen capture permission was cancelled.', 'error');
      } else {
        showStatus(err?.message || 'Failed to copy screenshot.', 'error');
      }
    } finally {
      setIsCapturing(false);
    }
  };

  const scaledWidth = Math.round(MOBILE_LOGICAL_WIDTH * previewScale);
  const scaledHeight = Math.round(MOBILE_LOGICAL_HEIGHT * previewScale);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '2.5rem' }}>
      <div className="page-header">
        <DevicePhoneMobileIcon style={{ width: 32, height: 32, fill: 'url(#accent-grad)' }} />
        <h1>Mobile Screenshots</h1>
      </div>
      <p style={{ marginBottom: '1.25rem' }}>
        Browse any website in a 20:9 mobile viewport and save or copy crisp FHD ({FHD_WIDTH} x {FHD_HEIGHT}) PNG screenshots.
      </p>

      {/* URL Bar & Mode Switcher */}
      <div className="glass-panel" style={{ padding: '1rem 1.25rem', marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <form onSubmit={handleSubmitUrl} style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 280px', display: 'flex', alignItems: 'center' }}>
            <GlobeAltIcon style={{ position: 'absolute', left: '12px', width: 18, height: 18, color: 'var(--accent-color)', pointerEvents: 'none' }} />
            <input
              type="text"
              aria-label="Website URL"
              className="input-field"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste a website URL (e.g. https://en.m.wikipedia.org)..."
              style={{ width: '100%', paddingLeft: '38px' }}
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ padding: '0.6rem 1.25rem' }}>
            Load Site
          </button>

          {/* View Mode Toggle */}
          <div
            role="group"
            aria-label="Preview render mode"
            style={{
              display: 'inline-flex',
              background: 'var(--bg-primary)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius-sm)',
              padding: '3px',
              gap: '3px'
            }}
          >
            <button
              type="button"
              onClick={() => {
                setViewMode('live');
                setUrlError('');
              }}
              className={`btn ${viewMode === 'live' ? 'btn-primary' : ''}`}
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.8rem',
                border: 'none',
                background: viewMode === 'live' ? undefined : 'transparent'
              }}
              aria-pressed={viewMode === 'live'}
            >
              Live View
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('proxy');
                setUrlError('');
              }}
              className={`btn ${viewMode === 'proxy' ? 'btn-primary' : ''}`}
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.8rem',
                border: 'none',
                background: viewMode === 'proxy' ? undefined : 'transparent'
              }}
              aria-pressed={viewMode === 'proxy'}
            >
              Proxy View
            </button>
          </div>
        </form>

        {/* Quick Sample Sites */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          <span>Try a sample:</span>
          {SAMPLE_MOBILE_SITES.map((site) => (
            <button
              key={site.url}
              type="button"
              className="btn"
              onClick={() => navigateToUrl(site.url)}
              style={{
                padding: '0.25rem 0.65rem',
                fontSize: '0.78rem',
                background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)'
              }}
            >
              {site.name}
            </button>
          ))}
        </div>

        {pageError && (
          <div
            role="alert"
            style={{
              padding: '0.65rem 0.9rem',
              borderRadius: 'var(--border-radius-sm)',
              background: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              color: '#fca5a5',
              fontSize: '0.85rem'
            }}
          >
            {pageError}
          </div>
        )}
      </div>

      {/* Main Workspace: 20:9 Mobile Preview + Capture Panel */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: '1.75rem',
          alignItems: 'start'
        }}
      >
        {/* Mobile Device Preview + Below-Preview Navigation Bar */}
        <div
          className="glass-panel"
          style={{
            padding: '1.5rem 1.25rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem'
          }}
        >
          {/* Phone Bezel Frame */}
          <div
            style={{
              padding: '12px',
              borderRadius: '30px',
              background: 'linear-gradient(145deg, #1f242d, #0f1218)',
              border: '2px solid var(--border-color)',
              boxShadow: '0 18px 48px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center'
            }}
          >
            {/* Exact 20:9 Capture Target Viewport */}
            <div
              ref={viewportScreenRef}
              data-testid="mobile-preview-screen"
              style={{
                width: `${scaledWidth}px`,
                height: `${scaledHeight}px`,
                aspectRatio: '9 / 20',
                position: 'relative',
                overflow: 'hidden',
                borderRadius: '20px',
                backgroundColor: '#ffffff',
                border: '1px solid rgba(255, 255, 255, 0.08)'
              }}
            >
              {!currentUrl ? (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    padding: '1.5rem',
                    gap: '0.75rem',
                    background: 'var(--bg-primary)',
                    color: 'var(--text-secondary)'
                  }}
                >
                  <DevicePhoneMobileIcon style={{ width: 48, height: 48, opacity: 0.45, color: 'var(--accent-color)' }} />
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.95rem' }}>
                    20:9 Mobile Viewport
                  </div>
                  <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.5, maxWidth: '240px' }}>
                    Paste a website URL above to browse in mobile view ({MOBILE_LOGICAL_WIDTH} x {MOBILE_LOGICAL_HEIGHT} CSS px, exports at {FHD_WIDTH} x {FHD_HEIGHT} FHD).
                  </p>
                </div>
              ) : (
                <div
                  style={{
                    width: `${MOBILE_LOGICAL_WIDTH}px`,
                    height: `${MOBILE_LOGICAL_HEIGHT}px`,
                    transform: `scale(${previewScale})`,
                    transformOrigin: 'top left',
                    backgroundColor: '#ffffff'
                  }}
                >
                  {viewMode === 'live' ? (
                    <iframe
                      key={`live-${reloadKey}`}
                      ref={(el) => {
                        if (el) el.credentialless = true;
                      }}
                      src={currentUrl}
                      title="Mobile website live preview"
                      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
                      referrerPolicy="no-referrer"
                      style={{
                        width: `${MOBILE_LOGICAL_WIDTH}px`,
                        height: `${MOBILE_LOGICAL_HEIGHT}px`,
                        border: 'none',
                        display: 'block',
                        backgroundColor: '#ffffff',
                        colorScheme: 'light'
                      }}
                    />
                  ) : (
                    <iframe
                      key={`proxy-${reloadKey}`}
                      ref={proxyIframeRef}
                      srcDoc={proxyHtml}
                      title="Mobile website proxy preview"
                      sandbox="allow-same-origin"
                      referrerPolicy="no-referrer"
                      onLoad={handleProxyIframeLoad}
                      style={{
                        width: `${MOBILE_LOGICAL_WIDTH}px`,
                        height: `${MOBILE_LOGICAL_HEIGHT}px`,
                        border: 'none',
                        display: 'block',
                        backgroundColor: '#ffffff',
                        colorScheme: 'light'
                      }}
                    />
                  )}
                </div>
              )}

              {isLoadingPage && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(10, 12, 18, 0.72)',
                    backdropFilter: 'blur(4px)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.65rem',
                    color: '#ffffff',
                    fontSize: '0.85rem'
                  }}
                >
                  <div className="loader" style={{ width: 24, height: 24 }} />
                  <span>Loading mobile page...</span>
                </div>
              )}
            </div>
          </div>

          {/* Back / Reload / Forward Bar Below Preview */}
          <div
            role="toolbar"
            aria-label="Mobile browser navigation"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              flexWrap: 'wrap',
              width: '100%',
              maxWidth: `${Math.max(scaledWidth + 24, 300)}px`
            }}
          >
            <button
              type="button"
              className="btn"
              onClick={handleBack}
              disabled={!canGoBack}
              aria-label="Back"
              title="Go Back"
              style={{
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.35rem',
                padding: '0.5rem 0.85rem',
                background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)',
                opacity: canGoBack ? 1 : 0.45
              }}
            >
              <ArrowLeftIcon style={{ width: 16, height: 16 }} />
              <span>Back</span>
            </button>

            <button
              type="button"
              className="btn"
              onClick={handleReload}
              disabled={!currentUrl || isLoadingPage}
              aria-label="Reload"
              title="Reload Page"
              style={{
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.35rem',
                padding: '0.5rem 0.85rem',
                background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)',
                opacity: currentUrl && !isLoadingPage ? 1 : 0.45
              }}
            >
              <ArrowPathIcon style={{ width: 16, height: 16 }} />
              <span>Reload</span>
            </button>

            <button
              type="button"
              className="btn"
              onClick={handleForward}
              disabled={!canGoForward}
              aria-label="Forward"
              title="Go Forward"
              style={{
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.35rem',
                padding: '0.5rem 0.85rem',
                background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)',
                opacity: canGoForward ? 1 : 0.45
              }}
            >
              <span>Forward</span>
              <ArrowRightIcon style={{ width: 16, height: 16 }} />
            </button>
          </div>

          {currentUrl && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                fontSize: '0.78rem',
                color: 'var(--text-secondary)',
                maxWidth: '100%'
              }}
            >
              {historyStack.length > 1 && (
                <span>
                  Page {historyIndex + 1} of {historyStack.length}
                </span>
              )}
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: 'var(--accent-color)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  textDecoration: 'none'
                }}
              >
                <span>Open original site</span>
                <ArrowTopRightOnSquareIcon style={{ width: 13, height: 13 }} />
              </a>
            </div>
          )}
        </div>

        {/* Right Side: Snapshot Controls & Last Captured Screenshot */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <h2 style={{ margin: '0 0 0.25rem 0', fontSize: '1.1rem' }}>Capture Controls</h2>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                20:9 Portrait Aspect Ratio · {FHD_WIDTH} × {FHD_HEIGHT} FHD PNG
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSnapshot}
                disabled={!currentUrl || isCapturing}
                style={{
                  padding: '0.75rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  fontSize: '0.95rem',
                  opacity: currentUrl && !isCapturing ? 1 : 0.5
                }}
              >
                <CameraIcon style={{ width: 19, height: 19 }} />
                <span>{isCapturing ? 'Capturing FHD PNG...' : 'Snapshot (Save PNG)'}</span>
              </button>

              <button
                type="button"
                className="btn"
                onClick={handleCopyToClipboard}
                disabled={!currentUrl || isCapturing}
                style={{
                  padding: '0.7rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  fontSize: '0.92rem',
                  background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-color)',
                  opacity: currentUrl && !isCapturing ? 1 : 0.5
                }}
              >
                {copiedSuccess ? (
                  <>
                    <CheckIcon style={{ width: 18, height: 18, color: 'var(--success-color, #10b981)' }} />
                    <span>Copied to Clipboard</span>
                  </>
                ) : (
                  <>
                    <ClipboardDocumentIcon style={{ width: 18, height: 18 }} />
                    <span>Copy to Clipboard</span>
                  </>
                )}
              </button>
            </div>

            {statusMessage && (
              <div
                role="status"
                aria-live="polite"
                style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: 'var(--border-radius-sm)',
                  fontSize: '0.82rem',
                  background: statusMessage.type === 'error' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                  border: `1px solid ${statusMessage.type === 'error' ? 'rgba(239, 68, 68, 0.4)' : 'rgba(16, 185, 129, 0.4)'}`,
                  color: statusMessage.type === 'error' ? '#fca5a5' : '#6ee7b7'
                }}
              >
                {statusMessage.text}
              </div>
            )}

            {isStreamActive && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  padding: '0.6rem 0.8rem',
                  borderRadius: 'var(--border-radius-sm)',
                  background: 'rgba(64, 224, 208, 0.08)',
                  border: '1px solid rgba(64, 224, 208, 0.35)',
                  fontSize: '0.8rem'
                }}
              >
                <span style={{ color: 'var(--accent-color)' }}>Instant tab capture connected</span>
                <button
                  type="button"
                  className="btn"
                  onClick={handleStopCaptureStream}
                  style={{
                    padding: '0.25rem 0.6rem',
                    fontSize: '0.76rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    background: 'var(--bg-tertiary)',
                    border: '1px solid var(--border-color)'
                  }}
                >
                  <StopCircleIcon style={{ width: 14, height: 14 }} />
                  <span>Stop</span>
                </button>
              </div>
            )}

            <div
              style={{
                padding: '0.75rem 0.9rem',
                borderRadius: 'var(--border-radius-sm)',
                background: 'var(--bg-primary)',
                border: '1px solid var(--border-color)',
                fontSize: '0.8rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.5
              }}
            >
              <strong style={{ color: 'var(--text-primary)', display: 'block', marginBottom: '0.25rem' }}>
                Live View vs. Proxy View
              </strong>
              Use <strong>Live View</strong> for full interactive websites. If a site blocks iframe embedding (shows a refused-to-connect screen), switch to <strong>Proxy View</strong> to browse links with full Back and Forward history and direct capture.
            </div>
          </div>

          {/* Last Captured Screenshot Card */}
          {lastSnapshot && (
            <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <h3 style={{ margin: 0, fontSize: '0.98rem' }}>Latest Snapshot</h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {FHD_WIDTH} × {FHD_HEIGHT} · {formatBytes(lastSnapshot.size)}
                </span>
              </div>

              <div
                style={{
                  background: 'var(--bg-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-sm)',
                  padding: '0.75rem',
                  display: 'flex',
                  justifyContent: 'center'
                }}
              >
                <img
                  src={lastSnapshot.url}
                  alt={lastSnapshot.filename}
                  style={{
                    maxHeight: '260px',
                    width: 'auto',
                    borderRadius: '10px',
                    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.4)'
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => downloadBlob(lastSnapshot.blob, lastSnapshot.filename, { skipHistory: true })}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.82rem',
                    padding: '0.45rem 0.8rem',
                    background: 'var(--bg-tertiary)',
                    border: '1px solid var(--border-color)'
                  }}
                >
                  <ArrowDownTrayIcon style={{ width: 15, height: 15 }} />
                  <span>Save Again</span>
                </button>

                <SendToDropdown
                  file={lastSnapshot.file}
                  imageUrl={lastSnapshot.url}
                  mediaType="image"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
