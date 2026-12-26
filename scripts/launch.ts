/**
 * What start.bat runs: reuse a server that is already up, rebuild when the
 * sources changed, serve on 127.0.0.1 only, and open the browser.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from '../server/app.ts';
import { dataDir, localHosts, ROOT } from '../server/config.ts';
import { createStorage } from '../server/storage.ts';
import { createSummaries } from '../server/summaries.ts';

const PORT = Number(process.env.STUDY_PORT || 4747);
const URL_ = `http://127.0.0.1:${PORT}`;
const DIST = join(ROOT, 'dist');
const STAMP = join(DIST, '.build-hash');

function hashOf(paths: string[]): string {
  const hash = createHash('sha1');
  const add = (path: string) => {
    if (!existsSync(path)) return;
    if (statSync(path).isDirectory()) {
      for (const name of readdirSync(path).sort()) add(join(path, name));
      return;
    }
    if (path.endsWith('.test.ts')) return;
    hash.update(relative(ROOT, path)).update(readFileSync(path));
  };
  for (const path of paths) add(join(ROOT, path));
  return hash.digest('hex');
}

const buildHash = () =>
  hashOf(['src', 'server', 'content/subjects.json', 'index.html', 'vite.config.ts', 'package-lock.json']);
/** The running process only has to restart when its own code changed. */
const serverHash = () => hashOf(['server', 'src/shared', 'src/lib/dates.ts', 'scripts/launch.ts']);

// Asynchronous, so the waiting page and health check answer during a build.
async function buildIfStale(): Promise<void> {
  const wanted = buildHash();
  const built = existsSync(STAMP) && existsSync(join(DIST, 'index.html'));
  if (built && readFileSync(STAMP, 'utf8') === wanted) return;
  console.log('Building the app, this takes a few seconds...');
  const vite = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const status = await new Promise((done) => {
    spawn(process.execPath, [vite, 'build', '--logLevel', 'warn'], { cwd: ROOT, stdio: 'inherit' })
      .on('error', done)
      .on('exit', done);
  });
  if (status !== 0) throw new Error('The build failed.');
  writeFileSync(STAMP, wanted);
}

function openBrowser() {
  if (process.env.STUDY_NO_OPEN) return;
  if (process.platform !== 'win32') return console.log(`Open ${URL_}`);
  spawn('cmd.exe', ['/d', '/c', 'start', '""', URL_], {
    stdio: 'ignore',
    windowsVerbatimArguments: true,
  }).unref();
}

type Health = { app?: string; ready?: boolean; serverHash?: string };

async function health(): Promise<Health | null> {
  try {
    const response = await fetch(`${URL_}/api/health`, { signal: AbortSignal.timeout(2000) });
    return (await response.json()) as Health;
  } catch {
    return null;
  }
}

/** Another window owns the port: wait for it, refresh its files, open the page. */
async function join_(): Promise<void> {
  for (let i = 0; i < 240; i++) {
    const other = await health();
    if (other?.app !== 'study-system') break;
    if (other.ready) {
      await buildIfStale();
      if (other.serverHash !== serverHash()) process.exitCode = 3;
      console.log(`Already running: ${URL_}`);
      return openBrowser();
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Port ${PORT} is used by another program.`);
}

function main() {
  let ready = false;
  const storage = createStorage(dataDir());
  const app = createApp({
    storage,
    summaries: createSummaries(dataDir()),
    hosts: () => localHosts(PORT),
    distDir: DIST,
    ready: () => ready,
    serverHash: serverHash(),
  });
  // Listening first reserves the port, so only one window ever builds.
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: PORT }, async () => {
    try {
      await buildIfStale();
    } catch (error) {
      console.error(error);
      process.exit(1);
    }
    ready = true;
    void storage.read().catch((e) => console.error(e));
    console.log(`Study System: ${URL_}`);
    console.log('Keep this window open. Close it to stop.');
    openBrowser();
  });
  server.on('error', (error: NodeJS.ErrnoException) => {
    const busy = error.code === 'EADDRINUSE';
    (busy ? join_() : Promise.reject(error)).catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
  });
}

main();
