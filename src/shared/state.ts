/**
 * The saved document: progress, plus the user's edits laid over `content/`.
 * Pure, and shared by the server (which validates every write) and the client.
 * Ids of lectures and sections are only unique inside their subject.
 */
import { isExamDate } from '../lib/dates.ts';
import type { GradePart } from '../lib/grades.ts';

export const SCHEMA = 1;
export type Theme = 'light' | 'dark';
export type Priority = 'must' | 'important' | 'last';

export interface SectionEdit {
  /** Created by the user; absent for sections that come from `content/`. */
  added?: true;
  deleted?: true;
  title?: string;
  shortTitle?: string;
  marks?: number | null;
  marksEstimated?: boolean;
}

export interface LectureEdit {
  added?: true;
  deleted?: true;
  title?: string;
  priority?: Priority | null;
  /** Where the lecture was put; content lectures otherwise stay in their section. */
  section?: string;
}

export interface SubjectRecord {
  added?: true;
  deleted?: true;
  fields?: { name?: string; fullName?: string; color?: string };
  /** Absent until the user touches grades, so content updates still apply. */
  grades?: GradePart[];
  gradesConfirmed?: boolean;
  targetPercent?: number;
  examDate?: string | null;
  done?: Record<string, boolean>;
  sections?: Record<string, SectionEdit>;
  lectures?: Record<string, LectureEdit>;
  sectionOrder?: string[];
  lectureOrder?: Record<string, string[]>;
}

export interface AppState {
  schema: typeof SCHEMA;
  /** Null follows the system. */
  theme: Theme | null;
  subjectOrder: string[] | null;
  subjects: Record<string, SubjectRecord>;
}

export const emptyState = (): AppState => ({
  schema: SCHEMA,
  theme: null,
  subjectOrder: null,
  subjects: {},
});

type Check = (value: unknown) => boolean;

export const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export const isId: Check = (v) =>
  typeof v === 'string' &&
  /^[\w-]{1,64}$/.test(v) &&
  v !== '__proto__' &&
  v !== 'constructor' &&
  v !== 'prototype';

const text =
  (max: number): Check =>
  (v) =>
    typeof v === 'string' && v.length <= max;
const bool: Check = (v) => typeof v === 'boolean';
const yes: Check = (v) => v === true;
const num =
  (min: number, max: number): Check =>
  (v) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const oneOf =
  (...values: unknown[]): Check =>
  (v) =>
    values.includes(v);
const nullable =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const list =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.length <= 2000 && v.every(check);
const map =
  (check: Check): Check =>
  (v) =>
    isPlain(v) && Object.entries(v).every(([k, x]) => isId(k) && check(x));

/** Every listed key is optional unless named in `required`; others are refused. */
const shape =
  (keys: Record<string, Check>, required: string[] = []): Check =>
  (v) =>
    isPlain(v) &&
    required.every((k) => Object.hasOwn(v, k)) &&
    Object.entries(v).every(([k, x]) => Object.hasOwn(keys, k) && keys[k]!(x));

const color: Check = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

const part = shape(
  {
    id: isId,
    kind: oneOf('coursework', 'midterm', 'final'),
    label: text(60),
    outOf: (v) => num(0, 100000)(v) && (v as number) > 0,
    got: nullable(num(0, 100000)),
    enabled: bool,
  },
  ['id', 'kind', 'label', 'outOf', 'got', 'enabled'],
);

const grades: Check = (v) =>
  list(part)(v) &&
  (v as GradePart[]).every((p) => p.got === null || p.got <= p.outOf) &&
  new Set((v as GradePart[]).map((p) => p.id)).size === (v as GradePart[]).length;

const subject = shape({
  added: yes,
  deleted: yes,
  fields: shape({ name: text(60), fullName: text(200), color }),
  grades,
  gradesConfirmed: bool,
  targetPercent: num(0, 100),
  examDate: nullable((v) => typeof v === 'string' && isExamDate(v)),
  done: map(bool),
  sections: map(
    shape({
      added: yes,
      deleted: yes,
      title: text(200),
      shortTitle: text(200),
      marks: nullable(num(0, 1000)),
      marksEstimated: bool,
    }),
  ),
  lectures: map(
    shape({
      added: yes,
      deleted: yes,
      title: text(300),
      priority: nullable(oneOf('must', 'important', 'last')),
      section: isId,
    }),
  ),
  sectionOrder: list(isId),
  lectureOrder: map(list(isId)),
});

const state = shape(
  {
    schema: oneOf(SCHEMA),
    theme: oneOf('light', 'dark', null),
    subjectOrder: nullable(list(isId)),
    subjects: map(subject),
  },
  ['schema', 'theme', 'subjectOrder', 'subjects'],
);

export const isState = (value: unknown): value is AppState => state(value);
