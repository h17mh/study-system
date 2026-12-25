import { useState } from 'react';
import { Link } from 'react-router';
import { store, type Entry } from '../../store';
import { undoToasts } from '../undo';
import { DragIcon, DropLine } from './DropLine';
import { AddRow, ColorPicker, SWATCH_COLORS, TextField, TrashButton } from './fields';
import { useDragSort } from './useDragSort';

export function addSubject(entries: Entry[], name: string) {
  const used = new Set(entries.map((e) => e.subject.color.toLowerCase()));
  const color =
    SWATCH_COLORS.find((c) => !used.has(c.toLowerCase())) ??
    SWATCH_COLORS[entries.length % SWATCH_COLORS.length]!;
  return store.addSubject(name, color);
}

/** The home page in edit mode: rename, recolour, reorder, add and delete. */
export function SubjectListEditor({ entries }: { entries: Entry[] }) {
  const [painting, setPainting] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const drag = useDragSort(
    'subject',
    (id, drop) => store.moveSubject(id, drop.index),
    (id, step) => {
      const index = entries.findIndex((e) => e.subject.id === id) + step;
      if (index < 0 || index >= entries.length) return;
      store.moveSubject(id, index);
      setSaid(`المادة بقت رقم ${index + 1} من ${entries.length}`);
    },
  );

  return (
    <div data-editor="">
      <p className="mb-4 text-[15px] text-muted">
        الرئيسية بتترتب بميعاد الامتحان. ترتيبك هنا للي من غير ميعاد ولشريط المواد.
      </p>
      <ul className="m-0 list-none p-0" data-drop="subject" data-list="subjects">
        {entries.map(({ subject }) => (
          <li key={subject.id} {...drag.row(subject.id)} className="border-t-2 border-ink py-3">
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <button {...drag.handle(subject.id, subject.name)}>
                <DragIcon />
              </button>
              <button
                type="button"
                className="quiet-btn icon"
                aria-label={`لون ${subject.name}`}
                aria-expanded={painting === subject.id}
                onClick={() => setPainting(painting === subject.id ? null : subject.id)}
              >
                <span
                  className="block size-8 rounded-full border-2 border-ink"
                  style={{ background: subject.color }}
                />
              </button>
              <TextField
                className="!w-auto flex-1 font-display text-lg font-bold"
                label="اسم المادة"
                maxLength={60}
                value={subject.name}
                onChange={(name) => store.editSubject(subject.id, { name })}
              />
              <Link to={`/s/${subject.id}`} state={{ edit: true }} className="quiet-btn">
                محاضراتها
              </Link>
              <TrashButton
                label={`امسح ${subject.name}`}
                onClick={() => undoToasts.offer(subject.name, store.deleteSubject(subject.id))}
              />
            </div>
            {painting === subject.id && (
              <div className="ps-[52px] pt-2">
                <ColorPicker
                  value={subject.color}
                  onChange={(color) => store.editSubject(subject.id, { color })}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="border-t-2 border-ink pt-2">
        <AddRow
          label="مادة جديدة"
          action="أضف مادة"
          maxLength={60}
          onAdd={(name) => addSubject(entries, name)}
        />
      </div>
      <DropLine at={drag.line} />
      <p className="sr-only" role="status">
        {said}
      </p>
    </div>
  );
}
