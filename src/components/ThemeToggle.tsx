import type { Theme } from '../store';

export function ThemeToggle({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      className="btn !px-3"
      aria-label={dark ? 'الوضع الفاتح' : 'الوضع الغامق'}
      title={dark ? 'الوضع الفاتح' : 'الوضع الغامق'}
      onClick={() => onChange(dark ? 'light' : 'dark')}
    >
      <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4.5" />
            <path d="M12 2v2.5M12 19.5V22M2 12h2.500M19.500 12H22M4.900 4.900l1.800 1.800M17.300 17.300l1.800 1.800M4.900 19.100l1.800-1.800M17.300 6.700l1.800-1.800" />
          </>
        ) : (
          <path d="M20 14.5A8.5 8.5 0 0 1 9.500 4a8.5 8.5 0 1 0 10.500 10.500Z" />
        )}
      </svg>
    </button>
  );
}
