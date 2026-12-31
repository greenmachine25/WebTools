import { describe, it, expect } from 'vitest';
import { validateExternalUrl, resolveUrl, sanitizeSvgMarkup } from './webScraper';

describe('webScraper SSRF and SVG sanitization', () => {
  it('blocks loopback, private, link-local, CGNAT, and IPv4-mapped IPv6 URLs', () => {
    const blocked = [
      'http://localhost:8080/secret',
      'http://sub.localhost/a',
      'http://127.0.0.1/admin',
      'http://0.1.2.3/',
      'http://10.0.0.1/',
      'http://172.16.5.1/',
      'http://192.168.1.1/',
      'http://169.254.169.254/latest/meta-data',
      'http://100.64.0.1/',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
      'https://user:pass@example.com/',
      'ftp://example.com/file'
    ];

    for (const url of blocked) {
      expect(() => validateExternalUrl(url)).toThrow();
    }
  });

  it('allows public HTTP/HTTPS URLs and safely resolves relative URLs', () => {
    expect(validateExternalUrl('https://example.com/assets')).toBe('https://example.com/assets');
    expect(resolveUrl('/img/logo.png', 'https://example.com/page')).toBe('https://example.com/img/logo.png');
    expect(resolveUrl('http://127.0.0.1/evil.png', 'https://example.com/')).toBe('');
    expect(resolveUrl('javascript:alert(1)', 'https://example.com/')).toBe('');
    expect(resolveUrl('data:image/svg+xml,<svg/>', 'https://example.com/')).toBe('');
  });

  it('strips scripts, style tags, event handlers, and external refs from SVG markup', () => {
    const dirty = `
      <svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
        <style>body { display: none; }</style>
        <script>alert(2)</script>
        <use href="https://evil.example/sprite.svg#icon" />
        <use href="#local-symbol" />
        <rect width="10" height="10" onclick="alert(3)" style="fill:red;background:url(https://evil.example/x)" />
      </svg>
    `;

    const clean = sanitizeSvgMarkup(dirty);
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/<style/i);
    expect(clean).not.toMatch(/onload/i);
    expect(clean).not.toMatch(/onclick/i);
    expect(clean).not.toMatch(/evil\.example/i);
    expect(clean).toContain('#local-symbol');
    expect(clean).toContain('<rect');
  });
});
