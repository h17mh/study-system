import { motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { summarize, type GradePart } from '../lib/grades';
import { store, type Subject, type SubjectState } from '../store';
import { mergeAllFinals, mergeFinalPart, splitFinalParts, splittablePart } from '../store/store';
import { ExamDate } from './ExamDate';
import { GradeRing } from './ring/GradeRing';
import { PartsList } from './ring/PartsList';
import { Verdict, verdictText } from './ring/Verdict';

const UNDO_MS = 6000;

/** Short names are set huge; longer ones shrink until their longest word fits. */
function titleSize(name: string): string | undefined {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length));
  return longest <= 3 ? undefined : `min(clamp(56px, 10vw, 148px), ${(145 / longest).toFixed(1)}cqw)`;
}

export function GradeHero({
  subject,
  state,
  nav,
}: {
  subject: Subject;
  state: SubjectState;
  nav: ReactNode;
}) {
  const { grades, targetPercent, gradesConfirmed } = state;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [undo, setUndo] = useState<GradePart[] | null>(null);
  const opener = useRef<HTMLElement | SVGElement | null>(null);
  const [shown, setShown] = useState(subject.id);

  // The hero stays mounted between subjects; what was open does not carry over.
  if (shown !== subject.id) {
    setShown(subject.id);
    setEditingId(null);
    setHovered(null);
    setUndo(null);
  }

  const summary = summarize(grades, targetPercent);
  const editing = grades.find((p) => p.id === editingId && p.enabled) ?? null;
  const midterm = grades.find((p) => p.kind === 'midterm');
  const midOn = midterm?.enabled ?? false;
  const finals = grades.filter((p) => p.kind === 'final');
  const split = finals.length > 1;
  const verdict = verdictText(summary, split);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const open = (partId: string) => {
    const focused = document.activeElement;
    if (!editingId && (focused instanceof HTMLElement || focused instanceof SVGElement)) {
      opener.current = focused;
    }
    setEditingId(partId);
  };

  const closeEditor = () => {
    const partId = editingId;
    setEditingId(null);
    // Focus goes back where it came from once the editor has unmounted.
    requestAnimationFrame(() => {
      const from = opener.current;
      const fallback = document.querySelector<SVGElement>(`[data-part="${partId}"]`);
      (from?.isConnected && from !== document.body ? from : fallback)?.focus({
        preventScroll: true,
      });
    });
  };

  const splitFinal = () => {
    const result = splitFinalParts(grades);
    if (!result) return;
    setUndo(null);
    store.setGrades(subject.id, result.parts);
    open(result.added);
  };

  const merge = () => {
    const next = editing?.kind === 'final' ? mergeFinalPart(grades, editing.id) : mergeAllFinals(grades);
    setUndo(grades);
    setEditingId(null);
    store.setGrades(subject.id, next);
  };

  return (
    <header className="field bare relative isolate flex flex-col px-3 pb-16 pt-3 sm:px-6 lg:min-h-[calc(100svh-104px)] lg:px-10 lg:pt-6">
      <motion.div
        key={subject.id}
        layoutId={`field-${subject.id}`}
        className="backdrop"
        style={{ borderRadius: 0 }}
        aria-hidden="true"
      />
      {nav}

      <div className="mx-auto grid w-full max-w-[1280px] gap-y-2 lg:my-auto lg:grid-cols-[minmax(0,1fr)_440px_minmax(0,1fr)] lg:items-center lg:gap-x-12 lg:gap-y-0">
        <div className="flex min-w-0 flex-col items-start px-1 [container-type:inline-size] lg:col-start-1 lg:row-start-1 lg:px-0">
          <h1
            className="max-w-full font-display text-[56px] font-extrabold leading-[0.95] tracking-tight [overflow-wrap:anywhere] lg:text-[clamp(96px,10vw,148px)]"
            style={{ fontSize: titleSize(subject.name) }}
          >
            <bdi dir="auto">{subject.name}</bdi>
          </h1>
          {subject.fullName && (
            <p className="mt-1 text-sm font-medium lg:mt-4 lg:text-lg">
              <bdi dir="auto">{subject.fullName}</bdi>
            </p>
          )}
          <div className="mt-2 lg:mt-10">
            <ExamDate
              key={subject.id}
              date={state.examDate}
              onChange={(date) => store.setExamDate(subject.id, date)}
            />
          </div>
        </div>

        <div className="mt-1 flex flex-col gap-4 lg:col-start-2 lg:row-start-1 lg:mt-0">
          <motion.div key={subject.id} layoutId={`ring-${subject.id}`}>
          <GradeRing
            parts={grades}
            summary={summary}
            target={targetPercent}
            targetText={`${targetPercent} في المية. ${verdict.headline}`}
            confirmed={gradesConfirmed}
            editing={editing}
            highlighted={editingId ?? hovered}
            onOpen={open}
            onHover={setHovered}
            onTarget={(percent) => store.setTarget(subject.id, percent)}
            onConfirm={() => {
              store.confirmGrades(subject.id);
              requestAnimationFrame(() =>
                document.querySelector<SVGElement>('[data-part]')?.focus({ preventScroll: true }),
              );
            }}
            onSave={(values) => {
              if (editingId) store.savePart(subject.id, editingId, values);
              setUndo(null);
              closeEditor();
            }}
            onCancel={closeEditor}
          />
          </motion.div>
          <Verdict summary={summary} target={targetPercent} splitFinal={split} />
        </div>

        <div className="flex flex-col gap-2 lg:col-start-3 lg:row-start-1 lg:gap-4">
          <PartsList
            parts={grades}
            summary={summary}
            highlighted={editingId ?? hovered}
            onOpen={open}
            onHover={setHovered}
          />
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 lg:justify-start">
            <button
              type="button"
              role="switch"
              aria-checked={midOn}
              className="flex min-h-11 items-center gap-3 border-0 bg-transparent px-1 font-display text-[15px] font-semibold"
              onClick={() => {
                if (midOn && editing?.kind === 'midterm') setEditingId(null);
                setUndo(null);
                store.setMidterm(subject.id, !midOn);
              }}
            >
              <span className="switch-track" aria-hidden="true" />
              في ميد؟
            </button>
            {splittablePart(grades) && (
              <button type="button" className="btn" onClick={splitFinal}>
                قسّم الفاينل
              </button>
            )}
            {split && (
              <button type="button" className="btn-link text-sm font-semibold" onClick={merge}>
                {editing?.kind === 'final' ? 'ادمج الجزء ده' : 'ادمج الفاينل'}
              </button>
            )}
            {undo && (
              <button
                type="button"
                className="btn-link text-sm font-bold"
                onClick={() => {
                  store.setGrades(subject.id, undo);
                  setUndo(null);
                }}
              >
                تراجع
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
