import { validateExternalUrl } from '../AssetExtractor/webScraper';

// Portrait 20:9 mobile viewport (360 x 800 logical CSS px, 3x density = 1080 x 2400 FHD+)
export const MOBILE_LOGICAL_WIDTH = 360;
export const MOBILE_LOGICAL_HEIGHT = 800;
export const FHD_WIDTH = 1080;
export const FHD_HEIGHT = 2400;

export const SAMPLE_MOBILE_SITES = [
  { name: 'Wikipedia', url: 'https://en.m.wikipedia.org/wiki/Smartphone' },
  { name: 'Example.com', url: 'https://example.com' },
  { name: 'MDN Web Docs', url: 'https://developer.mozilla.org/' },
  { name: 'Hacker News', url: 'https://news.ycombinator.com/' }
];

const BLOCKED_PROXY_TAGS = [
  'script',
  'object',
  'embed',
  'applet',
  'base',
  'meta[http-equiv="refresh" i]',
  'meta[http-equiv="content-security-policy" i]',
  'meta[http-equiv="x-frame-options" i]'
].join(', ');

/**
 * Normalizes and validates a user-entered website URL (SSRF-safe).
 * Prepends https:// when no protocol is provided.
 * @param {string} rawInput
 * @returns {string}
 */
export function normalizeWebsiteUrl(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') {
    throw new Error('Please paste a website URL.');
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Please paste a website URL.');
  }
  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  return validateExternalUrl(withScheme);
}

/**
 * Builds a clean PNG filename for a captured mobile screenshot.
 * @param {string} urlString
 * @param {Date} [now]
 * @returns {string}
 */
export function buildScreenshotFilename(urlString, now = new Date()) {
  let hostPart = 'website';
  try {
    const parsed = new URL(urlString);
    const cleanedHost = parsed.hostname
      .replace(/^www\./i, '')
      .replace(/[^a-zA-Z0-9.-]/g, '_')
      .replace(/^\.+|\.+$/g, '');
    if (cleanedHost) {
      hostPart = cleanedHost.slice(0, 60);
    }
  } catch {
    // Fallback to default hostPart
  }

  const pad = (n) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate())
  ].join('') + '-' + [
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds())
  ].join('');

  return `mobile-screenshot-${hostPart}-${stamp}.png`;
}

/**
 * Sanitizes fetched remote HTML for safe display inside a script-free
 * same-origin iframe (sandbox="allow-same-origin"), preserving styling and links
 * while stripping scripts, inline event handlers, and unsafe URI schemes.
 * @param {string} htmlText
 * @param {string} baseUrl
 * @returns {string}
 */
export function buildSanitizedProxyDocument(htmlText, baseUrl) {
  const safeBase = validateExternalUrl(baseUrl);
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(htmlText || ''), 'text/html');

  // Remove executable elements, conflicting <base>, and refresh/CSP meta tags
  doc.querySelectorAll(BLOCKED_PROXY_TAGS).forEach((el) => el.remove());

  // Strip inline event handlers, srcdoc, and unsafe URI schemes
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      // eslint-disable-next-line no-control-regex
      const compactVal = (attr.value || '').replace(/[\x00-\x20]+/g, '').toLowerCase();
      if (
        name.startsWith('on') ||
        name === 'srcdoc' ||
        ((name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action' || name === 'formaction') &&
          (compactVal.startsWith('javascript:') ||
            compactVal.startsWith('vbscript:') ||
            compactVal.startsWith('data:text/html'))) ||
        (name === 'style' && /expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding/i.test(compactVal))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });

  // Ensure <head> exists and inject <base> and mobile viewport meta at the top
  let head = doc.head;
  if (!head) {
    head = doc.createElement('head');
    doc.documentElement.insertBefore(head, doc.body);
  }

  const baseEl = doc.createElement('base');
  baseEl.setAttribute('href', safeBase);
  head.insertBefore(baseEl, head.firstChild);

  if (!doc.querySelector('meta[name="viewport" i]')) {
    const viewportMeta = doc.createElement('meta');
    viewportMeta.setAttribute('name', 'viewport');
    viewportMeta.setAttribute('content', `width=${MOBILE_LOGICAL_WIDTH}, initial-scale=1.0`);
    head.insertBefore(viewportMeta, baseEl.nextSibling);
  }

  const helperStyle = doc.createElement('style');
  helperStyle.textContent = 'html, body { max-width: 100vw; overflow-x: hidden; }';
  head.appendChild(helperStyle);

  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

/**
 * Computes the source crop rectangle inside a captured tab video frame
 * corresponding to a target DOM element's viewport bounding rect.
 * @param {{ left: number, top: number, width: number, height: number }} viewportRect
 * @param {number} captureWidth
 * @param {number} captureHeight
 * @param {number} windowInnerWidth
 * @param {number} windowInnerHeight
 * @returns {{ sx: number, sy: number, sw: number, sh: number }}
 */
export function computeCropRegion(
  viewportRect,
  captureWidth,
  captureHeight,
  windowInnerWidth,
  windowInnerHeight
) {
  const safeWinW = Math.max(1, Number(windowInnerWidth) || 1);
  const safeWinH = Math.max(1, Number(windowInnerHeight) || 1);
  const scaleX = captureWidth / safeWinW;
  const scaleY = captureHeight / safeWinH;

  const rawSx = Math.round(viewportRect.left * scaleX);
  const rawSy = Math.round(viewportRect.top * scaleY);
  const rawSw = Math.round(viewportRect.width * scaleX);
  const rawSh = Math.round(viewportRect.height * scaleY);

  const sx = Math.max(0, Math.min(captureWidth - 1, rawSx));
  const sy = Math.max(0, Math.min(captureHeight - 1, rawSy));
  const sw = Math.max(1, Math.min(captureWidth - sx, rawSw));
  const sh = Math.max(1, Math.min(captureHeight - sy, rawSh));

  return { sx, sy, sw, sh };
}
