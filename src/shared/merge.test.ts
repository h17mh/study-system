import { describe, expect, it } from 'vitest';
import { applyOrder, merge3 } from './merge';
import { emptyState, isState, type AppState } from './state';

const with_ = (change: (s: AppState) => void): AppState => {
  const state = emptyState();
  state.subjects.math = {
    done: { l1: true },
    grades: [
      { id: 'cw', kind: 'coursework', label: 'cw', outOf: 40, got: null, enabled: true },
      { id: 'final', kind: 'final', label: 'f', outOf: 60, got: null, enabled: true },
    ],
  };
  change(state);
  return state;
};
const base = with_(() => {});

describe('merge3', () => {
  it('keeps what two tabs changed separately, down to single grade fields', () => {
    const local = with_((s) => {
      s.subjects.math!.grades![0]!.got = 38;
      s.subjects.math!.done!.l2 = true;
    });
    const remote = with_((s) => {
      s.subjects.math!.grades![1]!.got = 50;
      s.theme = 'dark';
    });
    const { value, conflict } = merge3(base, local, remote);
    expect(conflict).toBe(false);
    expect(value.theme).toBe('dark');
    expect(value.subjects.math!.done).toEqual({ l1: true, l2: true });
    expect(value.subjects.math!.grades!.map((g) => g.got)).toEqual([38, 50]);
    expect(isState(value)).toBe(true);
  });

  it('prefers the local value when both changed the same one, and says so', () => {
    const local = with_((s) => (s.subjects.math!.targetPercent = 80));
    const remote = with_((s) => (s.subjects.math!.targetPercent = 90));
    const merged = merge3(base, local, remote);
    expect(merged.conflict).toBe(true);
    expect(merged.value.subjects.math!.targetPercent).toBe(80);
  });

  it('carries a removed key, such as an undone deletion', () => {
    const deleted = with_((s) => (s.subjects.math!.deleted = true));
    const restored = with_(() => {});
    const remote = with_((s) => {
      s.subjects.math!.deleted = true;
      s.theme = 'light';
    });
    const { value } = merge3(deleted, restored, remote);
    expect(value.subjects.math!.deleted).toBeUndefined();
    expect(value.theme).toBe('light');
  });
});

describe('applyOrder', () => {
  it('uses the saved order and drops what no longer exists', () => {
    expect(applyOrder(['a', 'b', 'c'], ['c', 'gone', 'a', 'b'])).toEqual(['c', 'a', 'b']);
  });

  it('puts unseen items after their natural predecessor', () => {
    expect(applyOrder(['n0', 'a', 'n1', 'b'], ['b', 'a'])).toEqual(['n0', 'b', 'a', 'n1']);
  });
});

describe('isState', () => {
  it('rejects shapes the app could not read back', () => {
    const bad: unknown[] = [
      null,
      { ...emptyState(), schema: 2 },
      { ...emptyState(), extra: 1 },
      with_((s) => (s.subjects.math!.grades![0]!.got = 41)),
      with_((s) => (s.subjects.math!.examDate = '2027-02-30')),
      with_((s) => (s.subjects.math!.fields = { color: 'red' })),
      JSON.parse('{"schema":1,"theme":null,"subjectOrder":null,"subjects":{"__proto__":{}}}'),
    ];
    for (const value of bad) expect(isState(value)).toBe(false);
  });
});
