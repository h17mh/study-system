import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { GradePart } from '../../lib/grades';
import { validatePart } from '../../lib/numbers';

interface PartEditorProps {
  part: GradePart;
  /** Split final parts can be renamed. */
  canRename: boolean;
  onSave: (values: { got: number | null; outOf: number; label: string }) => void;
  onCancel: () => void;
}

/** A stored value as text the parser reads back to the same number. */
// Six decimals keep a saved fraction such as 100/3 short enough for the field.
const asText = (value: number | null) => (value === null ? '' : String(Number(value.toFixed(6))));

export function PartEditor({ part, canRename, onSave, onCancel }: PartEditorProps) {
  const [label, setLabel] = useState(part.label);
  const [got, setGot] = useState(asText(part.got));
  const [outOf, setOutOf] = useState(asText(part.outOf));
  const gotRef = useRef<HTMLInputElement>(null);
  const outOfRef = useRef<HTMLInputElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    gotRef.current?.focus({ preventScroll: true });
    gotRef.current?.select();
  }, []);

  const check = validatePart({ got, outOf });
  const gotError = check.ok ? null : check.gotError;
  const outOfError = check.ok ? null : check.outOfError;
  const labelError = label.trim() === '' ? 'اكتب اسم' : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (labelError) return labelRef.current?.focus();
    if (!check.ok) {
      (check.gotError ? gotRef : outOfRef).current?.focus();
      return;
    }
    onSave({ got: check.got, outOf: check.outOf, label: label.trim() });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  };

  const field = (
    name: 'got' | 'outOf',
    caption: string,
    value: string,
    change: (v: string) => void,
    error: string | null,
  ) => (
    <div className="flex w-[104px] flex-col items-center gap-1">
      <label htmlFor={`${id}-${name}`} className="text-sm font-medium">
        {caption}
      </label>
      <input
        id={`${id}-${name}`}
        ref={name === 'got' ? gotRef : outOfRef}
        className="entry"
        dir="ltr"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => change(e.target.value)}
        onFocus={(e) => e.target.select()}
        aria-invalid={error !== null}
        aria-describedby={`${id}-${name}-error`}
      />
      <p
        id={`${id}-${name}-error`}
        className="min-h-5 text-sm font-semibold leading-5"
        aria-live="polite"
      >
        {error}
      </p>
    </div>
  );

  return (
    <form
      className="flex flex-col items-center gap-1.5"
      onSubmit={submit}
      onKeyDown={onKeyDown}
      aria-label={`تعديل ${part.label}`}
      noValidate
    >
      {canRename ? (
        <input
          ref={labelRef}
          className="h-11 w-36 border-0 border-b-2 border-current bg-transparent text-center font-display text-base font-bold"
          aria-label="اسم الجزء"
          aria-invalid={labelError !== null}
          value={label}
          maxLength={24}
          onChange={(e) => setLabel(e.target.value)}
        />
      ) : (
        <h2 className="font-display text-lg font-bold">{part.label}</h2>
      )}
      <div className="flex items-start justify-center">
        {field('got', 'جبت', got, setGot, gotError)}
        {field('outOf', 'من', outOf, setOutOf, outOfError)}
      </div>
      <div className="flex gap-2">
        <button type="submit" className="btn btn-solid">
          تمام
        </button>
        <button type="button" className="btn-link justify-center text-sm font-semibold" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </form>
  );
}
