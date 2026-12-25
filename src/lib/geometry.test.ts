import { describe, expect, it } from 'vitest';
import { contrast, INK, onColor, WHITE } from './color';
import { summarize, type GradePart } from './grades';
import { arcSpans, followDrag, pointAt, turnOf } from './ring';
import { treemap } from './treemap';

describe('ring', () => {
  it('runs counter-clockwise from 12 o’clock', () => {
    const quarter = pointAt(0.25, 100, 0);
    expect(quarter.x).toBeCloseTo(-100);
    expect(quarter.y).toBeCloseTo(0);
    expect(turnOf(quarter.x, quarter.y)).toBeCloseTo(0.25);
    expect(turnOf(100, 0)).toBeCloseTo(0.75);
  });

  it('does not jump across the seam while dragging', () => {
    const past = followDrag(0.98, 0.03);
    expect(past).toBeCloseTo(1.03);
    expect(followDrag(past, 0.97)).toBeCloseTo(0.97);
    expect(followDrag(0.02, 0.96)).toBeCloseTo(-0.04);
  });

  it('gives each part a length in proportion to its out-of', () => {
    const parts: GradePart[] = [
      { id: 'cw', kind: 'coursework', label: '', outOf: 40, got: 38, enabled: true },
      { id: 'mid', kind: 'midterm', label: '', outOf: 20, got: 15, enabled: false },
      { id: 'final', kind: 'final', label: '', outOf: 40, got: null, enabled: true },
    ];
    const spans = arcSpans(parts, summarize(parts, 80));
    expect(spans.map((s) => s.length)).toEqual([0.5, 0, 0.5]);
    expect(spans[0]!.filled).toBeCloseTo(0.95);
    expect(spans[2]!.needed).toBeCloseTo(26 / 40);
  });
});

describe('treemap', () => {
  const items = [
    { id: 'ch1', value: 20 },
    { id: 'laws', value: 20 },
    { id: 'cmp', value: 12 },
    { id: '3b', value: 8 },
    { id: 'nl', value: 20 },
    { id: 'vr', value: 20 },
  ];

  it('gives areas proportional to marks, inside the box, without overlap', () => {
    for (const [w, h] of [
      [1040, 420],
      [328, 460],
    ] as const) {
      const tiles = treemap(items, w, h);
      expect(tiles).toHaveLength(items.length);
      for (const t of tiles) {
        expect((t.width * t.height) / (w * h)).toBeCloseTo(t.value / 100, 6);
        expect(t.x).toBeGreaterThanOrEqual(-1e-6);
        expect(t.x + t.width).toBeLessThanOrEqual(w + 1e-6);
        expect(t.y + t.height).toBeLessThanOrEqual(h + 1e-6);
      }
      for (const [i, a] of tiles.entries()) {
        for (const b of tiles.slice(i + 1)) {
          const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
          const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
          expect(overlapX > 1e-6 && overlapY > 1e-6).toBe(false);
        }
      }
    }
  });

  it('keeps the given order, starting at the top right', () => {
    const tiles = treemap(items, 1000, 420);
    expect(tiles.map((t) => t.id)).toEqual(items.map((i) => i.id));
    expect(tiles[0]!.x + tiles[0]!.width).toBeCloseTo(1000);
    expect(tiles[0]!.y).toBe(0);
    for (const [i, t] of tiles.entries()) {
      const previous = tiles[i - 1];
      if (!previous) continue;
      // Either further left on the same row, or on a lower row.
      expect(t.y > previous.y || t.x < previous.x).toBe(true);
    }
  });

  it('uses rows that suit the box', () => {
    const rows = (w: number, h: number) => new Set(treemap(items, w, h).map((t) => t.y)).size;
    expect(rows(1120, 460)).toBe(2);
    expect(rows(340, 500)).toBe(3);
  });

  it('leaves out items without marks', () => {
    expect(treemap([{ id: 'x', value: 0 }], 100, 100)).toEqual([]);
  });
});

describe('text colour on a subject colour', () => {
  it('matches the spec table and passes AA', () => {
    const table = [
      ['#FF7A45', INK],
      ['#FFC83D', INK],
      ['#0F6B5C', WHITE],
      ['#5B3DF5', WHITE],
    ] as const;
    for (const [color, text] of table) {
      expect(onColor(color)).toBe(text);
      expect(contrast(color, text)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
