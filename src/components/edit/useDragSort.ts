/**
 * Reordering by drag (mouse and touch) with the arrow keys as the equal way to
 * do it. Lists are found in the DOM: a container has `data-drop="kind"` and
 * `data-list`, a row has `data-row="kind"` and `data-id`.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

export interface Drop {
  list: string;
  /** Position among the list's rows, not counting the dragged one. */
  index: number;
}

interface Drag {
  id: string;
  offset: number;
  drop: Drop | null;
  line: { top: number; left: number; width: number } | null;
}

const EDGE = 90;

function target(kind: string, id: string, x: number, y: number): Pick<Drag, 'drop' | 'line'> {
  const lists = [...document.querySelectorAll<HTMLElement>(`[data-drop="${kind}"]`)];
  const distance = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const dx = Math.max(r.left - x, 0, x - r.right);
    const dy = Math.max(r.top - y, 0, y - r.bottom);
    return dy * 4 + dx;
  };
  const list = lists.sort((a, b) => distance(a) - distance(b))[0];
  if (!list) return { drop: null, line: null };
  const rows = [...list.querySelectorAll<HTMLElement>(`[data-row="${kind}"]`)].filter(
    (row) => row.dataset.id !== id,
  );
  const index = rows.filter((row) => {
    const r = row.getBoundingClientRect();
    return r.top + r.height / 2 < y;
  }).length;
  const box = list.getBoundingClientRect();
  const top =
    rows[index]?.getBoundingClientRect().top ??
    rows[rows.length - 1]?.getBoundingClientRect().bottom ??
    box.top;
  return {
    drop: { list: list.dataset.list!, index },
    line: { top, left: box.left, width: box.width },
  };
}

export function useDragSort(
  kind: string,
  onDrop: (id: string, drop: Drop) => void,
  onStep: (id: string, step: -1 | 1) => void,
) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef<Drag | null>(null);
  const stop = useRef<(commit: boolean) => void>(() => undefined);
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;

  useEffect(() => () => stop.current(false), []);

  const start = (id: string, event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.focus({ preventScroll: true });
    const from = event.clientY + window.scrollY;
    let { clientX: x, clientY: y } = event;
    let frame = 0;

    const update = () => {
      live.current = { id, offset: y + window.scrollY - from, ...target(kind, id, x, y) };
      setDrag(live.current);
    };
    const move = (e: globalThis.PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      update();
    };
    // Holding near an edge scrolls, without the pointer having to move.
    const tick = () => {
      const speed = y < EDGE ? y - EDGE : y > innerHeight - EDGE ? y - (innerHeight - EDGE) : 0;
      if (speed !== 0 && live.current) {
        window.scrollBy(0, speed / 6);
        update();
      }
      frame = requestAnimationFrame(tick);
    };
    const finish = (commit: boolean) => {
      cancelAnimationFrame(frame);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', cancel);
      removeEventListener('keydown', key, true);
      const done = live.current;
      live.current = null;
      setDrag(null);
      if (commit && done?.drop) dropRef.current(done.id, done.drop);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') finish(false);
    };

    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    addEventListener('keydown', key, true);
    stop.current = finish;
    frame = requestAnimationFrame(tick);
  };

  return {
    handle: (id: string, name: string) => ({
      type: 'button' as const,
      className: 'quiet-btn icon drag-handle',
      'data-handle': `${kind}-${id}`,
      'aria-label': `رتّب ${name}: اسحب، أو استخدم الأسهم فوق وتحت`,
      onPointerDown: (e: PointerEvent<HTMLElement>) => start(id, e),
      onKeyDown: (e: KeyboardEvent) => {
        const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : null;
        if (step === null) return;
        e.preventDefault();
        onStep(id, step);
        // Moving a row takes it out of the page for a moment, and focus with it.
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>(`[data-handle="${kind}-${id}"]`)?.focus(),
        );
      },
    }),
    row: (id: string) => ({
      'data-row': kind,
      'data-id': id,
      'data-dragging': drag?.id === id,
      style: drag?.id === id ? { transform: `translateY(${drag.offset}px)` } : undefined,
    }),
    line: drag?.line ?? null,
  };
}
