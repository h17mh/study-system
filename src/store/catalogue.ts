/**
 * What the screen shows: `content/` with the user's saved state laid over it.
 * Pure. New content appears by itself; deleted items stay deleted because they
 * are remembered by id; progress is keyed by id and never rewritten.
 */
import type { GradePart } from '../lib/grades';
import { daysUntil } from '../lib/dates';
import { applyOrder } from '../shared/merge';
import type { AppState, LectureEdit, SubjectRecord } from '../shared/state';
import type { ContentSubject, Lecture, Section } from './content';

export const DEFAULT_TARGET = 75;
export const DEFAULT_COLOR = '#2563EB';
/** Holds live lectures whose own section is gone. Not stored, not editable. */
export const FALLBACK_SECTION = '_new';

export interface Subject {
  id: string;
  name: string;
  fullName: string;
  color: string;
  sectionsNote: string | null;
  note: string | null;
  sections: Section[];
}

export interface SubjectState {
  grades: GradePart[];
  gradesConfirmed: boolean;
  targetPercent: number;
  examDate: string | null;
  /** Ids of finished lectures. */
  done: Record<string, boolean>;
}

export interface Entry {
  subject: Subject;
  state: SubjectState;
}

export const defaultGrades = (): GradePart[] => [
  { id: 'cw', kind: 'coursework', label: 'الكورس ورك', outOf: 40, got: null, enabled: true },
  { id: 'mid', kind: 'midterm', label: 'الميد', outOf: 20, got: null, enabled: true },
  { id: 'final', kind: 'final', label: 'الفاينل', outOf: 40, got: null, enabled: true },
];

const recordOf = (state: AppState, id: string): SubjectRecord =>
  (Object.hasOwn(state.subjects, id) ? state.subjects[id] : undefined) ?? {};

/** Every subject id in the user's order, deleted ones included. */
export function subjectIds(content: ContentSubject[], state: AppState): string[] {
  const fromContent = content.map((s) => s.id);
  const added = Object.keys(state.subjects).filter(
    (id) => state.subjects[id]!.added && !fromContent.includes(id),
  );
  return applyOrder([...fromContent, ...added], state.subjectOrder);
}

/** Every section id of a subject in order, deleted ones included. */
export function sectionIds(content: ContentSubject[], state: AppState, subjectId: string) {
  const record = recordOf(state, subjectId);
  const fromContent = content.find((s) => s.id === subjectId)?.sections.map((s) => s.id) ?? [];
  const added = Object.entries(record.sections ?? {})
    .filter(([id, edit]) => edit.added && !fromContent.includes(id))
    .map(([id]) => id);
  return applyOrder([...fromContent, ...added], record.sectionOrder);
}

interface Placed {
  lecture: Lecture;
  section: string;
  deleted: boolean;
}

/** Every lecture with the section it belongs to, in natural order. */
function placedLectures(base: ContentSubject | undefined, record: SubjectRecord): Placed[] {
  const edits = record.lectures ?? {};
  const editOf = (id: string): LectureEdit => (Object.hasOwn(edits, id) ? edits[id]! : {});
  const place = (lecture: Lecture, home: string): Placed => {
    const edit = editOf(lecture.id);
    return {
      lecture: {
        ...lecture,
        title: edit.title ?? lecture.title,
        priority: edit.priority === undefined ? lecture.priority : edit.priority,
      },
      section: edit.section ?? home,
      deleted: edit.deleted ?? false,
    };
  };
  const fromContent = (base?.sections ?? []).flatMap((section) =>
    section.lectures.map((lecture) => place(lecture, section.id)),
  );
  const known = new Set(fromContent.map((p) => p.lecture.id));
  const added = Object.entries(edits)
    .filter(([id, edit]) => edit.added && !known.has(id))
    .map(([id, edit]) =>
      place(
        { id, title: edit.title ?? '', priority: null, marksLabel: null, lesson: null },
        FALLBACK_SECTION,
      ),
    );
  return [...fromContent, ...added];
}

function liveSectionIds(content: ContentSubject[], state: AppState, subjectId: string) {
  const edits = recordOf(state, subjectId).sections ?? {};
  return sectionIds(content, state, subjectId).filter((id) => !edits[id]?.deleted);
}

