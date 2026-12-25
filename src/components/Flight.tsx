import { motion } from 'motion/react';
import { useLayoutEffect, useState } from 'react';

export interface FlightInfo {
  key: number;
  sectionId: string;
  title: string;
  done: number;
  total: number;
  from: { x: number; y: number };
}

/**
 * A drop of the subject colour flying from a ticked box to its map tile. When
 * the tile is off screen, a small stand-in appears at the top to receive it.
 */
export function Flight({ flight, onDone }: { flight: FlightInfo; onDone: () => void }) {
  const [route, setRoute] = useState<{ x: number; y: number; standIn: boolean } | null>(null);

  useLayoutEffect(() => {
    const tile = document.querySelector(`[data-tile="${flight.sectionId}"]`);
    if (!tile) {
      onDone();
      return;
    }
    const box = tile.getBoundingClientRect();
    const middle = box.top + box.height / 2;
    const visible = middle > 0 && middle < window.innerHeight;
    setRoute(
      visible
        ? { x: box.left + box.width / 2, y: middle, standIn: false }
        : { x: window.innerWidth / 2, y: 62, standIn: true },
    );
    const timer = setTimeout(onDone, visible ? 800 : 1800);
    return () => clearTimeout(timer);
    // Only a new flight plots a new route.
  }, [flight.key]);

  if (!route) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50" aria-hidden="true" dir="ltr">
      {route.standIn && (
        <motion.div
          className="absolute left-1/2 top-3 w-64 rounded-2xl border-2 border-ink bg-paper px-4 py-2.5 text-ink"
          dir="rtl"
          initial={{ opacity: 0, y: -20, x: '-50%' }}
          animate={{ opacity: 1, y: 0, x: '-50%' }}
        >
          <p className="flex justify-between gap-3 text-base font-bold">
            <bdi>{flight.title}</bdi>
            <span className="whitespace-nowrap">
              {flight.done} من {flight.total}
            </span>
          </p>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-tint">
            <motion.div
              className="h-full origin-right rounded-full bg-subject"
              initial={{ scaleX: (flight.done - 1) / flight.total }}
              animate={{ scaleX: flight.done / flight.total }}
              transition={{ delay: 0.5, type: 'spring', stiffness: 140, damping: 20 }}
            />
          </div>
        </motion.div>
      )}
      <motion.span
        className="absolute left-0 top-0 size-6 rounded-lg bg-subject"
        initial={{ x: flight.from.x - 12, y: flight.from.y - 12, scale: 1, rotate: 0 }}
        animate={{
          x: route.x - 12,
          y: route.y - 12,
          scale: [1, 1.8, 0.5],
          rotate: 180,
          opacity: [1, 1, 0],
        }}
        transition={{
          duration: 0.55,
          x: { duration: 0.55, ease: 'easeInOut' },
          y: { duration: 0.55, ease: [0.5, -0.3, 0.7, 1] },
        }}
      />
    </div>
  );
}
