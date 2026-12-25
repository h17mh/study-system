import { describe, expect, it } from 'vitest';
import { emptyState, isState, type AppState } from '../shared/state';
import { buildCatalogue, byExam, FALLBACK_SECTION, todayPick } from './catalogue';
import type { ContentSubject } from './content';
import { fixture as content } from './fixture';
import { createStudyStore, mergeAllFinals, mergeFinalPart, splitFinalParts } from './store';

const make = (state: AppState = emptyState()) => createStudyStore(content, state);
type Store = ReturnType<typeof make>;

const view = (store: Store, source: ContentSubject[] = content) =>
  buildCatalogue(source, store.getState());
const entry = (store: Store, id: string, source?: ContentSubject[]) =>
  view(store, source).find((e) => e.subject.id === id)!;
const sections = (store: Store, id = 'math', source?: ContentSubject[]) =>
  entry(store, id, source).subject.sections.map((s) => s.id);
const lectures = (store: Store, section: string, id = 'math', source?: ContentSubject[]) =>
  entry(store, id, source)
    .subject.sections.find((s) => s.id === section)!
    .lectures.map((l) => l.id);
const grades = (store: Store) => entry(store, 'math').state.grades;

/** A later version of `content/`, edited by `change`. */
function updated(change: (all: ContentSubject[]) => void): ContentSubject[] {
  const next = structuredClone(content);
  change(next);
  return next;
}
const addLecture = (all: ContentSubject[], id: string, section: string, at: number) =>
  all
    .find((s) => s.id === 'math')!
    .sections.find((s) => s.id === section)!
    .lectures.splice(at, 0, {
      id,
      title: 'new',
      priority: null,
      marksLabel: null,
      lesson: null,
    });

describe('grades', () => {
  it('keeps the midterm grade while the midterm is switched off', () => {
    const store = make();
    store.savePart('math', 'mid', { got: 15, outOf: 20, label: 'الميد' });
    store.setMidterm('math', false);
    expect(grades(store).find((p) => p.id === 'mid')).toMatchObject({ enabled: false, got: 15 });
    store.setMidterm('math', true);
    expect(grades(store).find((p) => p.id === 'mid')).toMatchObject({ enabled: true, got: 15 });
  });

  it('splits and merges the final without changing its marks', () => {
    const split = splitFinalParts(grades(make()))!;
    expect(split.parts.filter((p) => p.kind === 'final').map((p) => [p.label, p.outOf])).toEqual([
      ['الفاينل 1', 20],
      ['الفاينل 2', 20],
    ]);
    expect(mergeAllFinals(split.parts).filter((p) => p.kind === 'final')).toMatchObject([
      { label: 'الفاينل', outOf: 40, got: null },
    ]);
  });

  it('names a lone final back after custom names are merged away', () => {
    const split = splitFinalParts(grades(make()))!;
    const named = split.parts.map((p) => (p.id === split.added ? { ...p, label: 'نظري' } : p));
    expect(mergeFinalPart(named, 'final').filter((p) => p.kind === 'final')).toMatchObject([
      { label: 'الفاينل', outOf: 40 },
    ]);
  });

  it('does not split a final that already has its grade', () => {
    const graded = grades(make()).map((p) => (p.id === 'final' ? { ...p, got: 30 } : p));
    expect(splitFinalParts(graded)).toBeNull();
  });
});

describe('content merge', () => {
  it('stores nothing until something is changed, and every change stays valid', () => {
    const store = make();
    expect(view(store).map((e) => e.subject.id)).toEqual(['math', 'physics', 'chem', 'bio']);
    expect(store.getState()).toEqual(emptyState());
    store.confirmGrades('math');
    store.setTarget('math', 80);
    store.setExamDate('math', '2027-01-05');
    store.editSubject('bio', { color: '#123456' });
    store.moveLecture('math', 'l2', 'ch2', 0);
    store.addSubject('مادة', '#000000');
    expect(isState(store.getState())).toBe(true);
  });

  it('keeps progress and edits while new content still appears', () => {
    const store = make();
    store.setLectureDone('math', 'l3', true);
    store.editLecture('math', 'we', { title: 'renamed' });
    store.moveLecture('math', 'l2', 'ch1', 0);
    const next = updated((all) => addLecture(all, 'l99', 'ch1', 1));

    expect(lectures(store, 'ch1', 'math', next)).toEqual(['l2', 'l3', 'l99', 'we']);
    const math = entry(store, 'math', next);
    expect(math.state.done.l3).toBe(true);
    expect(math.subject.sections[0]!.lectures.find((l) => l.id === 'we')!.title).toBe('renamed');
  });

  it('follows content for what was never edited', () => {
    const store = make();
    store.editSection('math', 'ch1', { marks: 25 });
    const next = updated((all) => {
      all[0]!.sections[0]!.title = 'new title';
      all[0]!.sections[0]!.marks = 1;
    });
    expect(entry(store, 'math', next).subject.sections[0]).toMatchObject({
      title: 'new title',
      marks: 25,
    });
  });

  it('does not resurrect deleted items after a content update', () => {
    const store = make();
    store.deleteLecture('math', 'we');
    store.deleteSection('math', 'ch2');
    store.deleteSubject('physics');
    const next = updated((all) => addLecture(all, 'l99', 'ch1', 0));

    expect(lectures(store, 'ch1', 'math', next)).toEqual(['l99', 'l3', 'l2']);
    expect(sections(store, 'math', next)).not.toContain('ch2');
    expect(view(store, next).map((e) => e.subject.id)).not.toContain('physics');
  });

  it('shows a new lecture whose section was deleted', () => {
    const store = make();
    store.deleteSection('math', 'ch2');
    const next = updated((all) => addLecture(all, 'l99', 'ch2', 1));
    expect(lectures(store, FALLBACK_SECTION, 'math', next)).toEqual(['l99']);
  });
});

