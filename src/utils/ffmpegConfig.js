import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';

const FFMPEG_CORE_CDN_BASE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm';

let cachedLoadConfigPromise = null;

/**
 * Resolves and caches same-origin Blob URLs for @ffmpeg/core from jsDelivr CDN
 * so the 30+ MiB wasm binary stays off Cloudflare Workers Static Assets (25 MiB limit)
 * and is only downloaded once per browser session.
 */
export async function getFfmpegLoadConfig() {
  if (!cachedLoadConfigPromise) {
    cachedLoadConfigPromise = Promise.all([
      toBlobURL(`${FFMPEG_CORE_CDN_BASE}/ffmpeg-core.js`, 'text/javascript'),
      toBlobURL(`${FFMPEG_CORE_CDN_BASE}/ffmpeg-core.wasm`, 'application/wasm'),
    ])
      .then(([coreURL, wasmURL]) => ({ coreURL, wasmURL }))
      .catch((err) => {
        cachedLoadConfigPromise = null;
        throw err;
      });
  }
  return cachedLoadConfigPromise;
}

/**
 * Spawns and initializes an FFmpeg instance with the project standard configuration.
 * @param {FFmpeg} [instance]
 * @returns {Promise<FFmpeg>}
 */
export async function initializeFfmpeg(instance = new FFmpeg()) {
  const config = await getFfmpegLoadConfig();
  await instance.load(config);
  return instance;
}
