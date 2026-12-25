import { motion } from 'motion/react';
import { Link } from 'react-router';
import type { Entry, Theme } from '../store';
import { ThemeToggle } from './ThemeToggle';

/** Way home, the other subjects, and the theme switch, on the colour field. */
export function TopBar({
  entries,
  current,
  theme,
  onTheme,
}: {
  entries: Entry[];
  current: string;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}) {
  return (
    <div className="mx-auto mb-3 flex w-full max-w-[1360px] items-start gap-2 lg:mb-0">
      <nav aria-label="المواد" className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        <Link to="/" className="btn !min-h-11 !px-3 no-underline">
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M4 11.5 12 4l8 7.5V20h-5v-5H9v5H4Z" />
          </svg>
          <span className="sr-only sm:not-sr-only">الرئيسية</span>
        </Link>
        {entries.map(({ subject }) => {
          const active = subject.id === current;
          return (
            <Link
              key={subject.id}
              to={`/s/${subject.id}`}
              aria-current={active ? 'page' : undefined}
              className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 font-display text-[15px] font-semibold sm:px-4"
            >
              {active && (
                <motion.span
                  layoutId="nav-pill"
                  className="absolute inset-0 bg-[var(--on-field)]"
                  style={{ borderRadius: 999 }}
                />
              )}
              <bdi className={`relative max-w-32 truncate ${active ? 'text-[var(--field)]' : ''}`}>
                {subject.name}
              </bdi>
            </Link>
          );
        })}
      </nav>
      <ThemeToggle theme={theme} onChange={onTheme} />
    </div>
  );
}