/** Every lecture id of one section in order, deleted ones included. */
export function lectureIds(
  content: ContentSubject[],
  state: AppState,
  subjectId: string,
  sectionId: string,
): string[] {
  const record = recordOf(state, subjectId);
  const live = new Set(liveSectionIds(content, state, subjectId));
  const natural = placedLectures(content.find((s) => s.id === subjectId), record)
    .filter((p) => (live.has(p.section) ? p.section : FALLBACK_SECTION) === sectionId)
    .map((p) => p.lecture.id);
  return applyOrder(natural, record.lectureOrder?.[sectionId]);
}

function buildEntry(content: ContentSubject[], state: AppState, id: string): Entry {
  const base = content.find((s) => s.id === id);
  const record = recordOf(state, id);
  const placed = placedLectures(base, record).filter((p) => !p.deleted);
  const byId = new Map(placed.map((p) => [p.lecture.id, p.lecture]));
  const lecturesOf = (sectionId: string) =>
    lectureIds(content, state, id, sectionId).flatMap((l) => byId.get(l) ?? []);

  const sections: Section[] = liveSectionIds(content, state, id).map((sectionId) => {
    const original = base?.sections.find((s) => s.id === sectionId);
    const edit = record.sections?.[sectionId] ?? {};
    const title = edit.title ?? original?.title ?? '';
    return {
      id: sectionId,
      title,
      shortTitle: edit.shortTitle ?? edit.title ?? original?.shortTitle ?? title,
      marks: edit.marks === undefined ? (original?.marks ?? null) : edit.marks,
      marksEstimated: edit.marksEstimated ?? original?.marksEstimated ?? false,
      lectures: lecturesOf(sectionId),
    };
  });

  const orphans = lecturesOf(FALLBACK_SECTION);
  if (orphans.length > 0) {
    sections.push({
      id: FALLBACK_SECTION,
      title: 'من غير قسم',
      shortTitle: 'من غير قسم',
      marks: null,
      marksEstimated: false,
      lectures: orphans,
    });
  }

  return {
    subject: {
      id,
      name: record.fields?.name ?? base?.name ?? '',
      fullName: record.fields?.fullName ?? base?.fullName ?? '',
      color: record.fields?.color ?? base?.color ?? DEFAULT_COLOR,
      sectionsNote: base?.sectionsNote ?? null,
      note: base?.note ?? null,
      sections,
    },
    state: {
      grades: record.grades ?? base?.grades ?? defaultGrades(),
      gradesConfirmed: record.gradesConfirmed ?? false,
      targetPercent: record.targetPercent ?? DEFAULT_TARGET,
      examDate: record.examDate === undefined ? (base?.examDate ?? null) : record.examDate,
      done: record.done ?? {},
    },
  };
}

/** The live subjects, in the user's order. */
export function buildCatalogue(content: ContentSubject[], state: AppState): Entry[] {
  return subjectIds(content, state)
    .filter((id) => !recordOf(state, id).deleted)
    .map((id) => buildEntry(content, state, id));
}

/**
 * Upcoming exams nearest first, then past ones (latest first), then those with
 * no date. Ties keep the user's order.
 */
export function byExam(entries: Entry[], now: Date): Entry[] {
  const key = (entry: Entry): [number, number] => {
    const days = daysUntil(entry.state.examDate, now);
    if (days === null) return [2, 0];
    return days >= 0 ? [0, days] : [1, -days];
  };
  return entries
    .map((entry) => ({ entry, key: key(entry) }))
    .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1])
    .map((x) => x.entry);
}

/** The first unfinished lecture of the nearest subject whose exam is not over. */
export function todayPick(entries: Entry[], now: Date): { entry: Entry; lecture: Lecture } | null {
  for (const entry of byExam(entries, now)) {
    const days = daysUntil(entry.state.examDate, now);
    if (days !== null && days < 0) continue;
    const lecture = entry.subject.sections
      .flatMap((s) => s.lectures)
      .find((l) => !entry.state.done[l.id]);
    if (lecture) return { entry, lecture };
  }
  return null;
}

/**
 * Moves `id` to `index` among the visible ids of `all`. Hidden ids keep their
 * places, so undoing a deletion puts an item back where it was.
 */
export function reorder(
  all: string[],
  id: string,
  index: number,
  visible: (id: string) => boolean,
): string[] {
  const rest = all.filter((x) => x !== id);
  const before = rest.filter(visible)[Math.max(0, index)];
  const at = before === undefined ? rest.length : rest.indexOf(before);
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}
