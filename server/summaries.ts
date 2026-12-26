/**
 * The PDF summaries of each subject, kept beside state.json:
 *
 *   summaries/<key>.json            { id, files: [{ v, name, size, removedAt? }] }
 *   summaries/<key>.<version>.pdf
 *
 * The key is a hash of the subject id, so no id ever becomes part of a path.
 * `files` is in the order they were added. A removed or replaced file stays in
 * its place, marked with `removedAt`, so an undo puts it back where it was.
 *
 * Cleanup rule: a PDF is deleted only when its record says the user removed it
 * more than a day ago, at the next change to that subject. A PDF that no record
 * names is left alone. Deleting a subject touches nothing here.
 *
 * Records written before there could be several files, `{ id, current,
 * previous }`, are read as they are and rewritten by the next change.
 */
import { createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { isPlain } from '../src/shared/state.ts';
import { MAX_PDF_BYTES, PDF_SIGNATURE, type SummaryFile } from '../src/shared/summary.ts';
import { retry } from './storage.ts';

interface Entry extends SummaryFile {
  /** Set when the user removed or replaced it; absent while it is listed. */
  removedAt?: number;
}

export class UploadRefused extends Error {
  readonly reason: 'not-pdf' | 'too-large' | 'incomplete' | 'changed';

  constructor(reason: UploadRefused['reason']) {
    super(reason);
    this.reason = reason;
  }
}

export interface SummaryOptions {
  maxBytes?: number;
  rename?: typeof fs.rename;
  waits?: number[];
  now?: () => number;
}

/** How long a removed file waits for an undo before it may be deleted. */
export const KEEP_REMOVED_MS = 24 * 60 * 60 * 1000;
const STALE_MS = 60 * 60 * 1000;
const VERSION = /^[0-9a-f]{12}$/;

const isFile = (v: unknown): v is SummaryFile =>
  isPlain(v) &&
  typeof v.v === 'string' &&
  VERSION.test(v.v) &&
  typeof v.name === 'string' &&
  typeof v.size === 'number';
const isEntry = (v: unknown): v is Entry =>
  isFile(v) && ['undefined', 'number'].includes(typeof (v as Entry).removedAt);

const plain = ({ v, name, size }: Entry): SummaryFile => ({ v, name, size });

/** The entries a record holds, in either format; null when it cannot be read. */
function entriesOf(value: unknown, now: number): Entry[] | null {
  if (!isPlain(value)) return null;
  const { files, current, previous } = value;
  if (files !== undefined) return Array.isArray(files) && files.every(isEntry) ? files : null;
  if (!(current === null || isFile(current))) return null;
  if (!(previous === null || isFile(previous))) return null;
  // The one earlier file had been removed or replaced: kept for a day, not listed.
  const earlier =
    previous && previous.v !== current?.v ? [{ ...plain(previous), removedAt: now }] : [];
  return current ? [...earlier, plain(current)] : earlier;
}

/** The user's own name for the file, minus anything that is not part of a name. */
export function cleanName(header: string | undefined): string {
  let name = '';
  try {
    name = decodeURIComponent(header ?? '');
  } catch {
    // A name that does not decode is replaced below.
  }
  name = name
    // control characters and the marks that reorder text
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\\/]/g, '-')
    .trim();
  const letters = Array.from(name);
  if (letters.length > 180) name = `${letters.slice(0, 170).join('')}.pdf`;
  return name || 'ملخص.pdf';
}

