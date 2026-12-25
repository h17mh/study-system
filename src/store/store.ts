/**
 * Every change the user can make, as writes to the saved state. Saving is done
 * by whoever subscribes (see sync.ts).
 */
import type { GradePart } from '../lib/grades';
import type { AppState, LectureEdit, SectionEdit, SubjectRecord, Theme } from '../shared/state';
import {
  buildCatalogue,
  FALLBACK_SECTION,
  lectureIds,
  reorder,
  sectionIds,
  subjectIds,
} from './catalogue';
import type { ContentSubject } from './content';

export const MAX_FINAL_PARTS = 4;
const FINAL_LABEL = 'الفاينل';

/** The ungraded final part with the most marks, if one can still be halved. */
export function splittablePart(parts: GradePart[]): GradePart | null {
  if (parts.filter((p) => p.kind === 'final').length >= MAX_FINAL_PARTS) return null;
  let best: GradePart | null = null;
  for (const p of parts) {
    if (p.kind !== 'final' || p.got !== null || p.outOf < 2) continue;
    if (!best || p.outOf >= best.outOf) best = p;
  }
  return best;
}

function freeId(parts: GradePart[]): string {
  let n = 2;
  while (parts.some((p) => p.id === `final-${n}`)) n += 1;
  return `final-${n}`;
}

export function splitFinalParts(parts: GradePart[]): { parts: GradePart[]; added: string } | null {
  const source = splittablePart(parts);
  if (!source) return null;
  const finals = parts.filter((p) => p.kind === 'final');
  const second = Math.floor(source.outOf / 2);
  const id = freeId(parts);
  const rename = finals.length === 1 && source.label === FINAL_LABEL;
  const label = rename ? `${FINAL_LABEL} 2` : `${FINAL_LABEL} ${finals.length + 1}`;
  const next = parts.flatMap((p) =>
    p.id === source.id
      ? [
          { ...p, outOf: p.outOf - second, label: rename ? `${FINAL_LABEL} 1` : p.label },
          { ...source, id, label, outOf: second, got: null },
        ]
      : [p],
  );
  return { parts: next, added: id };
}

/** Folds one final part into its neighbour; the total marks stay the same. */
export function mergeFinalPart(parts: GradePart[], id: string): GradePart[] {
  const finals = parts.filter((p) => p.kind === 'final');
  const index = finals.findIndex((p) => p.id === id);
  if (index < 0 || finals.length < 2) return parts;
  const gone = finals[index]!;
  const into = finals[index === 0 ? 1 : index - 1]!;
  return parts
    .filter((p) => p.id !== gone.id)
    .map((p) => {
      if (p.id !== into.id) return p;
      return {
        ...p,
        outOf: p.outOf + gone.outOf,
        // Half a final grade cannot stand for the whole, so both must exist.
        got: p.got !== null && gone.got !== null ? p.got + gone.got : null,
        // A lone final has no name of its own and cannot be renamed.
        label: finals.length === 2 ? FINAL_LABEL : p.label,
      };
    });
}

export function mergeAllFinals(parts: GradePart[]): GradePart[] {
  let next = parts;
  for (;;) {
    const finals = next.filter((p) => p.kind === 'final');
    if (finals.length < 2) return next;
    next = mergeFinalPart(next, finals[finals.length - 1]!.id);
  }
}

const newId = () => `u-${crypto.getRandomValues(new Uint32Array(2)).join('-')}`;

/** Reverses one deletion without touching anything done since. */
export type Undo = () => void;

