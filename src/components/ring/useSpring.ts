import { animate, useMotionValue, useReducedMotion, type MotionValue } from 'motion/react';
import { useEffect } from 'react';

export const SPRING = { type: 'spring', stiffness: 150, damping: 22 } as const;

/** A motion value that springs to `target`, or jumps with reduced motion. */
export function useSpringTo(target: number, from = target): MotionValue<number> {
  const value = useMotionValue(from);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) {
      value.set(target);
      return;
    }
    const controls = animate(value, target, SPRING);
    return () => controls.stop();
  }, [target, reduce, value]);

  return value;
}
