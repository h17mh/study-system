import { useState } from 'react';
import { parseNumber } from '../../lib/numbers';

/** Saves as you type, so nothing is lost by closing the page mid-word. */
export function TextField({
  value,
  onChange,
  label,
  maxLength,
  className = '',
  required = true,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  maxLength: number;
  className?: string;
  required?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  return (
    <input
      className={`text-input ${className}`}
      dir="auto"
      aria-label={label}
      aria-invalid={required && shown.trim() === ''}
      placeholder={label}
      maxLength={maxLength}
      value={shown}
      onChange={(e) => {
        setDraft(e.target.value);
        const text = e.target.value.trim();
        if (text || !required) onChange(text);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

/** Marks of a section: empty means none. Arabic digits and fractions count. */
export function MarksField({
  value,
  onChange,
  label,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const stored = value === null ? '' : String(Number(value.toFixed(6)));
  const valid = (text: string) => {
    const parsed = parseNumber(text);
    return parsed.ok && (parsed.value === null || (parsed.value >= 0 && parsed.value <= 1000))
      ? parsed
      : null;
  };
  return (
    <input
      className="text-input !w-20 text-center"
      dir="ltr"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      aria-invalid={draft !== null && valid(draft) === null}
      placeholder="—"
      value={draft ?? stored}
      onChange={(e) => {
        setDraft(e.target.value);
        const parsed = valid(e.target.value);
        if (parsed) onChange(parsed.value);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** A name and a button; nothing is created until there is a name. */
export function AddRow({
  label,
  action,
  maxLength,
  onAdd,
}: {
  label: string;
  action: string;
  maxLength: number;
  onAdd: (name: string) => void;
}) {
  const [name, setName] = useState('');
  return (
    <form
      className="flex items-center gap-2 py-2"
      onSubmit={(e) => {
        e.preventDefault();
        const text = name.trim();
        if (!text) return e.currentTarget.querySelector('input')?.focus();
        onAdd(text);
        setName('');
      }}
    >
      <input
        className="text-input"
        dir="auto"
        aria-label={label}
        placeholder={label}
        maxLength={maxLength}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <button type="submit" className="quiet-btn whitespace-nowrap">
        {action}
      </button>
    </form>
  );
}

export function TrashButton({
  label,
  onClick,
  className = '',
}: {
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button type="button" className={`quiet-btn icon ${className}`} aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
      </svg>
    </button>
  );
}

const SWATCHES: [string, string][] = [
  ['#FF7A45', 'برتقاني'],
  ['#FFC83D', 'أصفر'],
  ['#0F6B5C', 'أخضر غامق'],
  ['#5B3DF5', 'بنفسجي'],
  ['#2563EB', 'أزرق'],
  ['#C2255C', 'توتي'],
  ['#8FD14F', 'أخضر فاتح'],
  ['#4FC4E8', 'سماوي'],
];

export const SWATCH_COLORS = SWATCHES.map(([color]) => color);

export function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <div role="group" aria-label="لون المادة" className="flex flex-wrap items-center gap-1">
      {SWATCHES.map(([color, name]) => {
        const chosen = color.toLowerCase() === value.toLowerCase();
        return (
          <button
            key={color}
            type="button"
            className="grid size-11 flex-none place-items-center border-0 bg-transparent p-0"
            aria-label={name}
            aria-pressed={chosen}
            onClick={() => onChange(color)}
          >
            <span
              className={`block rounded-full ${chosen ? 'size-9 border-4 border-ink' : 'size-8'}`}
              style={{ background: color }}
            />
          </button>
        );
      })}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
        <input
          type="color"
          className="size-11 cursor-pointer border-0 bg-transparent p-0"
          value={value.toLowerCase()}
          onChange={(e) => onChange(e.target.value)}
        />
        لون تاني
      </label>
    </div>
  );
}
