/**
 * Keeps the store and the server in step. Changes are saved shortly after they
 * happen, flushed when the page is hidden or closed, retried while the server
 * is away, and journalled in localStorage until the server has confirmed them.
 */
import { equal, merge3 } from '../shared/merge';
import { emptyState, isState, type AppState } from '../shared/state';
import type { StudyStore } from './store';

export interface Notice {
  kind: 'recovered' | 'lost';
  aside: string;
}

export interface SyncInfo {
  status: 'saved' | 'saving' | 'unsaved';
  notice: Notice | null;
  /** Another tab changed the same thing; this tab's value was kept. */
  conflict: boolean;
}

export interface Loaded {
  rev: number;
  state: AppState;
  notice: Notice | null;
}

const PENDING = 'study-pending:';
const DEBOUNCE_MS = 300;
const MAX_RETRY_MS = 5000;
/** Browsers refuse larger bodies on requests that outlive the page. */
const KEEPALIVE_LIMIT = 60_000;

let info: SyncInfo = { status: 'saved', notice: null, conflict: false };
const listeners = new Set<() => void>();

export const syncInfo = {
  get: () => info,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  set(patch: Partial<SyncInfo>) {
    const same = ([k, v]: [string, unknown]) =>
      JSON.stringify(info[k as keyof SyncInfo]) === JSON.stringify(v);
    if (Object.entries(patch).every(same)) return;
    info = { ...info, ...patch };
    listeners.forEach((listener) => listener());
  },
  dismiss() {
    if (info.notice) {
      void fetch('/api/notice/dismiss', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      }).catch(() => undefined);
    }
    syncInfo.set({ notice: null, conflict: false });
  },
};

interface Reply {
  rev: number;
  state: AppState | null;
  notice?: Notice | null;
  conflict?: boolean;
}

const put = (body: string, keepalive = false) =>
  fetch('/api/state', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body,
    keepalive,
  });

async function read(): Promise<Reply> {
  const response = await fetch('/api/state', { cache: 'no-store' });
  if (!response.ok) throw new Error(`load failed: ${response.status}`);
  const reply = (await response.json()) as Reply;
  if (!Number.isInteger(reply.rev) || (reply.state !== null && !isState(reply.state))) {
    throw new Error('load failed: unexpected reply');
  }
  return reply;
}

/** Sends anything an earlier page could not save. */
async function replayPending(): Promise<boolean> {
  let sent = false;
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(PENDING))) {
    const body = localStorage.getItem(key);
    if (body === null) continue;
    const response = await put(body);
    // A body the server calls invalid can never be saved; keep it for a human.
    if (response.status === 400) localStorage.setItem(`study-rejected:${Date.now()}`, body);
    else if (!response.ok) throw new Error(`replay failed: ${response.status}`);
    localStorage.removeItem(key);
    sent = true;
  }
  return sent;
}

/** Throws rather than guess: defaults must never be saved over unread data. */
export async function load(): Promise<Loaded> {
  let reply = await read();
  if (await replayPending()) reply = await read();
  return { rev: reply.rev, state: reply.state ?? emptyState(), notice: reply.notice ?? null };
}

export function startSync(store: StudyStore, loaded: Loaded) {
  const clientId = crypto.randomUUID();
  const key = PENDING + clientId;
  let base = loaded.state;
  let rev = loaded.rev;
  let version = 0;
  let adopting = false;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryDelay = 500;
  let requests = 0;
  let applied = 0;
  syncInfo.set({ notice: loaded.notice });

  const dirty = () => !equal(store.getState(), base);
  const body = () =>
    JSON.stringify({ clientId, seq: version, baseRev: rev, base, state: store.getState() });

  const journal = () => {
    try {
      if (dirty()) localStorage.setItem(key, body());
      else localStorage.removeItem(key);
    } catch {
      // Storage full or blocked: the server save still happens.
    }
  };

  const adopt = (state: AppState) => {
    if (equal(state, store.getState())) return;
    adopting = true;
    store.replace(state);
    adopting = false;
  };

  const schedule = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void save(), ms);
  };

  async function send(keepalive: boolean) {
    const request = ++requests;
    const sent = store.getState();
    const payload = body();
    const response = await put(
      payload,
      keepalive && new Blob([payload]).size < KEEPALIVE_LIMIT,
    );
    if (!response.ok) throw new Error(`save failed: ${response.status}`);
    const reply = (await response.json()) as Reply;
    if (!isState(reply.state)) throw new Error('save failed: unexpected reply');
    // A later request has already answered.
    if (request < applied) return;
    applied = request;
    // Keep whatever changed here while the request was travelling.
    const next = merge3(sent, store.getState(), reply.state).value;
    base = reply.state;
    rev = reply.rev;
    adopt(next);
    journal();
    if (reply.conflict) syncInfo.set({ conflict: true });
    // The file may have been found unreadable while saving.
    if (reply.notice) syncInfo.set({ notice: reply.notice });
  }

  async function save() {
    clearTimeout(timer);
    if (busy) return;
    if (!dirty()) return syncInfo.set({ status: 'saved' });
    busy = true;
    try {
      await send(false);
      retryDelay = 500;
      syncInfo.set({ status: dirty() ? 'saving' : 'saved' });
      if (dirty()) schedule(DEBOUNCE_MS);
    } catch {
      syncInfo.set({ status: 'unsaved' });
      retryDelay = Math.min(MAX_RETRY_MS, retryDelay * 2);
      schedule(retryDelay);
    } finally {
      busy = false;
    }
  }

  async function refresh() {
    if (busy || dirty()) return void save();
    try {
      const reply = await read();
      if (reply.notice) syncInfo.set({ notice: reply.notice });
      if (busy || dirty() || reply.rev === rev) return;
      const state = reply.state ?? emptyState();
      if (reply.rev < rev) {
        // The file went back in time (restored by hand): this page is newer.
        base = state;
        rev = reply.rev;
        version++;
        journal();
        return void save();
      }
      base = state;
      rev = reply.rev;
      adopt(state);
    } catch {
      // Nothing unsaved, so there is nothing to warn about.
    }
  }

  store.subscribe(() => {
    if (adopting) return;
    version++;
    journal();
    if (syncInfo.get().status !== 'unsaved') {
      syncInfo.set({ status: 'saving' });
      schedule(DEBOUNCE_MS);
    }
  });

  const flush = () => {
    if (dirty()) void send(true).catch(() => undefined);
  };
  window.addEventListener('pagehide', flush);
  window.addEventListener('focus', () => void refresh());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
    else void refresh();
  });
}
