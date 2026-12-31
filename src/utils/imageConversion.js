/**
 * Utilities for image conversions, canvas rasterization, and file downloads.
 */
import { downloadBlob } from './downloadUtils';
export { downloadBlob };

/**
 * Hardware-accelerated image encoding via createImageBitmap + OffscreenCanvas when available,
 * with automatic fallback to standard HTMLImageElement + Canvas for SVGs and older browsers.
 */
async function encodeImageBlob(sourceBlob, mimeType, quality) {
  const isSvg = sourceBlob?.type === 'image/svg+xml';

  if (
    !isSvg &&
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas !== 'undefined'
  ) {
    try {
      const bitmap = await createImageBitmap(sourceBlob);
      try {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0);
          return await canvas.convertToBlob({ type: mimeType, quality });
        }
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to standard DOM canvas path
    }
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(sourceBlob);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((outBlob) => {
          URL.revokeObjectURL(url);
          if (outBlob) resolve(outBlob);
          else reject(new Error('Failed to create image blob'));
        }, mimeType, quality);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The file is not a valid or readable image.'));
    };
    img.src = url;
  });
}

/**
 * Converts any image blob into a PNG blob via OffscreenCanvas / HTML5 canvas.
 * @param {Blob} blob
 * @returns {Promise<Blob>}
 */
export async function convertBlobToPng(blob) {
  try {
    return await encodeImageBlob(blob, 'image/png');
  } catch {
    return blob;
  }
}

/**
 * Converts an image file to the requested format (e.g. 'png', 'jpeg', 'webp') and triggers a download.
 * @param {File|Blob} file
 * @param {string} format e.g. 'png', 'jpeg', 'webp'
 * @param {string} [customFileName]
 * @returns {Promise<void>}
 */
export async function convertImageAndDownload(file, format = 'png', customFileName) {
  const mimeType = format === 'jpg' ? 'image/jpeg' : `image/${format}`;
  const quality = mimeType === 'image/jpeg' || mimeType === 'image/webp' ? 0.92 : undefined;
  const blob = await encodeImageBlob(file, mimeType, quality);
  const baseName = customFileName
    ? customFileName.replace(/\.[^/.]+$/, '')
    : (file.name ? file.name.replace(/\.[^/.]+$/, '') : 'converted');
  const finalName = `${baseName}.${format === 'jpeg' ? 'jpg' : format}`;
  downloadBlob(blob, finalName);
}
