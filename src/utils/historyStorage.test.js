import { describe, it, expect } from 'vitest';
import {
  pruneHistoryItems,
  getLocalDateKey,
  inferFormatBadge,
  inferCategoryLabel
} from './historyStorage';

describe('historyStorage helpers', () => {
  it('enforces max item count and max byte limits while always keeping newest item', () => {
    const items = [
      { id: '1', size: 100 },
      { id: '2', size: 100 },
      { id: '3', size: 100 },
      { id: '4', size: 100 }
    ];

    // Item count cap
    expect(pruneHistoryItems(items, 2, 1000).map(i => i.id)).toEqual(['1', '2']);

    // Byte cap
    expect(pruneHistoryItems(items, 10, 250).map(i => i.id)).toEqual(['1', '2']);

    // Single oversized newest item is still retained
    const oversized = [{ id: 'big', size: 500 }, { id: 'old', size: 50 }];
    expect(pruneHistoryItems(oversized, 10, 200).map(i => i.id)).toEqual(['big']);
  });

  it('formats local date keys and infers badges and labels', () => {
    const ts = new Date(2026, 4, 9, 12, 0, 0).getTime(); // May 9, 2026 local
    expect(getLocalDateKey(ts)).toBe('2026-05-09');
    expect(inferFormatBadge('photo.jpeg', 'image/jpeg')).toBe('JPG');
    expect(inferFormatBadge('clip.mp4', 'video/mp4')).toBe('MP4');
    expect(inferCategoryLabel('nobg-portrait.png', 'image/png')).toBe('Background Removed (PNG)');
    expect(inferCategoryLabel('qrcode-site.png', 'image/png')).toBe('Generated QR Code');
  });
});
