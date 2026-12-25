/** Exam dates are plain `YYYY-MM-DD` calendar days, with no time zone. */

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function toUtc(iso: string): number | null {
  const match = ISO_DAY.exec(iso);
  if (!match) return null;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const ms = Date.UTC(y, m - 1, d);
  const back = new Date(ms);
  return back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? ms : null;
}

export function isExamDate(iso: string): boolean {
  const ms = toUtc(iso);
  return ms !== null && new Date(ms).getUTCFullYear() >= 2000;
}

/** Whole days from the local calendar day of `now` to `iso`; negative if past. */
export function daysUntil(iso: string | null, now: Date): number | null {
  if (iso === null) return null;
  const target = toUtc(iso);
  if (target === null) return null;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / DAY_MS);
}

const longDay = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

export function formatExamDate(iso: string): string {
  const ms = toUtc(iso);
  return ms === null ? '' : longDay.format(ms);
}
