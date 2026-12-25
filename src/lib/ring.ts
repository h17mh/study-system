/**
 * Ring geometry. The ring starts at 12 o'clock and runs counter-clockwise, the
 * way an Arabic reader moves. A "turn" is a fraction of the whole ring (0 to 1).
 */

import type { GradePart, GradeSummary } from './grades';

export interface Point {
  x: number;
  y: number;
}

export function pointAt(turn: number, radius: number, center: number): Point {
  const angle = turn * Math.PI * 2;
  return {
    x: center - Math.sin(angle) * radius,
    y: center - Math.cos(angle) * radius,
  };
}

/** Inverse of `pointAt`: the turn (0 to 1) of an offset from the centre. */
export function turnOf(dx: number, dy: number): number {
  const turn = Math.atan2(-dx, -dy) / (Math.PI * 2);
  return turn < 0 ? turn + 1 : turn;
}

/**
 * Follows a drag without jumping across the 0/100 seam. `previous` is the
 * unclamped position so overshooting and coming back stays under the finger.
 */
export function followDrag(previous: number, pointerTurn: number): number {
  let delta = pointerTurn - (((previous % 1) + 1) % 1);
  if (delta > 0.5) delta -= 1;
  if (delta <= -0.5) delta += 1;
  return Math.min(1.5, Math.max(-0.5, previous + delta));
}

const n = (value: number) => value.toFixed(2);

/** An annular sector from turn `from` to turn `to`. */
export function sectorPath(
  from: number,
  to: number,
  inner: number,
  outer: number,
  center: number,
): string {
  const sweep = Math.min(to - from, 0.9999);
  if (sweep <= 0.0005) return '';
  const end = from + sweep;
  const large = sweep > 0.5 ? 1 : 0;
  const a = pointAt(from, outer, center);
  const b = pointAt(end, outer, center);
  const c = pointAt(end, inner, center);
  const d = pointAt(from, inner, center);
  // Sweep flag 0 is counter-clockwise on screen, 1 is clockwise.
  return (
    `M${n(a.x)} ${n(a.y)}A${outer} ${outer} 0 ${large} 0 ${n(b.x)} ${n(b.y)}` +
    `L${n(c.x)} ${n(c.y)}A${inner} ${inner} 0 ${large} 1 ${n(d.x)} ${n(d.y)}Z`
  );
}

export function arcPath(from: number, to: number, radius: number, center: number): string {
  const sweep = Math.min(to - from, 0.9999);
  if (sweep <= 0.0005) return '';
  const a = pointAt(from, radius, center);
  const b = pointAt(from + sweep, radius, center);
  return `M${n(a.x)} ${n(a.y)}A${radius} ${radius} 0 ${sweep > 0.5 ? 1 : 0} 0 ${n(b.x)} ${n(b.y)}`;
}

export interface ArcSpan {
  part: GradePart;
  /** Turn where the arc starts. A switched-off part has no length. */
  from: number;
  length: number;
  /** Share of the arc that is earned. */
  filled: number;
  /** Share of the arc that the target still asks for. */
  needed: number;
}

export function arcSpans(parts: GradePart[], summary: GradeSummary): ArcSpan[] {
  const { outcome, total } = summary;
  // The needed marks are spread evenly over the final parts still open.
  const share =
    outcome.type === 'need' ? outcome.needed / outcome.outOf : outcome.type === 'impossible' ? 1 : 0;
  let cursor = 0;
  return parts.map((part) => {
    const length = part.enabled && total > 0 ? part.outOf / total : 0;
    const span: ArcSpan = {
      part,
      from: cursor,
      length,
      filled: part.got === null ? 0 : Math.min(1, part.got / part.outOf),
      needed: part.enabled && part.kind === 'final' && part.got === null ? Math.min(1, share) : 0,
    };
    cursor += length;
    return span;
  });
}
