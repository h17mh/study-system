import { describe, expect, it } from 'vitest';
import { isUnusualTotal, summarize, type GradePart, type PartKind } from './grades';

const part = (
  id: string,
  kind: PartKind,
  outOf: number,
  got: number | null,
  enabled = true,
): GradePart => ({ id, kind, label: id, outOf, got, enabled });

const standard = [
  part('cw', 'coursework', 40, 38),
  part('mid', 'midterm', 20, 15),
  part('final', 'final', 40, null),
];

describe('spec section 8, grades', () => {
  it('cw 38/40, mid 15/20, final 40, target 80: has 53, needs 27', () => {
    const s = summarize(standard, 80);
    expect(s.earned).toBe(53);
    expect(s.preFinalOut).toBe(60);
    expect(s.outcome).toEqual({ type: 'need', needed: 27, outOf: 40, percent: 67.5 });
  });

  it('same grades, target 50: already there', () => {
    expect(summarize(standard, 50).outcome).toEqual({ type: 'reached' });
  });

  it('cw 20/30, mid 8/30, final 40, target 70: impossible, at most 68', () => {
    const s = summarize(
      [
        part('cw', 'coursework', 30, 20),
        part('mid', 'midterm', 30, 8),
        part('final', 'final', 40, null),
      ],
      70,
    );
    expect(s.outcome).toEqual({ type: 'impossible', max: 68 });
  });

  it('no midterm, cw 31/40, final 40 + 20, target 90: needs 59 of 60', () => {
    const s = summarize(
      [
        part('cw', 'coursework', 40, 31),
        part('lab', 'final', 40, null),
        part('theory', 'final', 20, null),
      ],
      90,
    );
    expect(s.total).toBe(100);
    expect(s.outcome).toMatchObject({ type: 'need', needed: 59, outOf: 60 });
  });
});

describe('edge cases', () => {
  it('does not compute needed while a pre-final grade is missing', () => {
    const s = summarize(
      [
        part('cw', 'coursework', 40, 38),
        part('mid', 'midterm', 20, null),
        part('final', 'final', 40, null),
      ],
      80,
    );
    expect(s.earned).toBe(38);
    expect(s.outcome.type).toBe('missing');
    if (s.outcome.type === 'missing') {
      expect(s.outcome.parts.map((p) => p.id)).toEqual(['mid']);
    }
  });

  it('leaves a switched-off midterm out but keeps its numbers', () => {
    const parts = standard.map((p) => (p.id === 'mid' ? { ...p, enabled: false } : p));
    const off = summarize(parts, 80);
    expect(off.total).toBe(80);
    expect(off.earned).toBe(38);
    expect(off.outcome).toMatchObject({ needed: 26, outOf: 40 });
    expect(parts[1]).toMatchObject({ got: 15, outOf: 20 });
    expect(isUnusualTotal(off.total)).toBe(true);
    expect(summarize(standard, 80).earned).toBe(53);
  });

  it('shares the need across a split final', () => {
    const s = summarize(
      [
        part('cw', 'coursework', 40, 38),
        part('mid', 'midterm', 20, 15),
        part('a', 'final', 20, null),
        part('b', 'final', 20, null),
      ],
      80,
    );
    expect(s.finalOut).toBe(40);
    expect(s.outcome).toMatchObject({ needed: 27, outOf: 40 });
  });

  it('asks only the open final parts once one of them is graded', () => {
    const s = summarize(
      [
        part('cw', 'coursework', 40, 38),
        part('mid', 'midterm', 20, 15),
        part('a', 'final', 20, 18),
        part('b', 'final', 20, null),
      ],
      80,
    );
    expect(s.earned).toBe(71);
    expect(s.outcome).toMatchObject({ type: 'need', needed: 9, outOf: 20 });
  });

  it('shows the final result once the final is entered', () => {
    const s = summarize(
      standard.map((p) => (p.id === 'final' ? { ...p, got: 30 } : p)),
      80,
    );
    expect(s.outcome).toEqual({ type: 'done', result: 83, delta: 3 });
  });

  it('accepts a total that is not 100 and computes on it', () => {
    const s = summarize(
      [part('cw', 'coursework', 30, 30), part('final', 'final', 20, null)],
      80,
    );
    expect(s.total).toBe(50);
    expect(s.outcome).toMatchObject({ needed: 10, outOf: 20 });
    expect(isUnusualTotal(s.total)).toBe(true);
  });

  it('does not call an exactly reachable target impossible because of float noise', () => {
    const s = summarize(
      [part('cw', 'coursework', 30, 0.1 + 0.2), part('final', 'final', 70, null)],
      70.3,
    );
    expect(s.outcome.type).toBe('need');
  });
});
