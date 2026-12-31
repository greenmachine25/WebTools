import { describe, it, expect } from 'vitest';
import { hexToHSL, hslToHex, generateScheme } from './colorMath';

describe('colorMath', () => {
  it('converts between HEX and HSL accurately', () => {
    expect(hexToHSL('#FF0000')).toEqual([0, 100, 50]);
    expect(hexToHSL('#00FF00')).toEqual([120, 100, 50]);
    expect(hexToHSL('#0000FF')).toEqual([240, 100, 50]);
    expect(hexToHSL('#FFFFFF')).toEqual([0, 0, 100]);
    expect(hexToHSL('#000000')).toEqual([0, 0, 0]);

    expect(hslToHex(0, 100, 50)).toBe('#FF0000');
    expect(hslToHex(120, 100, 50)).toBe('#00FF00');
    expect(hslToHex(240, 100, 50)).toBe('#0000FF');
  });

  it('generates 5-color harmony scheme', () => {
    const scheme = generateScheme('#FF0000');
    expect(scheme).toHaveLength(5);
    expect(scheme[0]).toEqual({ label: 'Complementary', hex: '#00FFFF' });
    expect(generateScheme('')).toEqual([]);
  });
});
