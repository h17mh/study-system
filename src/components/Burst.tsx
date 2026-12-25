import { motion } from 'motion/react';

const PIECES = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2;
  const reach = i % 2 === 0 ? 68 : 46;
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, turn: (angle * 180) / Math.PI };
});

/** The small celebration for a finished section. Lasts under a second. */
export function Burst() {
  return (
    <span className="pointer-events-none absolute start-10 top-8 z-10" aria-hidden="true">
      {PIECES.map((p, i) => (
        <motion.span
          key={i}
          className="absolute h-[6px] w-4 rounded-full"
          style={{ background: i % 2 === 0 ? 'var(--subject)' : 'var(--ink)' }}
          initial={{ x: 0, y: 0, rotate: p.turn, scale: 0.3, opacity: 1 }}
          animate={{ x: p.x, y: p.y, rotate: p.turn, scale: 1, opacity: 0 }}
          transition={{ duration: 0.8, ease: [0.15, 0.7, 0.3, 1], opacity: { delay: 0.45, duration: 0.35 } }}
        />
      ))}
    </span>
  );
}
