import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emptyState, type AppState } from '../src/shared/state';
import { createApp } from './app';
import { createStorage, NewerSchema, type Envelope } from './storage';

let dir: string;
let day: Date;
const now = () => day;

beforeEach(async () => {
  dir = await fs.mkdtemp(join(process.env.STUDY_TEST_TMP ?? tmpdir(), 'study-'));
  day = new Date(2027, 0, 1, 12);
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

const themed = (theme: AppState['theme']): AppState => ({ ...emptyState(), theme });
const envelope = (rev: number, state = themed('dark')): Envelope => ({
  app: 'study-system',
  rev,
  savedAt: '',
  state,
  seen: {},
});
const save = (storage: ReturnType<typeof createStorage>, rev: number, state?: AppState) =>
  storage.transaction(() => envelope(rev, state));
const onDisk = async (name = 'state.json') =>
  JSON.parse(await fs.readFile(join(dir, name), 'utf8')) as Envelope;
const backups = () => fs.readdir(join(dir, 'backups'));

describe('storage', () => {
  it('treats a missing file as a first run and writes nothing by reading', async () => {
    const storage = createStorage(dir);
    expect(await storage.read()).toBeNull();
    expect(storage.notice()).toBeNull();
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('writes through a temporary file that is gone afterwards', async () => {
    const renames: [string, string][] = [];
    const storage = createStorage(dir, {
      rename: (from, to) => {
        renames.push([String(from), String(to)]);
        return fs.rename(from, to);
      },
    });
    await save(storage, 1);
    expect(renames[0]![0]).toMatch(/state\.json\..*\.tmp$/);
    expect(renames[0]![1]).toBe(join(dir, 'state.json'));
    expect((await fs.readdir(dir)).sort()).toEqual(['backups', 'state.json']);
    expect((await onDisk()).rev).toBe(1);
  });

  it('retries a locked rename', async () => {
    const codes = ['EPERM', 'EBUSY', 'EACCES'];
    const storage = createStorage(dir, {
      waits: [1, 1, 1, 1],
      rename: (from, to) => {
        const code = codes.shift();
        if (code) return Promise.reject(Object.assign(new Error(code), { code }));
        return fs.rename(from, to);
      },
    });
    await save(storage, 1);
    expect(codes).toEqual([]);
    expect((await onDisk()).rev).toBe(1);
  });

  it('leaves the old file intact when the lock never lifts', async () => {
    await save(createStorage(dir), 1, themed('light'));
    const stuck = createStorage(dir, {
      waits: [1, 1],
      rename: () => Promise.reject(Object.assign(new Error('EPERM'), { code: 'EPERM' })),
    });
    await expect(save(stuck, 2)).rejects.toThrow('EPERM');
    expect((await onDisk()).state.theme).toBe('light');
    expect((await fs.readdir(dir)).filter((n) => n.endsWith('.tmp'))).toEqual([]);
  });

  it('keeps one backup a day, the latest 14', async () => {
    const storage = createStorage(dir, { now });
    for (let i = 1; i <= 18; i++) {
      day = new Date(2027, 0, i, 12);
      await save(storage, i * 2 - 1);
      await save(storage, i * 2);
    }
    const names = (await backups()).sort();
    expect(names).toHaveLength(14);
    expect(names[0]).toBe('state-2027-01-05.json');
    expect((await onDisk('backups/state-2027-01-18.json')).rev).toBe(36);
  });

  it('sets a corrupt file aside and recovers the newest valid backup', async () => {
    const storage = createStorage(dir, { now });
    await save(storage, 1, themed('light'));
    day = new Date(2027, 0, 2, 12);
    await save(storage, 2, themed('dark'));
    await fs.writeFile(join(dir, 'backups', 'state-2027-01-03.json'), '{ half');
    await fs.writeFile(join(dir, 'state.json'), '{"app":"study-system","rev":3');

    const reopened = createStorage(dir, { now });
    expect((await reopened.read())?.rev).toBe(2);
    expect((await onDisk()).state.theme).toBe('dark');
    const aside = reopened.notice()!;
    expect(aside.kind).toBe('recovered');
    expect(await fs.readFile(join(dir, aside.aside), 'utf8')).toContain('"rev":3');
  });

  it('sets a corrupt file aside even with no backup', async () => {
    await fs.writeFile(join(dir, 'state.json'), 'nonsense');
    const storage = createStorage(dir);
    expect(await storage.read()).toBeNull();
    expect(storage.notice()).toMatchObject({ kind: 'lost' });
    expect(await fs.readFile(join(dir, storage.notice()!.aside), 'utf8')).toBe('nonsense');
  });

  it('never touches a file from a newer version', async () => {
    const text = JSON.stringify({ ...envelope(1), state: { ...emptyState(), schema: 2 } });
    await fs.writeFile(join(dir, 'state.json'), text);
    const storage = createStorage(dir);
    await expect(save(storage, 2)).rejects.toThrow(NewerSchema);
    expect(await fs.readFile(join(dir, 'state.json'), 'utf8')).toBe(text);
  });

  it('keeps a further-along backup instead of overwriting it', async () => {
    await save(createStorage(dir, { now }), 9, themed('light'));
    await fs.rm(join(dir, 'state.json'));
    await save(createStorage(dir, { now }), 1);
    const kept = (await backups()).filter((n) => n.includes('kept'));
    expect(kept).toHaveLength(1);
    expect((await onDisk(`backups/${kept[0]}`)).rev).toBe(9);
  });
});

describe('api', () => {
  const host = '127.0.0.1:4747';
  const origin = `http://${host}`;
  const make = () => createApp({ storage: createStorage(dir), hosts: () => [host] });
  type App = ReturnType<typeof make>;

  const put = (app: App, body: object, headers: Record<string, string> = {}) =>
    app.request('/api/state', {
      method: 'PUT',
      headers: { host, origin, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const change = (clientId: string, seq: number, baseRev: number, base: AppState, state: AppState) => ({
    clientId,
    seq,
    baseRev,
    base,
    state,
  });
  const reply = async (response: Response | Promise<Response>) =>
    (await (await response).json()) as { rev: number; state: AppState; conflict: boolean };

  const ticked = (...ids: string[]): AppState => ({
    ...emptyState(),
    subjects: { math: { done: Object.fromEntries(ids.map((i) => [i, true])) } },
  });

  it('refuses foreign hosts and cross-origin writes', async () => {
    const app = make();
    const body = change('a', 1, 0, emptyState(), themed('dark'));
    expect((await app.request('/api/state', { headers: { host: 'evil.test' } })).status).toBe(403);
    expect((await put(app, body, { host: 'evil.test:4747' })).status).toBe(403);
    expect((await put(app, body, { origin: 'http://evil.test' })).status).toBe(403);
    expect((await put(app, body, { origin: '' })).status).toBe(403);
    expect((await put(app, body, { 'content-type': 'text/plain' })).status).toBe(415);
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('refuses an invalid state', async () => {
    const body = change('a', 1, 0, emptyState(), { ...emptyState(), schema: 9 as 1 });
    expect((await put(make(), body)).status).toBe(400);
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('merges two tabs instead of letting one overwrite the other', async () => {
    const app = make();
    await put(app, change('a', 1, 0, emptyState(), ticked('l1')));
    const second = await reply(put(app, change('b', 1, 0, emptyState(), ticked('l2'))));
    expect(second).toMatchObject({ rev: 2, conflict: false });
    expect(Object.keys(second.state.subjects.math!.done!).sort()).toEqual(['l1', 'l2']);
  });

  it('takes a later write from a page whose earlier one it has not heard back from', async () => {
    const app = make();
    await put(app, change('a', 1, 0, emptyState(), ticked('l1')));
    // The tick is undone and the page closes before the first answer arrives.
    const unticked: AppState = { ...emptyState(), subjects: { math: { done: { l1: false } } } };
    const out = await reply(put(app, change('a', 2, 0, emptyState(), unticked)));
    expect(out.state).toEqual(unticked);
  });

  it('ignores a resent or late write', async () => {
    const app = make();
    await put(app, change('a', 2, 0, emptyState(), themed('dark')));
    const late = await reply(put(app, change('a', 1, 0, emptyState(), themed('light'))));
    expect(late).toMatchObject({ rev: 1, state: { theme: 'dark' } });
    // Still ignored after a restart, because the file remembers.
    const again = await reply(put(make(), change('a', 2, 0, emptyState(), themed('light'))));
    expect(again.rev).toBe(1);
  });

  it('takes the page over a file that was restored to an older revision', async () => {
    const app = make();
    const out = await reply(put(app, change('a', 7, 30, themed('light'), themed('light'))));
    expect(out).toMatchObject({ rev: 1, state: { theme: 'light' } });
  });
});
