import { describe, expect, it } from 'vitest';
import { BLACK, contrast, INK, onColor, WHITE } from './color';

describe('text on a subject colour', () => {
  it('keeps the four subject colours as designed', () => {
    expect(['#FF7A45', '#FFC83D', '#0F6B5C', '#5B3DF5'].map(onColor)).toEqual([
      INK,
      INK,
      WHITE,
      WHITE,
    ]);
  });

  it('falls back to black where neither ink nor white reaches 4.5', () => {
    const awkward = '#757a7e';
    expect(Math.max(contrast(awkward, INK), contrast(awkward, WHITE))).toBeLessThan(4.5);
    expect(onColor(awkward)).toBe(BLACK);
  });

  it('is readable on every colour', () => {
    const steps = Array.from({ length: 18 }, (_, i) => (i * 15).toString(16).padStart(2, '0'));
    let worst = Infinity;
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const color = `#${r}${g}${b}`;
          worst = Math.min(worst, contrast(color, onColor(color)));
        }
      }
    }
    expect(worst).toBeGreaterThanOrEqual(4.5);
  });
});
