/** The read-only catalogue from `content/`, typed. */
import data from '../../content/subjects.json';
import type { GradePart, PartKind } from '../lib/grades';
import type { Priority } from '../shared/state';

export type { Priority };

export interface Lecture {
  id: string;
  title: string;
  priority: Priority | null;
  marksLabel: string | null;
  lesson: string | null;
}

export interface Section {
  id: string;
  title: string;
  shortTitle: string;
  marks: number | null;
  marksEstimated: boolean;
  lectures: Lecture[];
}

export interface ContentSubject {
  id: string;
  name: string;
  fullName: string;
  color: string;
  examDate: string | null;
  sectionsNote: string | null;
  note: string | null;
  sections: Section[];
  grades: GradePart[];
}

const priorities: readonly string[] = ['must', 'important', 'last'];

/** The file as written: an empty list would otherwise have no item type. */
type RawSubject = Omit<ContentSubject, 'grades'> & { grades: Omit<GradePart, 'enabled'>[] };

export const content: ContentSubject[] = (data.subjects as RawSubject[]).map((subject) => ({
  ...subject,
  grades: subject.grades.map((g) => ({
    ...g,
    kind: g.kind as PartKind,
    got: g.got as number | null,
    enabled: true,
  })),
  sections: subject.sections.map((section) => ({
    ...section,
    lectures: section.lectures.map((lecture) => ({
      ...lecture,
      priority: priorities.includes(lecture.priority ?? '')
        ? (lecture.priority as Priority)
        : null,
      lesson: lecture.lesson as string | null,
    })),
  })),
}));
