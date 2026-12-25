import { useState } from 'react';
import { store, type Lecture, type Priority, type Section, type Subject } from '../../store';
import { FALLBACK_SECTION } from '../../store/catalogue';
import { undoToasts } from '../undo';
import { DragIcon, DropLine } from './DropLine';
import { AddRow, ColorPicker, MarksField, TextField, TrashButton } from './fields';
import { useDragSort } from './useDragSort';

/** The edit view of one subject: its name and colour, sections and lectures. */
export function SubjectEditor({ subject, onDelete }: { subject: Subject; onDelete: () => void }) {
  const [said, setSaid] = useState('');
  const sid = subject.id;
  const real = subject.sections.filter((s) => s.id !== FALLBACK_SECTION);

  const placeOf = (lectureId: string) => {
    for (const section of subject.sections) {
      const index = section.lectures.findIndex((l) => l.id === lectureId);
      if (index >= 0) return { section, index };
    }
    return null;
  };

  const sections = useDragSort(
    'section',
    (id, drop) => store.moveSection(sid, id, drop.index),
    (id, step) => {
      const index = real.findIndex((s) => s.id === id) + step;
      if (index < 0 || index >= real.length) return;
      store.moveSection(sid, id, index);
      setSaid(`القسم بقى رقم ${index + 1} من ${real.length}`);
    },
  );

  const lectures = useDragSort(
    'lecture',
    (id, drop) => store.moveLecture(sid, id, drop.list, drop.index),
    (id, step) => {
      const at = placeOf(id);
      if (!at) return;
      let { index } = at;
      let section = at.section;
      index += step;
      // Past either end the lecture carries on into the neighbouring section.
      if (section.id === FALLBACK_SECTION || index < 0 || index >= section.lectures.length) {
        const next = real[real.findIndex((s) => s.id === section.id) + step];
        const target = section.id === FALLBACK_SECTION ? real[real.length - 1] : next;
        if (!target || (section.id === FALLBACK_SECTION && step > 0)) return;
        section = target;
        index = step < 0 ? target.lectures.length : 0;
      }
      store.moveLecture(sid, id, section.id, index);
      setSaid(`المحاضرة بقت رقم ${index + 1} في ${section.title}`);
    },
  );

  const lectureRow = (section: Section, lecture: Lecture) => (
    <li key={lecture.id} {...lectures.row(lecture.id)} className="border-b border-rule py-2">
      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <button {...lectures.handle(lecture.id, lecture.title)}>
          <DragIcon />
        </button>
        <TextField
          className="!w-auto flex-1"
          label="اسم المحاضرة"
          maxLength={300}
          value={lecture.title}
          onChange={(title) => store.editLecture(sid, lecture.id, { title })}
        />
        <TrashButton
          className="sm:order-last"
          label={`امسح ${lecture.title}`}
          onClick={() =>
            undoToasts.offer(lecture.title, store.deleteLecture(sid, lecture.id))
          }
        />
        <div className="flex w-full gap-2 ps-[52px] sm:w-auto sm:ps-0">
          <select
            className="text-input text-sm"
            aria-label={`أولوية ${lecture.title}`}
            value={lecture.priority ?? ''}
            onChange={(e) =>
              store.editLecture(sid, lecture.id, {
                priority: (e.target.value || null) as Priority | null,
              })
            }
          >
            <option value="">من غير أولوية</option>
            <option value="must">لازم</option>
            <option value="important">مهمة</option>
            <option value="last">للآخر</option>
          </select>
          <select
            className="text-input max-w-36 flex-1 text-sm sm:flex-none"
            aria-label={`قسم ${lecture.title}`}
            value={section.id}
            onChange={(e) => {
              const to = real.find((s) => s.id === e.target.value);
              if (to) store.moveLecture(sid, lecture.id, to.id, to.lectures.length);
            }}
          >
            {section.id === FALLBACK_SECTION && (
              <option value={FALLBACK_SECTION}>{section.title}</option>
            )}
            {real.map((s) => (
              <option key={s.id} value={s.id}>
                {s.shortTitle}
              </option>
            ))}
          </select>
        </div>
      </div>
    </li>
  );

  const block = (section: Section) => {
    const fixed = section.id === FALLBACK_SECTION;
    return (
      <div
        key={section.id}
        {...(fixed ? {} : sections.row(section.id))}
        data-section-editor={section.id}
        className="border-t-2 border-ink py-4"
      >
        {fixed ? (
          <h3 className="font-display text-xl font-bold">{section.title}</h3>
        ) : (
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <button {...sections.handle(section.id, section.title)}>
              <DragIcon />
            </button>
            <TextField
              className="!w-auto flex-1 font-display text-lg font-bold"
              label="اسم القسم"
              maxLength={200}
              value={section.title}
              onChange={(title) => store.editSection(sid, section.id, { title, shortTitle: title })}
            />
            <TrashButton
              className="sm:order-last"
              label={`امسح قسم ${section.title}`}
              onClick={() => undoToasts.offer(section.title, store.deleteSection(sid, section.id))}
            />
            <div className="flex w-full items-center gap-3 ps-[52px] sm:w-auto sm:ps-0">
              <label className="flex items-center gap-2 text-sm font-semibold">
                درجاته
                <MarksField
                  label={`درجات ${section.title}`}
                  value={section.marks}
                  onChange={(marks) => store.editSection(sid, section.id, { marks })}
                />
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="check"
                  checked={section.marksEstimated}
                  onChange={(e) =>
                    store.editSection(sid, section.id, { marksEstimated: e.target.checked })
                  }
                />
                تقدير
              </label>
            </div>
          </div>
        )}
        <div data-drop={fixed ? undefined : 'lecture'} data-list={section.id} className="lg:ps-12">
          <ul className="m-0 min-h-2 list-none p-0">
            {section.lectures.map((lecture) => lectureRow(section, lecture))}
          </ul>
          {!fixed && (
            <AddRow
              label="محاضرة جديدة"
              action="أضف"
              maxLength={300}
              onAdd={(title) => store.addLecture(sid, section.id, title)}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <div data-editor="">
      <div className="mb-8 rounded-3xl bg-tint p-4 lg:p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">
            اسم المادة
            <TextField
              label="اسم المادة"
              maxLength={60}
              value={subject.name}
              onChange={(name) => store.editSubject(sid, { name })}
            />
          </label>
          <label className="text-sm font-semibold">
            الاسم الكامل
            <TextField
              label="الاسم الكامل"
              maxLength={200}
              required={false}
              value={subject.fullName}
              onChange={(fullName) => store.editSubject(sid, { fullName })}
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <ColorPicker value={subject.color} onChange={(color) => store.editSubject(sid, { color })} />
          <button type="button" className="quiet-btn" onClick={onDelete}>
            امسح المادة
          </button>
        </div>
      </div>

      <div data-drop="section" data-list="sections">
        {real.map(block)}
      </div>
      {subject.sections.filter((s) => s.id === FALLBACK_SECTION).map(block)}
      <div className="border-t-2 border-ink pt-2">
        <AddRow
          label="قسم جديد"
          action="أضف قسم"
          maxLength={200}
          onAdd={(title) => store.addSection(sid, title)}
        />
      </div>

      <DropLine at={sections.line ?? lectures.line} />
      <p className="sr-only" role="status">
        {said}
      </p>
    </div>
  );
}
