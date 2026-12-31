import { describe, it, expect, beforeEach, vi } from 'vitest';
import { downloadUrl } from './downloadUtils';

describe('downloadUrl security allowlist', () => {
  let clickSpy;

  beforeEach(() => {
    vi.restoreAllMocks();
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  it('blocks unsafe URL schemes and active data URIs', () => {
    const blockedUrls = [
      'javascript:alert(1)',
      '  JaVaScRiPt:alert(1)',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'data:text/html,<script>alert(1)</script>',
      'data:image/svg+xml,<svg onload=alert(1)>',
      'data:application/xhtml+xml,<html></html>',
      'data:text/javascript,alert(1)',
      ''
    ];

    for (const url of blockedUrls) {
      downloadUrl(url, 'test.txt', { skipHistory: true });
    }

    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('allows blob, http(s), and safe data URIs with sanitized filenames', () => {
    const createdAnchors = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = origCreate(tag);
      if (tag === 'a') createdAnchors.push(el);
      return el;
    });

    downloadUrl('blob:https://example.com/1234', '../bad:name?.png', { skipHistory: true });
    downloadUrl('data:image/png;base64,iVBORw0KGgo=', 'shape.png', { skipHistory: true });
    downloadUrl('https://example.com/file.mp4', 'video.mp4', { skipHistory: true });

    expect(clickSpy).toHaveBeenCalledTimes(3);
    expect(createdAnchors[0].download).toBe('_bad_name_.png');
    expect(createdAnchors[0].rel).toBe('noopener noreferrer');
    expect(createdAnchors[1].download).toBe('shape.png');
    expect(createdAnchors[2].download).toBe('video.mp4');
  });
});
