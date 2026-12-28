// Small per-device settings (not synced): open sidebar, front tab, what the
// strike animation has already shown. Kept in localStorage; failures are ignored.

import { STORAGE_PREFIX } from '../stage';

export interface DeviceState {
  sidebarOpen: boolean;
  sidebarTab: 'master' | 'categories' | 'projects';
  /** Done tasks up to this time have already been struck through on screen. */
  strikeSeenAt: number;
  /** The day the note "für heute" on today was put away (it comes again the next day). */
  todayNoteClosed?: string | null;
  /** The day the one suggestion of the note "für heute" was taken (no next one that day). */
  todayIdeaTaken?: string | null;
  /** The Monday it was asked about a task in the beach chair, and answered (no next one that day). */
  restedAsked?: string | null;
  /** the special (a gift's id) whose arrival was already played here */
  specialIntro?: string | null;
  /** the special (a gift's id) put to rest here for now (normal paper) */
  specialOff?: string | null;
}

const KEY = `${STORAGE_PREFIX}device`;

// On a phone the list would cover the page, so it starts folded away there.
const narrow = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 760px)').matches;
const DEFAULTS: DeviceState = { sidebarOpen: !narrow, sidebarTab: 'master', strikeSeenAt: 0 };

export function loadDevice(): DeviceState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* private mode or blocked storage */
  }
  return { ...DEFAULTS, strikeSeenAt: Date.now() };
}

export function saveDevice(state: DeviceState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function readLocal<T>(name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + name);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    /* ignore */
  }
  return fallback;
}

export function writeLocal(name: string, value: unknown): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + name, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

// --- begun, not entered yet: the lines one writes on (see ui/fields.tsx) ---------------

type Drafts = Record<string, string>;

export const readDraft = (line: string): string => readLocal<Drafts>('drafts', {})[line] ?? '';

export function writeDraft(line: string, text: string): void {
  const drafts = readLocal<Drafts>('drafts', {});
  if ((drafts[line] ?? '') === text) return;
  if (text) drafts[line] = text;
  else delete drafts[line];
  writeLocal('drafts', drafts);
}

/** What still stands begun on lines of pages one has left (on the line under today it stays until entered). */
export function begunWords(): string[] {
  return Object.values(readLocal<Drafts>('drafts', {}))
    // (a thought is kept with its place on the sheet)
    .map((t) => (t.startsWith('{') ? String((JSON.parse(t) as { text?: string }).text ?? '') : t).trim())
    // (numbers begun in the training are no words)
    .filter((t) => /\p{L}/u.test(t));
}

/** Someone else signs in here (or no one does any more): what was begun goes with the rest. */
export const forgetDrafts = (): void => writeLocal('drafts', {});
