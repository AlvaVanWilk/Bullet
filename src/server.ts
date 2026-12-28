// Talking to api.php: who is signed in, and the sync of records between
// devices. Without a server (preview, development) the app runs on its own.

import { inApp, offerToApp, tellApp } from './native';
import { clearPhotos, unsentPhotos, uploadPending } from './photos';
import { begunWords, forgetDrafts, readLocal, writeLocal } from './store/local';
import { store } from './store/store';

export interface User {
  email: string;
  name: string;
  google: boolean;
  /** May let family members in (Einstellungen → Familie). */
  admin?: boolean;
}

export type ServerState =
  | { mode: 'checking' }
  | { mode: 'local' }
  | { mode: 'signedOut'; configured: boolean; note: string | null; offline?: boolean }
  | { mode: 'signedIn'; user: User; offline: boolean };

let state: ServerState = { mode: 'checking' };
const listeners = new Set<() => void>();
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncing = false;
let syncAgain = false;
const syncListeners = new Set<() => void>();

export function serverState(): ServerState {
  return state;
}

export function onServerState(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Called after a sync that reached the server: whenever something moved, otherwise every now and then. */
export function onSynced(fn: () => void): () => void {
  syncListeners.add(fn);
  return () => syncListeners.delete(fn);
}

function setState(next: ServerState) {
  state = next;
  for (const fn of listeners) fn();
}

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export async function api<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch('api.php', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Bullet': '1' },
    body: JSON.stringify({ action, ...body }),
  });
  let data: { ok?: boolean; error?: string } | null = null;
  try {
    data = await res.json();
  } catch {
    throw new ApiError(res.status, 'no_server');
  }
  if (!res.ok || !data?.ok) throw new ApiError(res.status, data?.error ?? 'server');
  return data as T;
}

async function fetchStatus(): Promise<{ app?: string; configured?: boolean; user?: User | null } | 'offline' | 'none'> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch('api.php?action=status', { credentials: 'same-origin', signal: ctrl.signal, cache: 'no-store' });
    // No server at all (preview, development): the file is missing or comes back unrun.
    if (res.status === 404) return 'none';
    const text = await res.text();
    if (text.trimStart().startsWith('<?php')) return 'none';
    try {
      const data = JSON.parse(text);
      if (data?.app === 'bullet') return data;
    } catch {
      /* an error page of the web space */
    }
    return 'offline';
  } catch {
    // no answer at all: no network, or the server is down
    return 'offline';
  } finally {
    clearTimeout(timer);
  }
}

/** Find out at start whether there is a server and who is signed in; `fromApp`: signed in through the native app. */
export async function connect(fromApp?: { ticket: string; secret: string }): Promise<void> {
  // The preview page (a single file without server) always runs on its own.
  if (import.meta.env.VITE_PREVIEW) {
    setState({ mode: 'local' });
    return;
  }
  const params = new URLSearchParams(location.search);
  const reason = params.get('grund');
  const note = params.get('anmeldung') && (reason ? `${params.get('anmeldung')}:${reason}` : params.get('anmeldung'));
  const ticket = fromApp?.ticket ?? params.get('ticket');
  if (params.has('anmeldung') || params.has('ticket')) history.replaceState(null, '', location.pathname);
  // Back from Google: this device fetches its own session with the one-time ticket.
  if (ticket) {
    try {
      await api('redeem', { ticket, ...(fromApp ? { secret: fromApp.secret } : {}) });
    } catch {
      /* expired or used: the status below shows the sign-in page again */
    }
  }
  const status = await fetchStatus();
  const known = readLocal<User | null>('user', null);

  if (status === 'none' || status === 'offline') {
    if (status === 'none' && !known) {
      setState({ mode: 'local' });
      return;
    }
    // Someone signed in here before: never fall back to the preview, wait for the server.
    setState(known ? { mode: 'signedIn', user: known, offline: true } : { mode: 'signedOut', configured: true, note: null, offline: true });
    if (known) {
      void tellApp({ kind: 'signedIn' });
      startSyncLoop();
    } else {
      askAgainSoon();
    }
    return;
  }
  if (status.user) {
    // The data on this device belongs to whoever signed in last (kept even when that session ran out):
    // someone else signing in starts from an empty page and never sees or takes over that data.
    const owner = readLocal<string | null>('owner', known?.email ?? null);
    if (owner ? owner !== status.user.email : !store.isEmpty()) {
      // (in the app the page of the one before is still open: it starts anew, and nothing begun on it
      // gets into the journal of the next one)
      if (fromApp) { location.reload(); return; }
      await clearDevice();
    }
    writeLocal('owner', status.user.email);
    writeLocal('user', status.user);
    void navigator.storage?.persist?.().catch(() => {});
    setState({ mode: 'signedIn', user: status.user, offline: false });
    void tellApp({ kind: 'signedIn' });
    startSyncLoop();
    void syncNow();
  } else {
    setState({ mode: 'signedOut', configured: !!status.configured, note });
  }
}

/** The first start on a device without a connection: asked again until the server answers. */
function askAgainSoon() {
  const again = () => {
    clearTimeout(timer);
    removeEventListener('online', again);
    if (state.mode === 'signedOut' && state.offline) void connect();
  };
  const timer = setTimeout(again, 8000);
  addEventListener('online', again);
}

/** Nothing of whoever was signed in here stays on the device. */
async function clearDevice(): Promise<void> {
  forgetDrafts();
  await store.clear();
  await clearPhotos();
}

export function signIn(hint?: string) {
  // Google refuses to be shown inside an app: the app opens it in a browser sheet of its own
  if (inApp) {
    void tellApp({ kind: 'signIn', hint: hint ?? null });
    return;
  }
  location.href = `oauth.php?start=1${hint ? `&hint=${encodeURIComponent(hint)}` : ''}`;
}

