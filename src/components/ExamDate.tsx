import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { dayCount } from '../lib/arabic';
import { daysUntil, formatExamDate, isExamDate } from '../lib/dates';

const MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

interface Draft {
  day: string;
  month: string;
  year: string;
  /** Once picked by hand, the year stops following the month. */
  yearPicked: boolean;
}

function draftFor(date: string | null): Draft {
  if (date === null) {
    return { day: '', month: '', year: String(new Date().getFullYear()), yearPicked: false };
  }
  const [year = '', month = '', day = ''] = date.split('-');
  return { day: String(Number(day)), month: String(Number(month)), year, yearPicked: true };
}

const toIso = (d: Draft) => `${d.year}-${d.month.padStart(2, '0')}-${d.day.padStart(2, '0')}`;

/**
 * Three Arabic lists rather than a date input, whose placeholder and field order
 * follow the browser's language.
 */
export function ExamDate({
  date,
  onChange,
}: {
  date: string | null;
  onChange: (date: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => draftFor(date));
  const [error, setError] = useState(false);
  const firstRef = useRef<HTMLSelectElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  useEffect(() => {
    if (editing) firstRef.current?.focus({ preventScroll: true });
    else if (refocus.current) openRef.current?.focus({ preventScroll: true });
  }, [editing]);

  const open = () => {
    setDraft(draftFor(date));
    setError(false);
    setEditing(true);
  };

  const close = () => {
    refocus.current = true;
    setEditing(false);
  };

  const change = (part: 'day' | 'month' | 'year', value: string) => {
    setError(false);
    setDraft((d) => {
      const next = { ...d, [part]: value, yearPicked: d.yearPicked || part === 'year' };
      if (part === 'month' && !next.yearPicked) {
        // A month that has already gone by means next year's exam.
        const now = new Date();
        next.year = String(now.getFullYear() + (Number(value) < now.getMonth() + 1 ? 1 : 0));
      }
      return next;
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const iso = toIso(draft);
    if (!isExamDate(iso)) {
      setError(true);
      firstRef.current?.focus();
      return;
    }
    onChange(iso);
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Escape') close();
    // A list does not submit its form on Enter by itself.
    if (event.key === 'Enter' && event.target instanceof HTMLSelectElement) {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  };

  if (editing) {
    const thisYear = new Date().getFullYear();
    const years = [...new Set([thisYear, thisYear + 1, Number(draft.year)])].sort();
    return (
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={submit}
        onKeyDown={onKeyDown}
        aria-label="تاريخ الامتحان"
        noValidate
      >
        <div className="flex gap-2">
          <select
            ref={firstRef}
            className="pick"
            aria-label="اليوم"
            aria-invalid={error}
            value={draft.day}
            onChange={(e) => change('day', e.target.value)}
          >
            <option value="">يوم</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
          <select
            className="pick"
            aria-label="الشهر"
            aria-invalid={error}
            value={draft.month}
            onChange={(e) => change('month', e.target.value)}
          >
            <option value="">شهر</option>
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <select
            className="pick"
            aria-label="السنة"
            value={draft.year}
            onChange={(e) => change('year', e.target.value)}
          >
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-solid">
          تمام
        </button>
        {date !== null && (
          <button
            type="button"
            className="btn-link text-sm font-semibold"
            onClick={() => {
              onChange(null);
              close();
            }}
          >
            شيل التاريخ
          </button>
        )}
        {error && (
          <p role="alert" className="basis-full text-sm font-semibold">
            اختار يوم وشهر صح
          </p>
        )}
      </form>
    );
  }

  const left = daysUntil(date, new Date());

  if (date === null || left === null) {
    return (
      <button ref={openRef} type="button" className="btn" onClick={open}>
        <CalendarIcon />
        حدد تاريخ الامتحان
      </button>
    );
  }

  const headline =
    left < 0 ? 'الامتحان عدّى' : left === 0 ? 'الامتحان النهارده' : `باقي ${dayCount(left)}`;

  return (
    <div className="flex flex-wrap items-baseline gap-x-3 lg:flex-col lg:items-start lg:gap-0">
      <p className="font-display text-xl font-bold lg:text-[40px] lg:leading-tight">{headline}</p>
      <button ref={openRef} type="button" className="btn-link text-base" onClick={open}>
        {formatExamDate(date)}
        <CalendarIcon />
        <span className="sr-only">غيّر تاريخ الامتحان</span>
      </button>
    </div>
  );
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 flex-none" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}