export function createSummaries(dataDir: string, options: SummaryOptions = {}) {
  const root = join(dataDir, 'summaries');
  const rename = options.rename ?? fs.rename;
  const maxBytes = options.maxBytes ?? MAX_PDF_BYTES;
  const now = options.now ?? Date.now;
  const { waits } = options;
  let queue: Promise<unknown> = Promise.resolve();

  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task);
    queue = run.catch(() => undefined);
    return run;
  };

  const keyOf = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 32);
  const metaPath = (id: string) => join(root, `${keyOf(id)}.json`);
  const pdfPath = (id: string, v: string) => join(root, `${keyOf(id)}.${v}.pdf`);
  const discard = (path: string) =>
    retry(() => fs.rm(path, { force: true }), waits).then(
      () => true,
      (e) => {
        console.error(e);
        return false;
      },
    );

  async function read(id: string): Promise<Entry[]> {
    let raw: string;
    try {
      raw = await retry(() => fs.readFile(metaPath(id), 'utf8'), waits);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    try {
      const entries = entriesOf(JSON.parse(raw), now());
      if (entries) return entries;
    } catch {
      // Set aside below.
    }
    // Keep the unreadable record for a human; the PDFs themselves stay put.
    await retry(() => rename(metaPath(id), `${metaPath(id)}.corrupt-${now()}`), waits);
    return [];
  }

  const exists = (id: string, file: SummaryFile) =>
    fs.stat(pdfPath(id, file.v)).then(
      () => true,
      () => false,
    );

  /** The listed files that are really there, in order. */
  async function listed(id: string, entries: Entry[]): Promise<SummaryFile[]> {
    const live = entries.filter((e) => e.removedAt === undefined);
    const there = await Promise.all(live.map((e) => exists(id, e)));
    return live.filter((_, i) => there[i]).map(plain);
  }

  /** Deletes what was removed long enough ago, then writes the record. */
  async function keep(id: string, entries: Entry[]): Promise<SummaryFile[]> {
    const live = new Set(entries.filter((e) => e.removedAt === undefined).map((e) => e.v));
    const kept: Entry[] = [];
    for (const entry of entries) {
      const expired =
        entry.removedAt !== undefined &&
        now() - entry.removedAt > KEEP_REMOVED_MS &&
        !live.has(entry.v);
      // One that cannot be deleted just now stays on the record for next time.
      if (!expired || !(await discard(pdfPath(id, entry.v)))) kept.push(entry);
    }
    const path = metaPath(id);
    const temp = `${path}.${process.pid}.tmp`;
    try {
      const handle = await retry(() => fs.open(temp, 'w'), waits);
      try {
        // The id is written for whoever looks in the folder; it is never read.
        await handle.writeFile(JSON.stringify({ id, files: kept }, null, 1), 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await retry(() => rename(temp, path), waits);
    } catch (error) {
      await discard(temp);
      throw error;
    }
    return listed(id, kept);
  }

  /** Half-written uploads left by a window that was closed mid-way. */
  async function sweep() {
    for (const name of await fs.readdir(root)) {
      if (!name.endsWith('.part') && !name.endsWith('.tmp')) continue;
      const path = join(root, name);
      const age = await fs.stat(path).then(
        (s) => Date.now() - s.mtimeMs,
        () => 0,
      );
      if (age > STALE_MS) await discard(path);
    }
  }

  /**
   * Streams an upload into a temporary file and only then records it, so a
   * refused or interrupted one leaves everything as it was. It goes at the end,
   * or in the place of the file `replaces`. `expected` is the length the browser
   * announced, when it did.
   */
  async function save(
    id: string,
    replaces: string | null,
    name: string,
    body: ReadableStream<Uint8Array>,
    expected: number | null,
  ): Promise<{ summary: SummaryFile; replaced: SummaryFile | null; files: SummaryFile[] }> {
    await fs.mkdir(root, { recursive: true });
    await sweep().catch((e) => console.error(e));
    const v = randomBytes(6).toString('hex');
    const part = join(root, `${keyOf(id)}.${v}.part`);
    const target = pdfPath(id, v);
    try {
      const handle = await retry(() => fs.open(part, 'wx'), waits);
      let size = 0;
      try {
        let head = Buffer.alloc(0);
        const signed = () => head.toString('latin1') === PDF_SIGNATURE;
        const reader = body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maxBytes) throw new UploadRefused('too-large');
          if (head.length < PDF_SIGNATURE.length) {
            head = Buffer.concat([head, value.subarray(0, PDF_SIGNATURE.length - head.length)]);
            if (head.length === PDF_SIGNATURE.length && !signed()) {
              throw new UploadRefused('not-pdf');
            }
          }
          await handle.writeFile(value);
        }
        if (!signed()) throw new UploadRefused('not-pdf');
        if (expected !== null && size !== expected) throw new UploadRefused('incomplete');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await retry(() => rename(part, target), waits);

      const summary = { v, name, size };
      return await serial(async () => {
        const entries = await read(id);
        if (replaces === null) {
          return { summary, replaced: null, files: await keep(id, [...entries, summary]) };
        }
        const at = entries.findIndex((e) => e.v === replaces && e.removedAt === undefined);
        const old = entries[at];
        if (!old) throw new UploadRefused('changed');
        const next = entries.toSpliced(at, 1, { ...old, removedAt: now() }, summary);
        return { summary, replaced: plain(old), files: await keep(id, next) };
      });
    } catch (error) {
      await discard(part);
      await discard(target);
      throw error;
    }
  }

  return {
    maxBytes,
    save,

    list: (id: string) => serial(async () => listed(id, await read(id))),

    /** Where a listed file is on disk, for serving it: `v`, or else the first. */
    open: (id: string, v?: string) =>
      serial(async () => {
        const files = await listed(id, await read(id));
        const file = v === undefined ? files[0] : files.find((f) => f.v === v);
        return file ? { file, path: pdfPath(id, file.v) } : null;
      }),

    remove: (id: string, v: string) =>
      serial(async () => {
        const entries = await read(id);
        const entry = entries.find((e) => e.v === v && e.removedAt === undefined);
        if (!entry) return { removed: null, files: await listed(id, entries) };
        const next = entries.map((e) => (e === entry ? { ...e, removedAt: now() } : e));
        return { removed: plain(entry), files: await keep(id, next) };
      }),

    /**
     * Undo: lists the file `v` again where it was. For an undone replacement,
     * `instead` is the file that took its place, which is removed in turn.
     * Null when `v` is no longer there to bring back.
     */
    restore: (id: string, v: string, instead: string | null) =>
      serial(async () => {
        const entries = await read(id);
        const wanted = entries.find((e) => e.v === v);
        if (!wanted || !(await exists(id, wanted))) return null;
        if (wanted.removedAt === undefined) return listed(id, entries);
        const next = entries.map((e) => {
          if (e === wanted) return plain(e);
          return e.v === instead && e.removedAt === undefined ? { ...e, removedAt: now() } : e;
        });
        return keep(id, next);
      }),
  };
}

export type Summaries = ReturnType<typeof createSummaries>;
