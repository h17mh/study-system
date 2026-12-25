/** Made-up subjects for the tests, so they do not depend on `content/`. */
import type { GradePart } from '../lib/grades';
import type { ContentSubject, Section } from './content';

const grades = (): GradePart[] => [
  { id: 'cw', kind: 'coursework', label: 'الكورس ورك', outOf: 40, got: null, enabled: true },
  { id: 'mid', kind: 'midterm', label: 'الميد', outOf: 20, got: null, enabled: true },
  { id: 'final', kind: 'final', label: 'الفاينل', outOf: 40, got: null, enabled: true },
];

const section = (id: string, marks: number | null, lectures: string[]): Section => ({
  id,
  title: id,
  shortTitle: id,
  marks,
  marksEstimated: false,
  lectures: lectures.map((l) => ({
    id: l,
    title: l,
    priority: 'must',
    marksLabel: null,
    lesson: null,
  })),
});

const subject = (id: string, color: string, sections: Section[]): ContentSubject => ({
  id,
  name: id,
  fullName: id,
  color,
  examDate: null,
  sectionsNote: null,
  note: null,
  sections,
  grades: grades(),
});

export const fixture: ContentSubject[] = [
  subject('math', '#FF7A45', [section('ch1', 20, ['l3', 'we', 'l2']), section('ch2', 20, ['l4'])]),
  subject('physics', '#FFC83D', [section('all', null, ['l1', 'l2'])]),
  subject('chem', '#0F6B5C', [section('q1', 30, ['c1'])]),
  subject('bio', '#5B3DF5', [section('lab', 40, ['b1'])]),
];
