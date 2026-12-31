import { describe, it, expect } from 'vitest';
import {
  extractYouTubeVideoId,
  formatDuration,
  parseTimestampToSeconds,
  sanitizeFilename
} from './youtubeService';

describe('youtubeService pure helpers', () => {
  it('extracts valid 11-char YouTube video IDs from common URL formats', () => {
    expect(extractYouTubeVideoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/WhWc3b3KhnY')).toBe('WhWc3b3KhnY');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/4czjS9h4Fpg')).toBe('4czjS9h4Fpg');
    expect(extractYouTubeVideoId('https://example.com/not-youtube')).toBeNull();
    expect(extractYouTubeVideoId('')).toBeNull();
  });

  it('formats and parses timestamps cleanly', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(125)).toBe('2:05');
    expect(formatDuration(3661)).toBe('1:01:01');

    expect(parseTimestampToSeconds('45')).toBe(45);
    expect(parseTimestampToSeconds('2:05')).toBe(125);
    expect(parseTimestampToSeconds('1:01:01')).toBe(3661);
    expect(parseTimestampToSeconds('bad')).toBeNull();
  });

  it('sanitizes titles into safe filenames', () => {
    expect(sanitizeFilename('My <Cool> Video: 1080p?')).toBe('My_Cool_Video_1080p');
    expect(sanitizeFilename('')).toBe('youtube_video');
  });
});
