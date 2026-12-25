/** Ring drawing sizes, in viewBox units. */
export const VIEW = 440;
export const CENTER = VIEW / 2;
export const OUTER = 190;
export const INNER = 143;
export const GAP = 7;
/** The target knob rides just outside the arcs. */
export const KNOB_RADIUS = OUTER + 6;
export const MIDDLE = (OUTER + INNER) / 2;

/** Half the gap between two arcs, as a turn, at a given radius. */
export const halfGap = (radius: number) => GAP / 2 / (2 * Math.PI * radius);
