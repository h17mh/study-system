/** Parsing and display of the numbers the user types. */

export type ParsedNumber =
  | { ok: true; value: number | null }
  | { ok: false };

const toAsciiDigits = (text: string) =>
  text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

const DECIMAL = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

function parseDecimal(text: string): number | null {
  return DECIMAL.test(text) ? Number(text) : null;
}

/**
 * Accepts `35`, `٣٥`, `22.5`, `22٫5`, `22,5` and fractions such as `51/25`.
 * Empty text means "no value". Negative numbers are rejected.
 */
export function parseNumber(input: string): ParsedNumber {
  const text = toAsciiDigits(input)
    // Bidi marks can arrive with pasted Arabic text.
    .replace(/[\u200E\u200F\u061C\s]/g, '')
    .replace(/[\u066B,]/g, '.')
    .replace(/[\u2044\u2215]/g, '/');

  if (text === '') return { ok: true, value: null };

  const pieces = text.split('/');
  if (pieces.length > 2) return { ok: false };

  const top = parseDecimal(pieces[0] ?? '');
  if (top === null) return { ok: false };
  if (pieces.length === 1) return finite(top);

  const bottom = parseDecimal(pieces[1] ?? '');
  if (bottom === null || bottom === 0) return { ok: false };
  return finite(top / bottom);
}

const finite = (value: number): ParsedNumber =>
  Number.isFinite(value) ? { ok: true, value } : { ok: false };

export const MAX_OUT_OF = 1000;

export interface PartInput {
  got: string;
  outOf: string;
}

export type PartValidation =
  | { ok: true; got: number | null; outOf: number }
  | { ok: false; gotError: string | null; outOfError: string | null };

/** Messages are shown beside the field they belong to. */
export function validatePart(input: PartInput): PartValidation {
  const got = parseNumber(input.got);
  const outOf = parseNumber(input.outOf);

  let gotError: string | null = got.ok ? null : 'اكتب رقم';
  let outOfError: string | null = null;

  if (!outOf.ok) outOfError = 'اكتب رقم';
  else if (outOf.value === null) outOfError = 'اكتب من كام';
  else if (outOf.value <= 0) outOfError = 'أكبر من صفر';
  else if (outOf.value > MAX_OUT_OF) outOfError = `آخره ${MAX_OUT_OF}`;

  if (
    !gotError &&
    !outOfError &&
    got.ok &&
    outOf.ok &&
    got.value !== null &&
    outOf.value !== null &&
    got.value > outOf.value + 1e-9
  ) {
    gotError = `أكتر من ${formatNumber(outOf.value)}`;
  }

  if (gotError || outOfError || !got.ok || !outOf.ok || outOf.value === null) {
    return { ok: false, gotError, outOfError };
  }
  return { ok: true, got: got.value, outOf: outOf.value };
}

export type Rounding = 'nearest' | 'up' | 'down';

/**
 * Display with at most `digits` decimals. Use `up` for what is still needed and
 * `down` for what is already in hand, so rounding never overstates either.
 */
export function formatNumber(
  value: number,
  rounding: Rounding = 'nearest',
  digits = 2,
): string {
  const scale = 10 ** digits;
  const scaled = value * scale;
  // The slack absorbs float noise such as 42.00000000000001.
  const rounded =
    rounding === 'up'
      ? Math.ceil(scaled - 1e-7)
      : rounding === 'down'
        ? Math.floor(scaled + 1e-7)
        : Math.round(scaled);
  return String(rounded / scale + 0);
}
