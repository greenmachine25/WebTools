import { describe, it, expect } from 'vitest';
import {
  MOBILE_LOGICAL_WIDTH,
  MOBILE_LOGICAL_HEIGHT,
  FHD_WIDTH,
  FHD_HEIGHT,
  normalizeWebsiteUrl,
  buildScreenshotFilename,
  buildSanitizedProxyDocument,
  computeCropRegion
} from './mobileScreenshotUtils';

describe('mobileScreenshotUtils', () => {
  it('uses an exact 20:9 portrait aspect ratio and 1080x2400 FHD output', () => {
    expect(MOBILE_LOGICAL_WIDTH / MOBILE_LOGICAL_HEIGHT).toBeCloseTo(9 / 20, 6);
    expect(FHD_WIDTH).toBe(1080);
    expect(FHD_HEIGHT).toBe(2400);
    expect(FHD_WIDTH / FHD_HEIGHT).toBeCloseTo(9 / 20, 6);
  });

  it('normalizes valid website URLs and blocks unsafe/private URLs', () => {
    expect(normalizeWebsiteUrl('example.com')).toBe('https://example.com/');
    expect(normalizeWebsiteUrl('  https://en.m.wikipedia.org/wiki/Web  ')).toBe('https://en.m.wikipedia.org/wiki/Web');

    expect(() => normalizeWebsiteUrl('')).toThrow();
    expect(() => normalizeWebsiteUrl('http://localhost:3000')).toThrow();
    expect(() => normalizeWebsiteUrl('http://127.0.0.1/test')).toThrow();
    expect(() => normalizeWebsiteUrl('javascript:alert(1)')).toThrow();
  });

  it('builds a clean PNG filename from hostname and timestamp', () => {
    const fixedDate = new Date(2026, 11, 31, 9, 5, 7);
    expect(buildScreenshotFilename('https://www.example.com/path', fixedDate)).toBe(
      'mobile-screenshot-example.com-20261231-090507.png'
    );
  });

  it('sanitizes remote HTML for Proxy View and injects base and viewport tags', () => {
    const dirtyHtml = `
      <html>
        <head>
          <meta http-equiv="refresh" content="0;url=https://evil.example">
          <script>alert("xss")</script>
          <title>Sample Page</title>
        </head>
        <body onload="alert(1)">
          <a href="javascript:alert(2)" onclick="alert(3)">Bad Link</a>
          <a href="/about">Good Link</a>
        </body>
      </html>
    `;

    const safeDoc = buildSanitizedProxyDocument(dirtyHtml, 'https://example.com/home');
    expect(safeDoc).not.toMatch(/<script/i);
    expect(safeDoc).not.toMatch(/onload=/i);
    expect(safeDoc).not.toMatch(/onclick=/i);
    expect(safeDoc).not.toMatch(/javascript:/i);
    expect(safeDoc).not.toMatch(/http-equiv="refresh"/i);
    expect(safeDoc).toContain('<base href="https://example.com/home">');
    expect(safeDoc).toContain('name="viewport"');
    expect(safeDoc).toContain('href="/about"');
  });

  it('computes and clamps crop coordinates proportionally to capture resolution', () => {
    const region = computeCropRegion(
      { left: 100, top: 50, width: 270, height: 600 },
      2880,
      1800,
      1440,
      900
    );
    expect(region).toEqual({ sx: 200, sy: 100, sw: 540, sh: 1200 });

    // Clamps out-of-bounds rects cleanly
    const clamped = computeCropRegion(
      { left: -20, top: -10, width: 2000, height: 2000 },
      1000,
      800,
      1000,
      800
    );
    expect(clamped).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 800 });
  });
});
