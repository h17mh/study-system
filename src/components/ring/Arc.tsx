import { motion, useTransform, type MotionValue } from 'motion/react';
import { useEffect, type KeyboardEvent } from 'react';
import { formatNumber } from '../../lib/numbers';
import { arcPath, pointAt, type ArcSpan } from '../../lib/ring';
import { CENTER, halfGap, INNER, MIDDLE, OUTER } from './geometry';
import { useSpringTo } from './useSpring';

const n = (value: number) => value.toFixed(2);

/**
 * A slice of one arc with parallel sides: the gap is a fixed width, so it takes
 * a larger angle on the inner edge. `share` cuts the slice short.
 */
export function slice(from: number, length: number, share: number): string {
  const edge = (radius: number) => {
    const start = from + halfGap(radius);
    const full = length - 2 * halfGap(radius);
    return { start, end: start + Math.min(full, 0.9999) * share, full };
  };
  const outer = edge(OUTER);
  const inner = edge(INNER);
  if (inner.full <= 0.001 || share <= 0.002) return '';
  const a = pointAt(outer.start, OUTER, CENTER);
  const b = pointAt(outer.end, OUTER, CENTER);
  const c = pointAt(inner.end, INNER, CENTER);
  const d = pointAt(inner.start, INNER, CENTER);
  const large = (span: number) => (span > 0.5 ? 1 : 0);
  return (
    `M${n(a.x)} ${n(a.y)}` +
    `A${OUTER} ${OUTER} 0 ${large(outer.end - outer.start)} 0 ${n(b.x)} ${n(b.y)}` +
    `L${n(c.x)} ${n(c.y)}` +
    `A${INNER} ${INNER} 0 ${large(inner.end - inner.start)} 1 ${n(d.x)} ${n(d.y)}Z`
  );
}

export const dashed = (from: number, length: number, share: number) => {
  const start = from + halfGap(MIDDLE);
  const full = length - 2 * halfGap(MIDDLE);
  return full <= 0 || share <= 0.002 ? '' : arcPath(start, start + full * share, MIDDLE, CENTER);
};

const lastShown = new Map<string, ArcSpan>();

interface ArcProps {
  span: ArcSpan;
  active: boolean;
  onOpen: (partId: string) => void;
  onHover: (partId: string | null) => void;
}

export function Arc({ span, active, onOpen, onHover }: ArcProps) {
  const { part } = span;
  // A newly shown subject's arcs start where the last one's were, and morph.
  const before = lastShown.get(part.id);
  const from = useSpringTo(span.from, before?.from ?? span.from);
  const length = useSpringTo(span.length, before?.length ?? span.length);
  const filled = useSpringTo(span.filled, before?.filled ?? 0);
  const needed = useSpringTo(span.needed, before?.needed ?? 0);

  useEffect(() => {
    lastShown.set(part.id, span);
  });

  const track = useSlice(from, length, () => 1);
  const fill = useSlice(from, length, () => filled.get());
  const dash = useTransform(() => dashed(from.get(), length.get(), needed.get()));
  const ring = useTransform(() => {
    const start = from.get() + 0.006;
    const end = from.get() + length.get() - 0.006;
    return end > start ? arcPath(start, end, OUTER + 7, CENTER) : '';
  });

  const label = `${part.label}: ${
    part.got === null ? 'لسه من غير درجة' : `جبت ${formatNumber(part.got, 'down')}`
  } من ${formatNumber(part.outOf)}. عدّل`;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(part.id);
    }
  };

  return (
    <g
      className="arc"
      data-part={part.id}
      data-active={active}
      role="button"
      tabIndex={part.enabled ? 0 : -1}
      aria-hidden={!part.enabled}
      aria-label={label}
      onClick={() => onOpen(part.id)}
      onKeyDown={onKeyDown}
      onPointerEnter={() => onHover(part.id)}
      onPointerLeave={() => onHover(null)}
    >
      <motion.path className="arc-track" d={track} />
      <motion.path className="arc-fill" d={fill} />
      <motion.path className="arc-dash" d={dash} />
      <motion.path className="arc-focus" d={ring} />
    </g>
  );
}

function useSlice(from: MotionValue<number>, length: MotionValue<number>, share: () => number) {
  return useTransform(() => slice(from.get(), length.get(), share()));
}
