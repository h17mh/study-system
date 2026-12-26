import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyState, type AppState } from '../src/shared/state';
import { createApp } from './app';
import { createStorage, NewerSchema, type Envelope } from './storage';
import { createSummaries, KEEP_REMOVED_MS, type SummaryOptions } from './summaries';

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
  const make = () =>
    createApp({ storage: createStorage(dir), summaries: createSummaries(dir), hosts: () => [host] });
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

describe('summaries', () => {
  const host = '127.0.0.1:4747';
  const origin = `http://${host}`;
  const make = (options?: SummaryOptions) =>
    createApp({
      storage: createStorage(dir),
      summaries: createSummaries(dir, options),
      hosts: () => [host],
    });
  type App = ReturnType<typeof make>;
  type File = { v: string; name: string; size: number };

  const pdf = (text: string) => `%PDF-1.4\n${text}\n%%EOF`;
  const upload = (
    app: App,
    id: string,
    body: BodyInit,
    name = 'ملخص.pdf',
    headers: Record<string, string> = {},
    replaces = '',
  ) =>
    app.request(`/api/summaries/${id}/files${replaces && `/${replaces}`}`, {
      method: 'PUT',
      headers: {
        host,
        origin,
        'content-type': 'application/pdf',
        'x-file-name': encodeURIComponent(name),
        ...headers,
      },
      body,
      duplex: 'half',
    } as RequestInit);
  const add = async (app: App, text: string, name = `${text}.pdf`, id = 'math') =>
    ((await (await upload(app, id, pdf(text), name)).json()) as { summary: File }).summary;
  const replace = (app: App, v: string, text: string, name = `${text}.pdf`) =>
    upload(app, 'math', pdf(text), name, {}, v);
  const list = async (app: App, id = 'math') =>
    ((await (await app.request(`/api/summaries/${id}/files`, { headers: { host } })).json()) as {
      files: File[];
    }).files;
  const names = async (app: App) => (await list(app)).map((f) => f.name);
  const file = (app: App, id = 'math', headers: Record<string, string> = {}, v = '') =>
    app.request(`/api/summaries/${id}/file${v && `/x.pdf?v=${v}`}`, {
      headers: { host, ...headers },
    });
  const textOf = async (app: App, v: string) => (await file(app, 'math', {}, v)).text();
  const write = (
    app: App,
    method: string,
    path: string,
    body?: object,
    headers: Record<string, string> = {},
  ) =>
    app.request(path, {
      method,
      headers: { host, origin, 'content-type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
    });
  const remove = (app: App, v: string, id = 'math', headers: Record<string, string> = {}) =>
    write(app, 'DELETE', `/api/summaries/${id}/files/${v}`, undefined, headers);
  const restore = (app: App, v: string, instead: string | null = null, id = 'math') =>
    write(app, 'POST', `/api/summaries/${id}/files/${v}/restore`, { instead });
  const stored = async () =>
    (await fs.readdir(join(dir, 'summaries')).catch(() => [] as string[])).sort();
  const pdfs = async () => (await stored()).filter((n) => n.endsWith('.pdf'));
  const leftovers = async () => (await stored()).filter((n) => /\.(part|tmp)$/.test(n));

  it('uploads a PDF and serves it inline under its Arabic name, after a restart too', async () => {
    const name = "ملخص التفاعل (1) 'نهائي'.pdf";
    expect(await list(make())).toEqual([]);
    expect((await upload(make(), 'math', pdf('one'), name)).status).toBe(200);

    const app = make();
    expect(await list(app)).toMatchObject([{ name, size: Buffer.byteLength(pdf('one')) }]);
    const response = await file(app);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    const disposition = response.headers.get('content-disposition')!;
    expect(disposition.startsWith('inline; ')).toBe(true);
    const encoded = disposition.split("filename*=UTF-8''")[1]!;
    expect(encoded).not.toMatch(/['()* ]/);
    expect(decodeURIComponent(encoded)).toBe(name);
    expect(await response.text()).toBe(pdf('one'));
    expect(await stored()).toHaveLength(2);
    await expect(fs.access(join(dir, 'state.json'))).rejects.toThrow();
  });

  it('answers a range and a HEAD request', async () => {
    const app = make();
    await upload(app, 'math', pdf('one'));
    const part = await file(app, 'math', { range: 'bytes=0-4' });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe(`bytes 0-4/${pdf('one').length}`);
    expect(await part.text()).toBe('%PDF-');
    expect(await (await file(app, 'math', { range: 'bytes=-5' })).text()).toBe('%%EOF');
    expect((await file(app, 'math', { range: 'bytes=999-' })).status).toBe(416);
    const head = await app.request('/api/summaries/math/file', { method: 'HEAD', headers: { host } });
    expect(head.headers.get('content-length')).toBe(String(pdf('one').length));
  });

  it('keeps several files in the order added, same names included', async () => {
    const app = make();
    const a = await add(app, 'a', 'same.pdf');
    const b = await add(app, 'b', 'ملخص الأول.pdf');
    const c = await add(app, 'c', 'same.pdf');
    const again = make();
    expect(await list(again)).toEqual([a, b, c]);
    expect(await Promise.all([a, b, c].map((f) => textOf(again, f.v)))).toEqual(
      ['a', 'b', 'c'].map(pdf),
    );
    expect(await (await file(again)).text()).toBe(pdf('a'));
    expect(await pdfs()).toHaveLength(3);
  });

  it('keeps every file of uploads that arrive together', async () => {
    const app = make();
    await Promise.all(['a', 'b', 'c', 'd', 'e'].map((t) => add(app, t)));
    expect((await names(app)).sort()).toEqual(['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf']);
  });

  it('removes one from the middle and puts it back there', async () => {
    const app = make();
    await add(app, 'a');
    const b = await add(app, 'b');
    await add(app, 'c');
    const reply = (await (await remove(app, b.v)).json()) as { removed: File; files: File[] };
    expect(reply.removed).toEqual(b);
    expect(reply.files.map((f) => f.name)).toEqual(['a.pdf', 'c.pdf']);
    expect((await file(app, 'math', {}, b.v)).status).toBe(404);
    expect(await (await remove(app, b.v)).json()).toMatchObject({ removed: null });
    expect((await restore(app, b.v)).status).toBe(200);
    expect(await names(make())).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    // Undoing twice is harmless.
    expect((await restore(app, b.v)).status).toBe(200);
    expect(await names(app)).toHaveLength(3);
  });

  it('undoes several removals in any order, each to its place', async () => {
    const app = make();
    const all: File[] = [];
    for (const t of ['a', 'b', 'c', 'd']) all.push(await add(app, t));
    for (const f of [all[1]!, all[0]!, all[3]!, all[2]!]) await remove(app, f.v);
    expect(await list(app)).toEqual([]);
    // Something added meanwhile does not disturb the places.
    await add(app, 'e');
    for (const f of [all[2]!, all[0]!, all[3]!, all[1]!]) {
      expect((await restore(app, f.v)).status).toBe(200);
    }
    expect(await names(app)).toEqual(['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf']);
  });

  it('replaces one in its place, and undoes it', async () => {
    const app = make();
    await add(app, 'a');
    const b = await add(app, 'b');
    await add(app, 'c');
    const reply = (await (await replace(app, b.v, 'new')).json()) as {
      summary: File;
      replaced: File;
      files: File[];
    };
    expect(reply.replaced).toEqual(b);
    expect(reply.files.map((f) => f.name)).toEqual(['a.pdf', 'new.pdf', 'c.pdf']);
    // The file that was replaced is no longer there to replace.
    const before = await stored();
    expect((await replace(app, b.v, 'late')).status).toBe(409);
    expect(await stored()).toEqual(before);

    expect((await restore(app, b.v, reply.summary.v)).status).toBe(200);
    expect(await names(app)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    expect(await textOf(app, b.v)).toBe(pdf('b'));
    expect(await pdfs()).toHaveLength(4);
  });

  it('keeps removed files for a day, then deletes only those', async () => {
    let time = Date.now();
    const app = make({ now: () => time });
    const a = await add(app, 'a');
    const b = await add(app, 'b');
    const c = (await (await replace(app, b.v, 'c')).json() as { summary: File }).summary;
    await remove(app, a.v);
    // A PDF no record names is nobody's to delete.
    const stray = `${'0'.repeat(32)}.${'a'.repeat(12)}.pdf`;
    await fs.writeFile(join(dir, 'summaries', stray), pdf('stray'));

    time += KEEP_REMOVED_MS - 1000;
    await add(app, 'd');
    expect(await pdfs()).toHaveLength(5);

    time += 2000;
    await add(app, 'e');
    const kept = await pdfs();
    expect(kept).toHaveLength(4);
    expect(kept).toContain(stray);
    expect(kept.some((n) => n.includes(a.v) || n.includes(b.v))).toBe(false);
    expect((await restore(app, a.v)).status).toBe(409);
    expect(await names(app)).toEqual(['c.pdf', 'd.pdf', 'e.pdf']);
    expect(await textOf(app, c.v)).toBe(pdf('c'));
  });

  describe('a record from when there was one file', () => {
    const key = createHash('sha256').update('math').digest('hex').slice(0, 32);
    const current = { v: 'c'.repeat(12), name: 'ملخص القديم.pdf', size: pdf('old').length };
    const previous = { v: 'b'.repeat(12), name: 'before.pdf', size: pdf('before').length };
    const record = () => join(dir, 'summaries', `${key}.json`);
    const seed = async (kept: { current: File | null; previous: File | null }) => {
      await fs.mkdir(join(dir, 'summaries'), { recursive: true });
      await fs.writeFile(record(), JSON.stringify({ id: 'math', ...kept }, null, 1));
      await fs.writeFile(join(dir, 'summaries', `${key}.${current.v}.pdf`), pdf('old'));
      await fs.writeFile(join(dir, 'summaries', `${key}.${previous.v}.pdf`), pdf('before'));
    };

    for (const [title, earlier] of [
      ['with an earlier file', previous],
      ['without one', null],
    ] as const) {
      it(`lists it first, untouched until a change, ${title}`, async () => {
        await seed({ current, previous: earlier });
        const written = await fs.readFile(record(), 'utf8');
        const app = make();
        expect(await list(app)).toEqual([current]);
        expect(await textOf(app, current.v)).toBe(pdf('old'));
        expect((await file(app, 'math', {}, previous.v)).status).toBe(404);
        expect(await fs.readFile(record(), 'utf8')).toBe(written);

        const added = await add(app, 'new');
        expect(await list(make())).toEqual([current, added]);
        const after = JSON.parse(await fs.readFile(record(), 'utf8'));
        expect(after).not.toHaveProperty('current');
        expect(after.files).toHaveLength(earlier ? 3 : 2);
        expect(await pdfs()).toHaveLength(3);
      });
    }

    it('lists nothing when the one file had been removed', async () => {
      await seed({ current: null, previous });
      expect(await list(make())).toEqual([]);
      await add(make(), 'new');
      expect(await names(make())).toEqual(['new.pdf']);
      expect(await pdfs()).toHaveLength(3);
    });

    it('can remove it, undo that, and replace it', async () => {
      await seed({ current, previous });
      const app = make();
      await remove(app, current.v);
      expect(await list(app)).toEqual([]);
      await restore(app, current.v);
      expect(await list(app)).toEqual([current]);
      expect((await replace(app, current.v, 'new')).status).toBe(200);
      expect(await names(app)).toEqual(['new.pdf']);
    });

    it('stays as it was when the change cannot be written', async () => {
      await seed({ current, previous });
      const written = await fs.readFile(record(), 'utf8');
      const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
      const busy = () => Promise.reject(Object.assign(new Error('EPERM'), { code: 'EPERM' }));
      const stuck = make({
        waits: [1],
        rename: (from, to) => (String(to).endsWith('.json') ? busy() : fs.rename(from, to)),
      });
      expect((await upload(stuck, 'math', pdf('new'))).status).toBe(503);
      expect((await remove(stuck, current.v)).status).toBe(503);
      quiet.mockRestore();
      expect(await fs.readFile(record(), 'utf8')).toBe(written);
      expect(await stored()).toHaveLength(3);
    });

    it('lets a page from then look, but change nothing', async () => {
      await seed({ current, previous });
      const app = make();
      const added = await add(app, 'new');
      const before = await stored();
      const written = await fs.readFile(record(), 'utf8');
      const seen = await app.request('/api/summaries/math', { headers: { host } });
      expect(await seen.json()).toEqual({ summary: current });
      expect(await (await file(app, 'math', {}, current.v)).text()).toBe(pdf('old'));
      const old = { method: 'PUT', headers: { host, origin, 'content-type': 'application/pdf' } };
      expect((await app.request('/api/summaries/math', { ...old, body: pdf('x') })).status).toBe(409);
      expect((await write(app, 'DELETE', '/api/summaries/math')).status).toBe(409);
      for (const v of [current.v, previous.v, added.v]) {
        const undo = { v, expect: null };
        expect((await write(app, 'POST', '/api/summaries/math/restore', undo)).status).toBe(409);
      }
      expect(await stored()).toEqual(before);
      expect(await fs.readFile(record(), 'utf8')).toBe(written);
    });
  });

  it('sets an unreadable record aside and deletes nothing', async () => {
    const app = make();
    await add(app, 'a');
    const record = (await stored()).find((n) => n.endsWith('.json'))!;
    for (const [i, bad] of ['not json', '{"files":[{"v":"../x"}]}', '{"files":null}'].entries()) {
      await fs.writeFile(join(dir, 'summaries', record), bad);
      expect(await list(make({ now: () => i + 1 }))).toEqual([]);
    }
    expect((await stored()).filter((n) => n.includes('.corrupt-'))).toHaveLength(3);
    expect(await pdfs()).toHaveLength(1);
  });

  it('refuses what is not a PDF, whatever its name, and keeps the old file', async () => {
    const app = make();
    await upload(app, 'math', pdf('keep'));
    const before = await stored();
    const [kept] = await list(app);
    for (const body of ['<html>not a pdf</html>', '%PD', ' %PDF-1.4']) {
      expect((await upload(app, 'math', body, 'fake.pdf')).status).toBe(415);
      expect((await upload(app, 'math', body, 'fake.pdf', {}, kept!.v)).status).toBe(415);
    }
    expect(await stored()).toEqual(before);
    expect(await (await file(app)).text()).toBe(pdf('keep'));
  });

  it('refuses a file over the limit, announced or not', async () => {
    const app = make({ maxBytes: 64 });
    await upload(app, 'math', pdf('keep'));
    const before = await stored();
    const big = pdf('x'.repeat(100));
    expect((await upload(app, 'math', big)).status).toBe(413);
    expect((await upload(app, 'math', big, 'a.pdf', { 'content-length': '500' })).status).toBe(413);
    expect(await stored()).toEqual(before);
  });

  it('leaves the old file alone when an upload is cut off', async () => {
    const app = make();
    await upload(app, 'math', pdf('keep'));
    const before = await stored();
    let sent = false;
    const broken = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent) return controller.error(new Error('connection lost'));
        sent = true;
        controller.enqueue(new TextEncoder().encode('%PDF-1.4 half'));
      },
    });
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await upload(app, 'math', broken)).status).toBe(503);
    quiet.mockRestore();
    // Ends early without an error: the announced length gives it away.
    const short = await upload(app, 'math', pdf('half'), 'a.pdf', { 'content-length': '5000' });
    expect(short.status).toBe(400);
    expect(await stored()).toEqual(before);
    expect(await leftovers()).toEqual([]);
  });

  it('retries a locked rename and leaves nothing behind when it never lifts', async () => {
    const busy = () => Promise.reject(Object.assign(new Error('EPERM'), { code: 'EPERM' }));
    const codes = ['EBUSY', 'EPERM'];
    const flaky = make({
      waits: [1, 1, 1],
      rename: (from, to) => (codes.shift() ? busy() : fs.rename(from, to)),
    });
    expect((await upload(flaky, 'math', pdf('one'))).status).toBe(200);
    const before = await stored();
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    // the PDF itself can be moved, but the record naming it cannot
    const stuck = make({
      waits: [1],
      rename: (from, to) => (String(to).endsWith('.json') ? busy() : fs.rename(from, to)),
    });
    expect((await upload(stuck, 'math', pdf('two'))).status).toBe(503);
    quiet.mockRestore();
    expect(await stored()).toEqual(before);
    expect(await (await file(make())).text()).toBe(pdf('one'));
  });

  it('refuses foreign hosts, foreign origins and the wrong content type', async () => {
    const app = make();
    const body = pdf('x');
    expect((await upload(app, 'math', body, 'a.pdf', { origin: 'http://evil.test' })).status).toBe(403);
    expect((await upload(app, 'math', body, 'a.pdf', { origin: '' })).status).toBe(403);
    expect((await upload(app, 'math', body, 'a.pdf', { host: 'evil.test' })).status).toBe(403);
    expect((await upload(app, 'math', body, 'a.pdf', { 'content-type': 'text/plain' })).status).toBe(415);
    const v = 'a'.repeat(12);
    expect((await remove(app, v, 'math', { origin: 'http://evil.test' })).status).toBe(403);
    expect((await remove(app, v, 'math', { 'content-type': 'application/pdf' })).status).toBe(415);
    expect((await upload(app, 'math', body, 'a.pdf', { origin: 'http://evil.test' }, v)).status).toBe(403);
    // The exception is for the upload alone.
    for (const [method, path] of [
      ['PUT', '/api/state'],
      ['POST', '/api/summaries/math/restore'],
      ['POST', '/api/summaries/math/files/aaaaaaaaaaaa/restore'],
      ['POST', '/api/notice/dismiss'],
    ]) {
      const response = await app.request(path!, {
        method,
        headers: { host, origin, 'content-type': 'application/pdf' },
        body,
      });
      expect(response.status).toBe(415);
    }
    expect((await file(app, 'math', { host: 'evil.test' })).status).toBe(403);
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('never turns an id into a path', async () => {
    const app = make();
    const hostile = ['..%2F..%2Fstate', '..%5C..%5Cx', 'a.b', 'C%3A', '__proto__', 'x'.repeat(65), '%00'];
    for (const id of hostile) {
      expect((await upload(app, id, pdf('x'))).status).toBe(400);
      expect((await file(app, id)).status).toBe(404);
    }
    expect((await upload(app, '..', pdf('x'))).status).not.toBe(200);
    expect(await fs.readdir(dir)).toEqual([]);

    // Valid ids that Windows would treat specially, or would confuse by case.
    for (const id of ['CON', 'nul', 'COM1', 'MATH', 'math']) {
      expect((await upload(app, id, pdf(id))).status).toBe(200);
    }
    for (const id of ['CON', 'nul', 'COM1', 'MATH', 'math']) {
      expect(await (await file(app, id)).text()).toBe(pdf(id));
    }
    expect(await fs.readdir(dir)).toEqual(['summaries']);
    expect((await stored()).every((n) => /^[0-9a-f]{32}\./.test(n))).toBe(true);
  });

  it('cleans a name of paths and control characters', async () => {
    const app = make();
    await upload(app, 'math', pdf('x'), '..\\..\\a/b\r\n\u202Efdp.pdf');
    await upload(app, 'math', pdf('x'), 'a.pdf', { 'x-file-name': '%E0%A4%A' });
    expect(await names(app)).toEqual(['..-..-a-bfdp.pdf', 'ملخص.pdf']);
  });
});
