import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  safeGetStorage,
  safeSetStorage,
  safeGetJson,
  safeSetJson,
  safeSessionGet,
  safeSessionSet
} from './storage';

describe('storage helpers', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('reads and writes string values with fallbacks', () => {
    expect(safeGetStorage('missing', 'default')).toBe('default');
    expect(safeSetStorage('theme', 'light')).toBe(true);
    expect(safeGetStorage('theme', 'dark')).toBe('light');
  });

  it('parses JSON safely and enforces optional validators', () => {
    expect(safeSetJson('list', ['a', 'b'])).toBe(true);
    expect(safeGetJson('list', [], Array.isArray)).toEqual(['a', 'b']);

    // Valid JSON that fails the validator falls back cleanly
    localStorage.setItem('list', '{"not":"an-array"}');
    expect(safeGetJson('list', ['fallback'], Array.isArray)).toEqual(['fallback']);

    // Corrupted JSON falls back cleanly without throwing
    localStorage.setItem('broken', '{invalid-json');
    expect(safeGetJson('broken', { ok: true })).toEqual({ ok: true });
  });

  it('handles storage exceptions gracefully', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(safeGetStorage('key', 'fallback')).toBe('fallback');
    expect(safeSetStorage('key', 'val')).toBe(false);
    expect(safeGetJson('key', [])).toEqual([]);
    expect(safeSetJson('key', { a: 1 })).toBe(false);
    expect(safeSessionGet('k', '0')).toBe('0');
    expect(safeSessionSet('k', '1')).toBe(false);
  });
});
