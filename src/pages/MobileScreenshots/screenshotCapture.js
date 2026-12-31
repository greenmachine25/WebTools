import { toCanvas } from 'html-to-image';
import {
  FHD_WIDTH,
  FHD_HEIGHT,
  MOBILE_LOGICAL_WIDTH,
  MOBILE_LOGICAL_HEIGHT,
  computeCropRegion
} from './mobileScreenshotUtils';

const croppedTracks = new WeakSet();

function waitForAnimationFrames(count = 2) {
  return new Promise((resolve) => {
    let remaining = count;
    const step = () => {
      remaining -= 1;
      if (remaining <= 0) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode screenshot as PNG.'));
    }, 'image/png');
  });
}

/**
 * Checks whether a MediaStream still has a live video track.
 * @param {MediaStream|null} stream
 * @returns {boolean}
 */
export function isCaptureStreamLive(stream) {
  if (!stream) return false;
  const track = stream.getVideoTracks?.()[0];
  return Boolean(track && track.readyState === 'live');
}

/**
 * Stops all tracks on a MediaStream safely.
 * @param {MediaStream|null} stream
 */
export function stopCaptureStream(stream) {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => track.stop());
  } catch {
    // ignore cleanup errors
  }
}

/**
 * Captures the 20:9 mobile preview element via the browser's Screen Capture API
 * (preferring the current tab and Region Capture CropTarget when supported)
 * and outputs an exact 1080x2400 FHD PNG Blob.
 *
 * @param {HTMLElement} viewportEl
 * @param {MediaStream|null} existingStream
 * @returns {Promise<{ blob: Blob, stream: MediaStream }>}
 */
export async function captureViewportFromDisplayStream(viewportEl, existingStream = null) {
  if (!viewportEl) {
    throw new Error('Mobile preview viewport is not ready yet.');
  }
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Your browser does not support screen capture. Switch to Proxy mode for direct capture.');
  }

  let stream = isCaptureStreamLive(existingStream) ? existingStream : null;
  let newlyCreated = false;

  if (!stream) {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        displaySurface: 'browser',
        width: { ideal: 3840 },
        height: { ideal: 2160 },
        frameRate: { ideal: 30 }
      },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      surfaceSwitching: 'exclude'
    });
    newlyCreated = true;
  }

  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack) {
    stopCaptureStream(stream);
    throw new Error('No video track was provided by screen capture.');
  }

  let isRegionCropped = croppedTracks.has(videoTrack);

  // Use Chromium Region Capture API when available to crop cleanly to the phone screen
  if (
    !isRegionCropped &&
    typeof window !== 'undefined' &&
    window.CropTarget?.fromElement &&
    typeof videoTrack.cropTo === 'function'
  ) {
    try {
      const cropTarget = await window.CropTarget.fromElement(viewportEl);
      await videoTrack.cropTo(cropTarget);
      croppedTracks.add(videoTrack);
      isRegionCropped = true;
    } catch {
      // Fall back cleanly to bounding-rect cropping if user picked another surface or cropTo is unsupported
      isRegionCropped = false;
    }
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for capture frame.')), 5000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Failed to read captured video frame.'));
      };
    });

    await video.play();
    // Wait briefly after a fresh stream or cropTo call so the first frame is crisp and cropped
    if (newlyCreated) {
      await new Promise((r) => setTimeout(r, 140));
    }
    await waitForAnimationFrames(2);

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) {
      throw new Error('Captured video frame was empty.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = FHD_WIDTH;
    canvas.height = FHD_HEIGHT;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, FHD_WIDTH, FHD_HEIGHT);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (isRegionCropped) {
      ctx.drawImage(video, 0, 0, vw, vh, 0, 0, FHD_WIDTH, FHD_HEIGHT);
    } else {
      const rect = viewportEl.getBoundingClientRect();
      const { sx, sy, sw, sh } = computeCropRegion(
        rect,
        vw,
        vh,
        window.innerWidth,
        window.innerHeight
      );
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, FHD_WIDTH, FHD_HEIGHT);
    }

    const blob = await canvasToPngBlob(canvas);
    return { blob, stream };
  } catch (err) {
    if (newlyCreated) {
      stopCaptureStream(stream);
    }
    throw err;
  } finally {
    video.pause();
    video.srcObject = null;
  }
}

/**
 * Renders the currently visible 20:9 slice of a same-origin sanitized Proxy Mode iframe
 * directly to a native 3x FHD (1080x2400) PNG Blob without any browser capture prompt.
 *
 * @param {HTMLIFrameElement} iframeEl
 * @returns {Promise<Blob>}
 */
export async function captureProxyIframeToFhdPng(iframeEl) {
  const doc = iframeEl?.contentDocument;
  const win = iframeEl?.contentWindow;
  if (!doc || !win || !doc.documentElement) {
    throw new Error('Proxy preview document is not ready yet.');
  }

  const scrollX = win.scrollX || doc.documentElement.scrollLeft || 0;
  const scrollY = win.scrollY || doc.documentElement.scrollTop || 0;
  const pixelRatio = FHD_WIDTH / MOBILE_LOGICAL_WIDTH; // 3x

  const fullCanvas = await toCanvas(doc.documentElement, {
    width: MOBILE_LOGICAL_WIDTH,
    height: Math.max(MOBILE_LOGICAL_HEIGHT, Math.ceil(scrollY + MOBILE_LOGICAL_HEIGHT)),
    pixelRatio,
    backgroundColor: '#ffffff',
    cacheBust: false,
    skipFonts: true
  });

  const outCanvas = document.createElement('canvas');
  outCanvas.width = FHD_WIDTH;
  outCanvas.height = FHD_HEIGHT;
  const ctx = outCanvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, FHD_WIDTH, FHD_HEIGHT);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const sx = Math.max(0, Math.round(scrollX * pixelRatio));
  const sy = Math.max(0, Math.round(scrollY * pixelRatio));
  const sw = Math.min(FHD_WIDTH, Math.max(1, fullCanvas.width - sx));
  const sh = Math.min(FHD_HEIGHT, Math.max(1, fullCanvas.height - sy));

  ctx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvasToPngBlob(outCanvas);
}
