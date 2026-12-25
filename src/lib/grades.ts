/** Grade arithmetic. Pure: no React, no DOM. */

export type PartKind = 'coursework' | 'midterm' | 'final';

export interface GradePart {
  id: string;
  kind: PartKind;
  label: string;
  outOf: number;
  got: number | null;
  /** A switched-off part is left out of every sum but keeps its numbers. */
  enabled: boolean;
}

export type Outcome =
  /** A pre-final grade is still missing, so "needed" is not computed. */
  | { type: 'missing'; parts: GradePart[] }
  | { type: 'reached' }
  | { type: 'impossible'; max: number }
  | { type: 'need'; needed: number; outOf: number; percent: number }
  /** Every final part has a grade. `delta` is result minus target marks. */
  | { type: 'done'; result: number; delta: number };

export interface GradeSummary {
  total: number;
  /** Marks already in hand: pre-final grades plus any final parts entered. */
  earned: number;
  /** Marks available before the final (total minus all final parts). */
  preFinalOut: number;
  finalOut: number;
  /** Out-of of the final parts that still have no grade. */
  finalOpenOut: number;
  targetMarks: number;
  anyEntered: boolean;
  outcome: Outcome;
}

const EPSILON = 1e-9;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function summarize(parts: GradePart[], targetPercent: number): GradeSummary {
  const active = parts.filter((p) => p.enabled);
  const finals = active.filter((p) => p.kind === 'final');
  const preFinal = active.filter((p) => p.kind !== 'final');

  const total = sum(active.map((p) => p.outOf));
  const finalOut = sum(finals.map((p) => p.outOf));
  const preFinalOut = sum(preFinal.map((p) => p.outOf));
  const openFinals = finals.filter((p) => p.got === null);
  const finalOpenOut = sum(openFinals.map((p) => p.outOf));
  const earned = sum(active.map((p) => p.got ?? 0));
  const targetMarks = (targetPercent * total) / 100;
  const anyEntered = active.some((p) => p.got !== null);

  const missing = preFinal.filter((p) => p.got === null);
  let outcome: Outcome;

  if (missing.length > 0) {
    outcome = { type: 'missing', parts: missing };
  } else if (finals.length > 0 && openFinals.length === 0) {
    outcome = { type: 'done', result: earned, delta: earned - targetMarks };
  } else {
    const needed = targetMarks - earned;
    if (needed <= EPSILON) {
      outcome = { type: 'reached' };
    } else if (needed > finalOpenOut + EPSILON) {
      outcome = { type: 'impossible', max: earned + finalOpenOut };
    } else {
      outcome = {
        type: 'need',
        needed,
        outOf: finalOpenOut,
        percent: (needed / finalOpenOut) * 100,
      };
    }
  }

  return {
    total,
    earned,
    preFinalOut,
    finalOut,
    finalOpenOut,
    targetMarks,
    anyEntered,
    outcome,
  };
}

/** True when the enabled parts do not add up to the usual 100. */
export const isUnusualTotal = (total: number) => Math.abs(total - 100) > EPSILON;
