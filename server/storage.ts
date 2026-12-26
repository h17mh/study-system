/**
 * The one file that holds the user's progress. Writes are atomic and queued;
 * a file that cannot be read back is set aside, never overwritten.
 */
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { isPlain, isState, SCHEMA, type AppState } from '../src/shared/state.ts';

export const KEEP_BACKUPS = 14;
/** OneDrive and antivirus scanners hold files for a moment after they change. */
const LOCKED = new Set(['EPERM', 'EBUSY', 'EACCES']);
const WAITS = [20, 50, 100, 200, 400, 800, 1200];
const DAILY = /^state-\d{4}-\d{2}-\d{2}\.json$/;
const ANY_BACKUP = /^state-.*\.json$/;

export interface Envelope {
  app: 'study-system';
  rev: number;
  savedAt: string;
  state: AppState;
  /** Highest change number applied per open page, so a resent write is ignored. */
  seen: Record<string, number>;
}

export interface Notice {
  kind: 'recovered' | 'lost';
  /** Name the unreadable file was moved to. */
  aside: string;
}

/** The file was written by a newer version of the app: leave it alone. */
export class NewerSchema extends Error {}

export interface StorageOptions {
  rename?: typeof fs.rename;
  now?: () => Date;
  waits?: number[];
}

const code = (e: unknown) => (e as NodeJS.ErrnoException).code ?? '';

/** Runs a file operation again for as long as something else is holding the file. */
export async function retry<T>(task: () => Promise<T>, waits: number[] = WAITS): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      const wait = waits[attempt];
      if (!LOCKED.has(code(error)) || wait === undefined) throw error;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

function parse(raw: string): Envelope | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlain(value) || value.app !== 'study-system') return null;
  const { rev, state, seen } = value;
  if (isPlain(state) && typeof state.schema === 'number' && state.schema > SCHEMA) {
    throw new NewerSchema('state.json is from a newer version');
  }
  if (!Number.isInteger(rev) || !isState(state) || !isPlain(seen)) return null;
  return value as unknown as Envelope;
}

export function createStorage(dir: string, options: StorageOptions = {}) {
  const rename = options.rename ?? fs.rename;
  const now = options.now ?? (() => new Date());
  const waits = options.waits ?? WAITS;
  const file = join(dir, 'state.json');
  const backups = join(dir, 'backups');
  let notice: Notice | null = null;
  let backupDay = '';
  let counter = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task);
    queue = run.catch(() => undefined);
    return run;
  };

  const locked = <T>(task: () => Promise<T>) => retry(task, waits);

  async function atomicWrite(path: string, data: string) {
    const temp = `${path}.${process.pid}-${++counter}.tmp`;
    try {
      const handle = await locked(() => fs.open(temp, 'w'));
      try {
        await handle.writeFile(data, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await locked(() => rename(temp, path));
    } catch (error) {
      await fs.rm(temp, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  /** Null only when the file does not exist; a locked file is an error. */
  async function readRaw(path: string): Promise<string | null> {
    try {
      return await locked(() => fs.readFile(path, 'utf8'));
    } catch (error) {
      if (code(error) === 'ENOENT') return null;
      throw error;
    }
  }

  const stamp = () => now().toISOString().replace(/[:.]/g, '-');

  function today(): string {
    const d = now();
    const two = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  }

  async function newestBackup(): Promise<Envelope | null> {
    const names = await fs.readdir(backups).catch(() => [] as string[]);
    for (const name of names.filter((n) => ANY_BACKUP.test(n)).sort().reverse()) {
      try {
        const raw = await readRaw(join(backups, name));
        const found = raw === null ? null : parse(raw);
        if (found) return found;
      } catch {
        // An unreadable backup only means trying the one before it.
      }
    }
    return null;
  }

  async function load(): Promise<Envelope | null> {
    const raw = await readRaw(file);
    if (raw === null) return null;
    const good = parse(raw);
    if (good) return good;

    const aside = `state.corrupt-${stamp()}.json`;
    await locked(() => rename(file, join(dir, aside)));
    const backup = await newestBackup();
    if (backup) await atomicWrite(file, JSON.stringify(backup, null, 1));
    notice = { kind: backup ? 'recovered' : 'lost', aside };
    console.error(`state.json was unreadable and is now ${aside}`);
    return backup;
  }

  /** One copy per day, refreshed by every save of that day; the latest 14 stay. */
  async function backUp(envelope: Envelope, data: string) {
    await fs.mkdir(backups, { recursive: true });
    const day = today();
    const target = join(backups, `state-${day}.json`);
    if (day !== backupDay) {
      // A backup that is further along than this save (the file was reset or
      // restored by hand) is kept under its own name.
      const raw = await readRaw(target);
      let rev = 0;
      try {
        rev = raw === null ? 0 : (parse(raw)?.rev ?? 0);
      } catch {
        rev = Infinity;
      }
      if (rev > envelope.rev) {
        await locked(() => rename(target, join(backups, `state-${day}-kept-${stamp()}.json`)));
      }
      backupDay = day;
    }
    await atomicWrite(target, data);
    const daily = (await fs.readdir(backups)).filter((n) => DAILY.test(n)).sort();
    for (const name of daily.slice(0, -KEEP_BACKUPS)) {
      await fs.rm(join(backups, name), { force: true });
    }
  }

  return {
    read: () => serial(load),
    /** Reads and writes in one queued step. Return null to leave the file alone. */
    transaction: (change: (current: Envelope | null) => Envelope | null) =>
      serial(async () => {
        const current = await load();
        const next = change(current);
        if (!next) return current;
        await fs.mkdir(dir, { recursive: true });
        const data = JSON.stringify(next, null, 1);
        await atomicWrite(file, data);
        // The save has happened; a failed copy must not report it as lost.
        await backUp(next, data).catch((e) => console.error('backup failed:', e));
        return next;
      }),
    notice: () => notice,
    dismissNotice() {
      notice = null;
    },
  };
}

export type Storage = ReturnType<typeof createStorage>;
