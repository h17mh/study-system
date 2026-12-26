/**
 * The PDF summaries, as the page sees them. Kept outside the components so
 * uploads carry on, and an undo still works, after moving to another subject.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { undoToasts } from '../components/undo';
import { MAX_PDF_BYTES, PDF_SIGNATURE, type SummaryFile } from '../shared/summary';

const PROBLEMS = {
  'not-pdf': 'مش ملف PDF',
  'too-large': `أكبر من ${MAX_PDF_BYTES / 1024 / 1024} ميجا`,
  offline: 'السيرفر مش شغال. افتح start.bat وجرّب تاني.',
  old: 'السيرفر اللي شغال قديم. اقفل الشاشة السودا وافتح start.bat تاني.',
  changed: 'الملف اتغيّر من مكان تاني، فسيبته زي ما هو.',
  failed: 'حصلت مشكلة. جرّب تاني.',
};
type Problem = keyof typeof PROBLEMS;

export interface Slot {
  /** Undefined until the server has answered. */
  files: SummaryFile[] | undefined;
  /** The upload going on now, counted across everything waiting with it. */
  upload: { at: number; total: number } | null;
  /** Files of the last batch that did not make it. */
  failed: { name: string; why: string }[];
  problem: string | null;
}

interface Job {
  file: File;
  /** The listed file this one takes the place of. */
  replaces?: string;
}

const EMPTY: Slot = { files: undefined, upload: null, failed: [], problem: null };
const slots = new Map<string, Slot>();
const queues = new Map<string, Job[]>();
/** Counts changes per subject, so a slow answer cannot undo a newer one. */
const turns = new Map<string, number>();
const listeners = new Set<() => void>();

const slotOf = (id: string) => slots.get(id) ?? EMPTY;
const set = (id: string, patch: Partial<Slot>) => {
  slots.set(id, { ...slotOf(id), ...patch });
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const turn = (id: string) => turns.get(id) ?? 0;
/** Shows the list a change came back with. */
const apply = (id: string, files: SummaryFile[]) => {
  turns.set(id, turn(id) + 1);
  set(id, { files });
};

const addressOf = (id: string) => `/api/summaries/${encodeURIComponent(id)}`;
export const fileAddress = (id: string, file: SummaryFile) =>
  `${addressOf(id)}/file/${encodeURIComponent(file.name)}?v=${file.v}`;

class Failure extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem);
    this.problem = problem;
  }
}

const BY_STATUS: Record<number, Problem> = {
  404: 'old',
  409: 'changed',
  413: 'too-large',
  415: 'not-pdf',
};

async function call<T>(address: string, init?: RequestInit): Promise<T> {
  try {
    const response = await fetch(address, init);
    if (!response.ok) throw new Failure(BY_STATUS[response.status] ?? 'failed');
    return (await response.json()) as T;
  } catch (error) {
    throw error instanceof Failure ? error : new Failure('offline');
  }
}

const json = (method: string, body?: object): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: body && JSON.stringify(body),
});

const say = (error: unknown) => PROBLEMS[error instanceof Failure ? error.problem : 'failed'];

export async function loadSummaries(id: string) {
  const at = turn(id);
  try {
    const { files } = await call<{ files: SummaryFile[] }>(`${addressOf(id)}/files`);
    // A message about the last action stays; one this answer disproves goes.
    const { files: before, problem: said } = slotOf(id);
    const gone = before === undefined || said === PROBLEMS.offline || said === PROBLEMS.old;
    if (turn(id) === at) set(id, { files, problem: gone ? null : said });
  } catch (error) {
    if (turn(id) === at) set(id, { problem: say(error) });
  }
}

/** A removal or an undo, with its trouble shown in place. */
async function change(id: string, work: () => Promise<void>) {
  set(id, { problem: null });
  try {
    await work();
  } catch (error) {
    set(id, { problem: say(error) });
    if (error instanceof Failure && error.problem === 'changed') await loadSummaries(id);
  }
}

/** Names the offer to take back the replacement that put `v` there. */
const toastKey = (id: string, v: string) => `summary:${id}:${v}`;

const restore = (id: string, v: string, instead: string | null) =>
  change(id, async () => {
    const reply = await call<{ files: SummaryFile[] }>(
      `${addressOf(id)}/files/${v}/restore`,
      json('POST', { instead }),
    );
    apply(id, reply.files);
  });

async function send(id: string, { file, replaces }: Job) {
  // Checked here for a quick answer; the server checks again.
  if (file.size > MAX_PDF_BYTES) throw new Failure('too-large');
  const head = await file.slice(0, PDF_SIGNATURE.length).text();
  if (head !== PDF_SIGNATURE) throw new Failure('not-pdf');
  const { summary, replaced, files } = await call<{
    summary: SummaryFile;
    replaced: SummaryFile | null;
    files: SummaryFile[];
  }>(`${addressOf(id)}/files${replaces ? `/${replaces}` : ''}`, {
    method: 'PUT',
    headers: {
      'content-type': 'application/pdf',
      'x-file-name': encodeURIComponent(file.name),
    },
    body: file,
  });
  apply(id, files);
  if (replaced) {
    // An older offer about this place no longer describes what is there.
    undoToasts.dismiss(toastKey(id, replaced.v));
    undoToasts.offer(replaced.name, () => void restore(id, replaced.v, summary.v), {
      verb: 'اتغيّر',
      key: toastKey(id, summary.v),
    });
  }
}

/** Uploads one file after another; more can join while it is going. */
async function upload(id: string, jobs: Job[]) {
  if (!jobs.length) return;
  const waiting = queues.get(id);
  if (waiting) {
    waiting.push(...jobs);
    const now = slotOf(id).upload!;
    set(id, { upload: { at: now.at, total: now.total + jobs.length } });
    return;
  }
  const queue = [...jobs];
  queues.set(id, queue);
  set(id, { upload: { at: 1, total: queue.length }, failed: [], problem: null });
  for (let at = 1; queue.length; at++) {
    set(id, { upload: { at, total: at - 1 + queue.length } });
    const job = queue[0]!;
    try {
      await send(id, job);
    } catch (error) {
      set(id, { failed: [...slotOf(id).failed, { name: job.file.name, why: say(error) }] });
      if (error instanceof Failure && error.problem === 'changed') await loadSummaries(id);
    }
    queue.shift();
  }
  queues.delete(id);
  set(id, { upload: null });
}

export const addSummaries = (id: string, files: File[]) =>
  upload(id, files.map((file) => ({ file })));

export const replaceSummary = (id: string, v: string, file: File) =>
  upload(id, [{ file, replaces: v }]);

export const removeSummary = (id: string, file: SummaryFile) =>
  change(id, async () => {
    const { removed, files } = await call<{ removed: SummaryFile | null; files: SummaryFile[] }>(
      `${addressOf(id)}/files/${file.v}`,
      json('DELETE'),
    );
    apply(id, files);
    // Each removal keeps its own way back.
    if (removed) undoToasts.offer(removed.name, () => void restore(id, removed.v, null));
  });

export const dismissFailed = (id: string) => set(id, { failed: [] });

export function useSummaries(id: string): Slot {
  const slot = useSyncExternalStore(subscribe, () => slotOf(id));
  useEffect(() => {
    const load = () => void loadSummaries(id);
    load();
    // Another tab may have changed it.
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [id]);
  return slot;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} كيلو`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} ميجا`;
}
