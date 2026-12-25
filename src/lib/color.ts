/** Picks the text colour that sits on a subject colour. */

export const INK = '#17130F';
export const WHITE = '#FFFFFF';
export const BLACK = '#000000';

export function luminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Not a #rrggbb colour: ${hex}`);
  const value = parseInt(match[1] as string, 16);
  const channel = (shift: number) => {
    const c = ((value >> shift) & 0xff) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Ink or white, whichever reads better. Some mid-tones give neither 4.5:1;
 * pure black always does there.
 */
export function onColor(background: string): string {
  const ink = contrast(background, INK);
  const white = contrast(background, WHITE);
  if (Math.max(ink, white) < 4.5) return BLACK;
  return ink >= white ? INK : WHITE;
}
