import { FFmpeg } from '@ffmpeg/ffmpeg';

const FFMPEG_ST_CDN_BASE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm';
const FFMPEG_MT_CDN_BASE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@0.12.6/dist/esm';
const FFMPEG_CACHE_NAME = 'webtools-ffmpeg-core-v1';

let cachedLoadConfigPromise = null;
let activeMode = 'single-thread';

/**
 * Checks whether the current browser environment supports multi-threaded WebAssembly
 * (requires SharedArrayBuffer + Cross-Origin Isolation + >1 logical CPU core).
 */
export function isFfmpegMultiThreadedSupported() {
  return (
    typeof SharedArrayBuffer !== 'undefined' &&
    typeof globalThis.crossOriginIsolated !== 'undefined' &&
    globalThis.crossOriginIsolated === true &&
    (typeof navigator === 'undefined' || (navigator.hardwareConcurrency || 1) > 1)
  );
}

/**
 * Returns the active FFmpeg threading mode ('multi-thread' or 'single-thread').
 */
export function getFfmpegMode() {
  return activeMode;
}

/**
 * Fetches an asset with persistent Cache API storage for offline use and returns a same-origin Blob URL.
 */
async function fetchCachedBlobURL(url, mimeType) {
  let response = null;

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(FFMPEG_CACHE_NAME);
      response = await cache.match(url);
      if (!response) {
        const networkResponse = await fetch(url, { mode: 'cors' });
        if (!networkResponse.ok) {
          throw new Error(`Failed to fetch ${url} (${networkResponse.status})`);
        }
        cache.put(url, networkResponse.clone()).catch(() => {
          // Ignore storage quota errors in private browsing
        });
        response = networkResponse;
      }
    } catch {
      response = null;
    }
  }

  if (!response) {
    const networkResponse = await fetch(url, { mode: 'cors' });
    if (!networkResponse.ok) {
      throw new Error(`Failed to fetch ${url} (${networkResponse.status})`);
    }
    response = networkResponse;
  }

  const buffer = await response.arrayBuffer();
  return URL.createObjectURL(new Blob([buffer], { type: mimeType }));
}

async function resolveCoreConfig(useMultiThread) {
  if (useMultiThread) {
    const [coreURL, wasmURL, workerURL] = await Promise.all([
      fetchCachedBlobURL(`${FFMPEG_MT_CDN_BASE}/ffmpeg-core.js`, 'text/javascript'),
      fetchCachedBlobURL(`${FFMPEG_MT_CDN_BASE}/ffmpeg-core.wasm`, 'application/wasm'),
      fetchCachedBlobURL(`${FFMPEG_MT_CDN_BASE}/ffmpeg-core.worker.js`, 'text/javascript'),
    ]);
    activeMode = 'multi-thread';
    return { coreURL, wasmURL, workerURL };
  }

  const [coreURL, wasmURL] = await Promise.all([
    fetchCachedBlobURL(`${FFMPEG_ST_CDN_BASE}/ffmpeg-core.js`, 'text/javascript'),
    fetchCachedBlobURL(`${FFMPEG_ST_CDN_BASE}/ffmpeg-core.wasm`, 'application/wasm'),
  ]);
  activeMode = 'single-thread';
  return { coreURL, wasmURL };
}

/**
 * Resolves and caches same-origin Blob URLs for @ffmpeg/core-mt (when SharedArrayBuffer
 * is available) or @ffmpeg/core, backed by Cache API for full offline support.
 */
export async function getFfmpegLoadConfig({ forceSingleThread = false } = {}) {
  const preferMt = !forceSingleThread && isFfmpegMultiThreadedSupported();

  if (forceSingleThread) {
    cachedLoadConfigPromise = null;
  }

  if (!cachedLoadConfigPromise) {
    cachedLoadConfigPromise = resolveCoreConfig(preferMt).catch((err) => {
      cachedLoadConfigPromise = null;
      if (preferMt) {
        console.warn('[WebTools FFmpeg] Multi-threaded core unavailable, falling back to single-thread:', err);
        cachedLoadConfigPromise = resolveCoreConfig(false).catch((fallbackErr) => {
          cachedLoadConfigPromise = null;
          throw fallbackErr;
        });
        return cachedLoadConfigPromise;
      }
      throw err;
    });
  }
  return cachedLoadConfigPromise;
}

/**
 * Spawns and initializes an FFmpeg instance with multi-thread auto-detection and safe fallback.
 * @param {FFmpeg} [instance]
 * @returns {Promise<FFmpeg>}
 */
export async function initializeFfmpeg(instance = new FFmpeg()) {
  const config = await getFfmpegLoadConfig();
  try {
    await instance.load(config);
    return instance;
  } catch (err) {
    if (activeMode === 'multi-thread') {
      console.warn('[WebTools FFmpeg] Multi-threaded load failed, retrying with single-thread core:', err);
      const fallbackConfig = await getFfmpegLoadConfig({ forceSingleThread: true });
      await instance.load(fallbackConfig);
      return instance;
    }
    throw err;
  }
}
