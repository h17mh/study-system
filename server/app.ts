/** The local API, and the built app when `distDir` is given. */
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { merge3 } from '../src/shared/merge.ts';
import { emptyState, isId, isPlain, isState, type AppState } from '../src/shared/state.ts';
import type { Storage } from './storage.ts';

export interface AppOptions {
  storage: Storage;
  /** `host:port` values this server answers to. */
  hosts: () => string[];
  distDir?: string;
  /** False while the app is still being built. */
  ready?: () => boolean;
  serverHash?: string;
}

const SEEN_LIMIT = 40;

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

export function createApp({ storage, hosts, distDir, ready = () => true, serverHash }: AppOptions) {
  const app = new Hono();
  /** What each open page last sent, and the revision that write produced. */
  const lastFrom = new Map<string, { rev: number; state: AppState }>();

  app.use('*', async (c, next) => {
    // A foreign Host means a website pointed its own name at this machine.
    const host = c.req.header('host') ?? '';
    if (!hosts().includes(host)) return c.text('forbidden', 403);
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      if (c.req.header('origin') !== `http://${host}`) return c.text('forbidden', 403);
      if (!c.req.header('content-type')?.startsWith('application/json')) {
        return c.text('unsupported', 415);
      }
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