export async function signOut(): Promise<void> {
  await syncNow();
  await uploadPending();
  // what could not be sent yet, or stands begun on a line, would be gone with the local data
  const unsent = store.pendingChanges().length + unsentPhotos();
  const begun = begunWords();
  const lost = [
    unsent && `${unsent === 1 ? 'Eine Änderung ist' : `${unsent} Änderungen sind`} noch nicht abgeglichen (kein Netz?).`,
    begun.length && `Angefangen und nicht eingetragen: ${begun.map((t) => `„${t}“`).join(', ')}.`,
  ].filter(Boolean);
  if (lost.length && !confirm(`${lost.join('\n')}\nTrotzdem abmelden? Das geht dann verloren.`)) return;
  try {
    await api('logout');
  } catch {
    /* sign out locally anyway */
  }
  writeLocal('user', null);
  writeLocal('owner', null);
  await clearDevice();
  void tellApp({ kind: 'signedOut' });
  setState({ mode: 'signedOut', configured: true, note: null });
}

offerToApp({
  signIn: (ticket, secret) => connect({ ticket, secret }),
  signInFailed: (note) => {
    // (asked again only for the calendar: the page stays as it is)
    if (state.mode === 'signedOut') setState({ ...state, note });
  },
  sync: () => void syncNow(),
  apply: (records) => { store.applyRemote(records); store.lookElsewhere(); },
});

// --- sync ----------------------------------------------------------------------

let loopStarted = false;

function startSyncLoop() {
  if (loopStarted) return;
  loopStarted = true;
  store.onLocalChange = () => {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => void syncNow(), 1200);
    if (inApp) {
      if (handTimer) clearTimeout(handTimer);
      handTimer = setTimeout(handOver, 250);
    }
  };
  // while the page is in front, what was written elsewhere (another device, the Watch, Siri) comes
  // by itself: soon while the page is in use, now and then while it only lies there
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const quiet = Date.now() - Math.max(lastTouch, lastNews) > BUSY_MS;
    if (Date.now() - lastSync >= (quiet ? POLL_MS : BUSY_POLL_MS) - 500) void syncNow();
  }, BUSY_POLL_MS);
  addEventListener('online', () => void syncNow());
  addEventListener('focus', () => void syncNow());
  addEventListener('pageshow', () => void syncNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
    else {
      if (inApp) handOver();
      void store.saveNow();
    }
  });
  // Siri over the open page does not hide it: the first touch after a quiet while fetches what is new
  addEventListener('pointerdown', () => {
    lastTouch = Date.now();
    if (Date.now() - lastSync > TOUCH_SYNC_MS) void syncNow();
  }, { capture: true, passive: true });
}

/** What changed here goes to the native app at once: its widgets and the Watch do not wait for the server. */
function handOver() {
  if (handTimer) clearTimeout(handTimer);
  handTimer = null;
  const changed = store.pendingChanges();
  if (changed.length) void tellApp({ kind: 'records', json: JSON.stringify(changed) });
}
let handTimer: ReturnType<typeof setTimeout> | null = null;

/** How often a page in front asks the server for news … */
const POLL_MS = 20000;
/** … and how often while it is in use, or something just came from another device. */
const BUSY_POLL_MS = 5000;
const BUSY_MS = 3 * 60 * 1000;
/** A touch fetches news if the last sync is longer ago than this. */
const TOUCH_SYNC_MS = 5000;
let lastSync = 0;
let lastTold = 0;
let lastTouch = 0;
let lastNews = 0;

/** Records sent at most in one go (the server takes up to 2000, and a few MB). */
const SYNC_BATCH = 400;
let inflight: Promise<void> | null = null;

/** Exchanges changes with the server; while one runs, another round follows and this waits for it. */
export function syncNow(): Promise<void> {
  if (state.mode !== 'signedIn') return Promise.resolve();
  if (syncing && inflight) {
    syncAgain = true;
    return inflight;
  }
  inflight = runSync().finally(() => { inflight = null; });
  return inflight;
}

async function runSync(): Promise<void> {
  syncing = true;
  lastSync = Date.now();
  let any = false;
  try {
    do {
      syncAgain = false;
      const pending = store.pendingChanges();
      const sent = pending.slice(0, SYNC_BATCH);
      const res = await api<{ seq: number; changes: never[]; rejected?: string[] }>('sync', { since: store.lastSeq, changes: sent });
      // (the server also sends back what was just sent there: no news)
      const mine = new Set(sent.map((r) => r.id));
      if (res.changes.some((r: { id: string }) => !mine.has(r.id))) lastNews = Date.now();
      any ||= sent.length > 0 || res.changes.length > 0;
      store.applyRemote(res.changes);
      // too big for the server (a very long note): it stays here, it is not sent again and again
      store.acknowledge(sent, res.seq);
      if (res.rejected?.length) console.warn('Bullet: zu große Einträge nicht abgeglichen', res.rejected);
      if (pending.length > sent.length) syncAgain = true;
      if (state.mode === 'signedIn' && state.offline) setState({ ...state, offline: false });
    } while (syncAgain);
    store.lookElsewhere();
    if (any) void tellApp({ kind: 'synced' });
    if (any || Date.now() - lastTold >= POLL_MS - 500) {
      lastTold = Date.now();
      for (const fn of syncListeners) fn();
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      writeLocal('user', null);
      setState({ mode: 'signedOut', configured: true, note: 'abgelaufen' });
    } else if (state.mode === 'signedIn' && !state.offline) {
      setState({ ...state, offline: true });
    }
  } finally {
    syncing = false;
  }
}
