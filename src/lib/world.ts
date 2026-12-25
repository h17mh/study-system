/** The CSS variables of one subject's colour world, for an element with `.world`. */
import type { CSSProperties } from 'react';
import { contrast, INK, onColor, WHITE } from './color';

const DARK_PAPER = '#121114';
const DARK_INK = '#F3F1F6';

export function worldProps(color: string) {
  const on = onColor(color);
  // The colour itself where it stands out from the surface, ink where it would vanish.
  const seen = (surface: string, fallback: string) =>
    contrast(color, surface) >= 3 ? color : fallback;
  return {
    'data-on': on === WHITE ? 'white' : 'dark',
    style: {
      '--subject': color,
      '--on-subject': on,
      '--mark-light': seen(WHITE, INK),
      '--mark-dark': seen(DARK_PAPER, DARK_INK),
      '--bar-light': seen(INK, WHITE),
      '--bar-dark': seen(DARK_INK, INK),
    } as CSSProperties,
  };
}
