/** The local API, and the built app when `distDir` is given. */
import { open, readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { merge3 } from '../src/shared/merge.ts';
import { emptyState, isId, isPlain, isState, type AppState } from '../src/shared/state.ts';
import { retry, type Storage } from './storage.ts';
import { cleanName, UploadRefused, type Summaries } from './summaries.ts';

export interface AppOptions {
  storage: Storage;
  summaries: Summaries;
  /** `host:port` values this server answers to. */
  hosts: () => string[];
  distDir?: string;
  /** False while the app is still being built. */
  ready?: () => boolean;
  serverHash?: string;
}

const SEEN_LIMIT = 40;
/** The writes that carry a file instead of JSON (the first form is refused). */
const UPLOAD_PATH = /^\/api\/summaries\/[^/]+(\/files(\/[^/]+)?)?$/;
const REFUSED = { 'not-pdf': 415, 'too-large': 413, incomplete: 400, changed: 409 } as const;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

const WAIT_PAGE = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta http-equiv="refresh" content="2"><title>المذاكرة</title><p style="font:20px system-ui;text-align:center;margin-top:30vh">بيتجهّز، ثواني</p>`;

/** `filename*` carries the Arabic name (RFC 5987); `filename` is for old readers. */
const inlineAs = (name: string) => {
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `inline; filename="summary.pdf"; filename*=UTF-8''${encoded}`;
};

/** A single `bytes=` range within `size`; null sends the whole file. */
function rangeOf(header: string | undefined, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const [, from, to] = match;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start <= end ? { start, end } : ('unsatisfiable' as const);
}

export function createApp(options: AppOptions) {
  const { storage, summaries, hosts, distDir, ready = () => true, serverHash } = options;
  const app = new Hono();
  /** What each open page last sent, and the revision that write produced. */
  const lastFrom = new Map<string, { rev: number; state: AppState }>();

  app.use('*', async (c, next) => {
    // A foreign Host means a website pointed its own name at this machine.
    const host = c.req.header('host') ?? '';
    if (!hosts().includes(host)) return c.text('forbidden', 403);
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      if (c.req.header('origin') !== `http://${host}`) return c.text('forbidden', 403);
      const upload = c.req.method === 'PUT' && UPLOAD_PATH.test(c.req.path);
      const type = upload ? 'application/pdf' : 'application/json';
      if (!c.req.header('content-type')?.startsWith(type)) return c.text('unsupported', 415);
    }
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'no-referrer');
  });

  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: error.constructor.name }, 503);
  });

  app.get('/api/health', (c) => c.json({ app: 'study-system', ready: ready(), serverHash }));

  app.get('/api/state', async (c) => {
    const current = await storage.read();
    c.header('Cache-Control', 'no-store');
    return c.json({
      rev: current?.rev ?? 0,
      state: current?.state ?? null,
      notice: storage.notice(),
    });
  });

  app.post('/api/notice/dismiss', (c) => {
    storage.dismissNotice();
    return c.json({ ok: true });
  });

  app.put('/api/state', bodyLimit({ maxSize: 2 * 1024 * 1024 }), async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    if (
      !isPlain(body) ||
      !isId(body.clientId) ||
      !Number.isInteger(body.seq) ||
      !Number.isInteger(body.baseRev) ||
      !isState(body.base) ||
      !isState(body.state)
    ) {
      return c.json({ error: 'invalid' }, 400);
    }
    const clientId = body.clientId as string;
    const seq = body.seq as number;
    const baseRev = body.baseRev as number;
    const sent = body.state;
    let base = body.base;
    let conflict = false;
    let wrote = false;

    const result = await storage.transaction((current) => {
      const rev = current?.rev ?? 0;
      const seen = current?.seen ?? {};
      if (current && seq <= (seen[clientId] ?? -1)) return null;

      // If this page's previous write landed after the revision it knows about,
      // that write is what it has really changed since.
      const own = lastFrom.get(clientId);
      if (own && own.rev > baseRev) base = own.state;

      let next = sent;
      // A lower server revision means the file was restored: the page is newer.
      if (baseRev < rev) {
        const merged = merge3(base, sent, current?.state ?? emptyState());
        if (isState(merged.value)) next = merged.value;
        conflict = merged.conflict;
      }
      const others = Object.entries(seen).filter(([id]) => id !== clientId);
      wrote = true;
      return {
        app: 'study-system',
        rev: rev + 1,
        savedAt: new Date().toISOString(),
        state: next,
        seen: Object.fromEntries([...others.slice(-SEEN_LIMIT), [clientId, seq]]),
      };
    });
    if (wrote) lastFrom.set(clientId, { rev: result!.rev, state: sent });
    return c.json({
      rev: result?.rev ?? 0,
      state: result?.state ?? emptyState(),
      conflict,
      notice: storage.notice(),
    });
  });

  app.get('/api/summaries/:id/files', async (c) => {
    const id = c.req.param('id');
    if (!isId(id)) return c.json({ error: 'invalid' }, 400);
    c.header('Cache-Control', 'no-store');
    return c.json({ files: await summaries.list(id) });
  });

  /** Adds a file, or puts one in the place of the file `replaces`. */
  async function upload(c: Context, replaces: string | null) {
    const id = c.req.param('id') ?? '';
    if (!isId(id)) return c.json({ error: 'invalid' }, 400);
    const length = c.req.header('content-length');
    const expected = length === undefined ? null : Number(length);
    // Refused before a byte is written.
    if (expected !== null && expected > summaries.maxBytes) {
      return c.json({ error: 'too-large' }, 413);
    }
    const body = c.req.raw.body;
    if (!body) return c.json({ error: 'not-pdf' }, 415);
    try {
      const name = cleanName(c.req.header('x-file-name'));
      return c.json(await summaries.save(id, replaces, name, body, expected));
    } catch (error) {
      if (!(error instanceof UploadRefused)) throw error;
      return c.json({ error: error.reason }, REFUSED[error.reason]);
    }
  }

  app.put('/api/summaries/:id/files', (c) => upload(c, null));
  app.put('/api/summaries/:id/files/:v', (c) => upload(c, c.req.param('v')));

  app.delete('/api/summaries/:id/files/:v', async (c) => {
    const id = c.req.param('id');
    if (!isId(id)) return c.json({ error: 'invalid' }, 400);
    return c.json(await summaries.remove(id, c.req.param('v')));
  });

  app.post('/api/summaries/:id/files/:v/restore', bodyLimit({ maxSize: 1024 }), async (c) => {
    const id = c.req.param('id');
    const body: unknown = await c.req.json().catch(() => null);
    if (
      !isId(id) ||
      !isPlain(body) ||
      !(body.instead === null || typeof body.instead === 'string')
    ) {
      return c.json({ error: 'invalid' }, 400);
    }
    const files = await summaries.restore(id, c.req.param('v'), body.instead);
    return files ? c.json({ files }) : c.json({ error: 'changed' }, 409);
  });

  // A page left open from when a subject had one summary: it may still look, but
  // its idea of "the file" is out of date, so it changes nothing.
  app.get('/api/summaries/:id', async (c) => {
    const id = c.req.param('id');
    if (!isId(id)) return c.json({ error: 'invalid' }, 400);
    c.header('Cache-Control', 'no-store');
    return c.json({ summary: (await summaries.list(id))[0] ?? null });
  });
  app.on(['PUT', 'DELETE'], '/api/summaries/:id', (c) => c.json({ error: 'changed' }, 409));
  app.post('/api/summaries/:id/restore', (c) => c.json({ error: 'changed' }, 409));

  // The last part of the address is only there to name the file for the viewer.
  app.get('/api/summaries/:id/file/:name?', async (c) => {
    const id = c.req.param('id');
    const found = isId(id) ? await summaries.open(id, c.req.query('v')) : null;
    if (!found) return c.text('مفيش ملخص محفوظ للمادة دي.', 404);
    const handle = await retry(() => open(found.path, 'r'));
    const { size } = await handle.stat();
    const range = rangeOf(c.req.header('range'), size);
    if (range === 'unsatisfiable') {
      await handle.close();
      return c.body(null, 416, { 'Content-Range': `bytes */${size}` });
    }
    const { start, end } = range ?? { start: 0, end: size - 1 };
    const headers: Record<string, string> = {
      'Content-Type': 'application/pdf',
      'Content-Disposition': inlineAs(found.file.name),
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
    };
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    if (c.req.method === 'HEAD') {
      await handle.close();
      return c.body(null, range ? 206 : 200, headers);
    }
    // The stream closes the file when it ends or the reader goes away.
    const stream = Readable.toWeb(handle.createReadStream({ start, end }));
    return c.body(stream as ReadableStream<Uint8Array>, range ? 206 : 200, headers);
  });

  app.all('/api/*', (c) => c.json({ error: 'not found' }, 404));

  if (distDir) {
    const root = resolve(distDir);
    app.get('*', async (c) => {
      if (!ready()) return c.html(WAIT_PAGE, 503);
      let path: string;
      try {
        path = decodeURIComponent(new URL(c.req.url).pathname);
      } catch {
        return c.text('bad request', 400);
      }
      const wanted = resolve(join(root, path));
      const inside = wanted.startsWith(root + sep) && extname(wanted) !== '';
      const target = inside ? wanted : join(root, 'index.html');
      try {
        const data = await readFile(target);
        c.header('Content-Type', TYPES[extname(target)] ?? 'application/octet-stream');
        // Built assets carry a content hash in their names; the page does not.
        c.header(
          'Cache-Control',
          path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
        return c.body(new Uint8Array(data));
      } catch {
        return c.text('not found', 404);
      }
    });
  }

  return app;
}
