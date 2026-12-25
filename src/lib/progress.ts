import { lectureCount } from './arabic';

export interface Progress {
  done: number;
  total: number;
  /** Lectures per day to finish before the exam; null when it does not apply. */
  perDay: number | null;
  message: string;
}

/**
 * Study days are today up to the day before the exam, so `daysLeft` of them.
 * Days after the exam are never counted.
 */
export function progressFor(
  done: number,
  total: number,
  daysLeft: number | null,
): Progress {
  const remaining = total - done;
  const counted = `خلصت ${done} من ${total}.`;
  const result = (tail: string, perDay: number | null = null): Progress => ({
    done,
    total,
    perDay,
    message: tail ? `${counted} ${tail}` : counted,
  });

  if (total > 0 && remaining === 0) return result('المنهج كله خلص.');
  if (daysLeft === null || daysLeft < 0) return result('');
  if (daysLeft === 0) {
    return result(`الامتحان النهارده، وفاضل ${lectureCount(remaining)}.`);
  }
  const perDay = Math.ceil(remaining / daysLeft);
  return result(`محتاج ${lectureCount(perDay)} في اليوم.`, perDay);
}