export function createStudyStore(content: ContentSubject[], initial: AppState) {
  let state = initial;
  const listeners = new Set<() => void>();

  const set = (next: AppState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  const recordOf = (id: string): SubjectRecord => state.subjects[id] ?? {};

  const update = (subjectId: string, change: (r: SubjectRecord) => Partial<SubjectRecord>) => {
    const record = recordOf(subjectId);
    set({
      ...state,
      subjects: { ...state.subjects, [subjectId]: { ...record, ...change(record) } },
    });
  };

  const entryOf = (id: string) => buildCatalogue(content, state).find((e) => e.subject.id === id);
  const gradesOf = (id: string) => entryOf(id)?.state.grades ?? [];

  const editSection = (subjectId: string, sectionId: string, patch: SectionEdit) =>
    update(subjectId, (r) => ({
      sections: { ...r.sections, [sectionId]: { ...r.sections?.[sectionId], ...patch } },
    }));

  const editLecture = (subjectId: string, lectureId: string, patch: LectureEdit) =>
    update(subjectId, (r) => ({
      lectures: { ...r.lectures, [lectureId]: { ...r.lectures?.[lectureId], ...patch } },
    }));

  /** Adds or removes `deleted` on the named items. */
  const mark = (subjectId: string, sections: string[], lectures: string[], deleted: boolean) => {
    const apply = <T extends { deleted?: true }>(items: Record<string, T>, ids: string[]) => {
      const next = { ...items };
      for (const id of ids) {
        const { deleted: _, ...rest } = next[id] ?? ({} as T);
        next[id] = (deleted ? { ...rest, deleted: true } : rest) as T;
      }
      return next;
    };
    update(subjectId, (r) => ({
      sections: apply(r.sections ?? {}, sections),
      lectures: apply(r.lectures ?? {}, lectures),
    }));
  };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Adopts a state that came from the server. */
    replace: set,

    setTheme(theme: Theme) {
      set({ ...state, theme });
    },

    confirmGrades(subjectId: string) {
      update(subjectId, () => ({ gradesConfirmed: true, grades: gradesOf(subjectId) }));
    },

    /** Callers validate first; this only writes. */
    savePart(subjectId: string, partId: string, values: Pick<GradePart, 'got' | 'outOf' | 'label'>) {
      const grades = gradesOf(subjectId).map((p) => (p.id === partId ? { ...p, ...values } : p));
      update(subjectId, () => ({ gradesConfirmed: true, grades }));
    },

    setMidterm(subjectId: string, enabled: boolean) {
      const parts = gradesOf(subjectId);
      if (parts.some((p) => p.kind === 'midterm')) {
        const grades = parts.map((p) => (p.kind === 'midterm' ? { ...p, enabled } : p));
        update(subjectId, () => ({ grades }));
        return;
      }
      const mid: GradePart = {
        id: 'mid',
        kind: 'midterm',
        label: 'الميد',
        outOf: 20,
        got: null,
        enabled,
      };
      const at = parts.findIndex((p) => p.kind === 'final');
      update(subjectId, () => ({ grades: [...parts.slice(0, at), mid, ...parts.slice(at)] }));
    },

    setGrades(subjectId: string, grades: GradePart[]) {
      update(subjectId, () => ({ grades }));
    },

    setTarget(subjectId: string, percent: number) {
      const targetPercent = Math.min(100, Math.max(0, Math.round(percent)));
      if (recordOf(subjectId).targetPercent === targetPercent) return;
      update(subjectId, () => ({ targetPercent }));
    },

    setExamDate(subjectId: string, examDate: string | null) {
      update(subjectId, () => ({ examDate }));
    },

    setLectureDone(subjectId: string, lectureId: string, done: boolean) {
      update(subjectId, (r) => ({ done: { ...r.done, [lectureId]: done } }));
    },

    addSubject(name: string, color: string): string {
      const id = newId();
      update(id, () => ({ added: true, fields: { name, fullName: '', color } }));
      return id;
    },

    editSubject(subjectId: string, fields: SubjectRecord['fields']) {
      update(subjectId, (r) => ({ fields: { ...r.fields, ...fields } }));
    },

    deleteSubject(subjectId: string): Undo {
      update(subjectId, () => ({ deleted: true }));
      return () => {
        const { deleted: _, ...record } = recordOf(subjectId);
        set({ ...state, subjects: { ...state.subjects, [subjectId]: record } });
      };
    },

    moveSubject(subjectId: string, index: number) {
      const visible = (id: string) => !recordOf(id).deleted;
      set({
        ...state,
        subjectOrder: reorder(subjectIds(content, state), subjectId, index, visible),
      });
    },

    addSection(subjectId: string, title: string): string {
      const id = newId();
      editSection(subjectId, id, { added: true, title, marks: null });
      return id;
    },

    editSection,

    /** The section goes with the lectures it holds now. */
    deleteSection(subjectId: string, sectionId: string): Undo {
      const section = entryOf(subjectId)?.subject.sections.find((s) => s.id === sectionId);
      const lectures = section?.lectures.map((l) => l.id) ?? [];
      mark(subjectId, [sectionId], lectures, true);
      return () => mark(subjectId, [sectionId], lectures, false);
    },

    moveSection(subjectId: string, sectionId: string, index: number) {
      const sections = recordOf(subjectId).sections ?? {};
      const order = reorder(
        sectionIds(content, state, subjectId),
        sectionId,
        index,
        (id) => !sections[id]?.deleted,
      );
      update(subjectId, () => ({ sectionOrder: order }));
    },

    addLecture(subjectId: string, sectionId: string, title: string): string {
      const id = newId();
      editLecture(subjectId, id, { added: true, title, section: sectionId });
      return id;
    },

    editLecture,

    deleteLecture(subjectId: string, lectureId: string): Undo {
      mark(subjectId, [], [lectureId], true);
      return () => mark(subjectId, [], [lectureId], false);
    },

    moveLecture(subjectId: string, lectureId: string, toSection: string, index: number) {
      if (toSection === FALLBACK_SECTION) return;
      const lectures = recordOf(subjectId).lectures ?? {};
      const order = reorder(
        lectureIds(content, state, subjectId, toSection),
        lectureId,
        index,
        (id) => !lectures[id]?.deleted,
      );
      update(subjectId, (r) => ({
        lectures: {
          ...r.lectures,
          [lectureId]: { ...r.lectures?.[lectureId], section: toSection },
        },
        lectureOrder: { ...r.lectureOrder, [toSection]: order },
      }));
    },
  };
}

export type StudyStore = ReturnType<typeof createStudyStore>;
