import { motion, useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { marksCount } from '../lib/arabic';
import { sectionProgress } from '../lib/sections';
import { treemap } from '../lib/treemap';
import type { Section } from '../store';

const GAP = 6;

export function ExamMap({
  sections,
  done,
  onSelect,
}: {
  sections: Section[];
  done: Record<string, boolean>;
  onSelect: (sectionId: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = ref.current!;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const height = width >= 700 ? 460 : 500;
  const marked = sections.filter((s) => (s.marks ?? 0) > 0);
  const rects = new Map(
    treemap(
      marked.map((s) => ({ id: s.id, value: s.marks! })),
      // The box is widened by one gap so the outer tiles sit flush.
      width + GAP,
      height + GAP,
    ).map((t) => [t.id, t]),
  );

  return (
    <div ref={ref} className="relative" style={{ height }}>
      {marked.map((section) => {
        const rect = rects.get(section.id);
        if (!rect) return null;
        return (
          <Tile
            key={section.id}
            section={section}
            done={done}
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.width - GAP,
              height: rect.height - GAP,
            }}
            onSelect={onSelect}
          />
        );
      })}
    </div>
  );
}

function Tile({
  section,
  done,
  style,
  onSelect,
}: {
  section: Section;
  done: Record<string, boolean>;
  style: React.CSSProperties;
  onSelect: (sectionId: string) => void;
}) {
  const reduce = useReducedMotion();
  const progress = sectionProgress(section.lectures, done);
  const marks = section.marks!;
  const spring = reduce
    ? { duration: 0 }
    : ({ type: 'spring', stiffness: 120, damping: 20, delay: 0.45 } as const);

  const face = (
    <span className="tile-face" aria-hidden="true">
      <span className="flex items-start justify-between gap-1">
        <span className="figure text-[clamp(32px,30cqmin,92px)] font-extrabold leading-none">
          {marks}
        </span>
        {section.marksEstimated && (
          <span className="rounded-full border-[1.5px] border-current px-2 text-sm leading-6">
            تقدير
          </span>
        )}
      </span>
      <span className="flex flex-col">
        <span className="font-display text-[clamp(15px,9cqmin,24px)] font-bold leading-tight">
          <bdi>{section.shortTitle}</bdi>
        </span>
        <span className="text-sm">
          {progress.complete ? 'خلصته' : `${progress.done} من ${progress.total}`}
        </span>
      </span>
    </span>
  );

  return (
    <button
      type="button"
      data-tile={section.id}
      className="tile border-0 p-0"
      style={style}
      onClick={() => onSelect(section.id)}
      aria-label={`${section.title}: ${marksCount(marks)}${
        section.marksEstimated ? ' تقدير' : ''
      }، خلصت ${progress.done} من ${progress.total}. روح للقسم`}
    >
      {face}
      <motion.span
        className="absolute inset-0 bg-subject text-on-subject"
        aria-hidden="true"
        initial={false}
        animate={{ clipPath: `inset(${(1 - progress.fraction) * 100}% 0% 0% 0%)` }}
        transition={spring}
      >
        {face}
      </motion.span>
      <motion.span
        className="tile-done"
        aria-hidden="true"
        data-full={progress.complete}
        initial={false}
        animate={{ height: `${progress.fraction * 100}%`, opacity: progress.done > 0 ? 1 : 0 }}
        transition={spring}
      />
    </button>
  );
}