describe('undo', () => {
  it('puts a lecture back with its tick and position', () => {
    const store = make();
    store.setLectureDone('math', 'we', true);
    const before = lectures(store, 'ch1');
    const undo = store.deleteLecture('math', 'we');
    expect(lectures(store, 'ch1')).not.toContain('we');
    undo();
    expect(lectures(store, 'ch1')).toEqual(before);
    expect(entry(store, 'math').state.done.we).toBe(true);
  });

  it('keeps the position when the list is reordered before undoing', () => {
    const store = make();
    const undo = store.deleteLecture('math', 'we');
    store.moveLecture('math', 'l2', 'ch1', 0);
    undo();
    expect(lectures(store, 'ch1')).toEqual(['l2', 'l3', 'we']);
  });

  it('restores a section with its lectures, and only what that deletion removed', () => {
    const store = make();
    store.deleteLecture('math', 'we');
    const before = sections(store);
    const undo = store.deleteSection('math', 'ch1');
    undo();
    expect(sections(store)).toEqual(before);
    expect(lectures(store, 'ch1')).toEqual(['l3', 'l2']);
  });

  it('restores a whole added subject with grades, ticks and position', () => {
    const store = make();
    const id = store.addSubject('OS', '#000000');
    const section = store.addSection(id, 'S1');
    const lecture = store.addLecture(id, section, 'L1');
    store.setLectureDone(id, lecture, true);
    store.savePart(id, 'cw', { got: 30, outOf: 40, label: 'الكورس ورك' });
    store.moveSubject(id, 1);
    const before = view(store);

    const undo = store.deleteSubject(id);
    store.setTarget('math', 90);
    undo();

    expect(entry(store, id)).toEqual(before.find((e) => e.subject.id === id));
    expect(view(store).map((e) => e.subject.id)).toEqual(before.map((e) => e.subject.id));
    expect(entry(store, 'math').state.targetPercent).toBe(90);
  });
});

describe('ordering', () => {
  it('moves lectures within and between sections, and sections and subjects', () => {
    const store = make();
    store.moveLecture('math', 'l3', 'ch1', 2);
    expect(lectures(store, 'ch1')).toEqual(['we', 'l2', 'l3']);
    store.moveLecture('math', 'l3', 'ch2', 0);
    expect(lectures(store, 'ch1')).toEqual(['we', 'l2']);
    expect(lectures(store, 'ch2')).toEqual(['l3', 'l4']);
    store.moveSection('math', 'ch2', 0);
    expect(sections(store).slice(0, 2)).toEqual(['ch2', 'ch1']);
    store.moveSubject('bio', 0);
    expect(view(store).map((e) => e.subject.id)).toEqual(['bio', 'math', 'physics', 'chem']);
  });

  it('sorts upcoming exams first, then past, then undated', () => {
    const store = make();
    store.setExamDate('physics', '2026-12-30');
    store.setExamDate('chem', '2026-12-27');
    store.setExamDate('bio', '2026-12-01');
    const now = new Date(2026, 11, 25);
    expect(byExam(view(store), now).map((e) => e.subject.id)).toEqual(['chem', 'physics', 'bio', 'math']);
  });

  it('picks the first unfinished lecture of the nearest exam that is not over', () => {
    const store = make();
    const now = new Date(2026, 11, 25);
    store.setExamDate('math', '2026-12-29');
    store.setExamDate('chem', '2026-12-01');
    store.setLectureDone('math', 'l3', true);
    expect(todayPick(view(store), now)).toMatchObject({ lecture: { id: 'we' } });
    for (const s of entry(store, 'math').subject.sections) {
      for (const l of s.lectures) store.setLectureDone('math', l.id, true);
    }
    expect(todayPick(view(store), now)?.entry.subject.id).toBe('physics');
  });
});
