// The page inside the native app (iPhone, iPad; see apple/). The app shows this very page and
// adds what a page cannot do: widgets, reminders, the Watch, Siri. For these it keeps a copy
// of the journal of its own and syncs it like any device; over this bridge the two tell each
// other of changes at once, also without a network. In a browser nothing of this exists.

import type { AnyRecord } from './lib/model';

/** Reminders of deadlines, on this device only (the app writes them down, not the journal). */
export interface Reminders {
  /** the evening before */
  eve: boolean;
  /** the day itself */
  day: boolean;
  /** "HH:MM" */
  eveAt: string;
  dayAt: string;
  /** what iOS says: asked about at the first reminder switched on */
  allowed: 'ask' | 'yes' | 'no';
}

type ToApp =
  | { kind: 'signIn'; hint: string | null }
  | { kind: 'signedIn' }
  | { kind: 'signedOut' }
  /** changed on this page and not sent yet (as text: the app keeps every letter of it) */
  | { kind: 'records'; json: string }
  /** the server has it, and something new came from there */
  | { kind: 'synced' }
  | { kind: 'ticked' }
  | { kind: 'share'; title: string; files: { name: string; type: string; data: string }[] }
  | { kind: 'reminders'; set?: Partial<Reminders> };

interface Handler { postMessage(message: ToApp): Promise<unknown> | void }

const handler: Handler | undefined = typeof window === 'undefined' ? undefined
  : (window as unknown as { webkit?: { messageHandlers?: { bullet?: Handler } } }).webkit?.messageHandlers?.bullet;

/** Whether this page runs inside the native app. */
export const inApp = !!handler;
/** In a simulator on the Mac everything stays silent (the app says so before the page starts). */
export const quiet = typeof window !== 'undefined' && !!(window as unknown as { bulletQuiet?: boolean }).bulletQuiet;

/** Says something to the app; its answer, if it has one (null in a browser, or if it does not know this yet). */
export async function tellApp<T = unknown>(message: ToApp): Promise<T | null> {
  try {
    return ((await handler?.postMessage(message)) ?? null) as T | null;
  } catch {
    return null;
  }
}

/** What the app may ask of the page (see WebPage.swift). */
export interface PageForApp {
  /** signed in at Google: the one-time ticket and the app's secret for it */
  signIn(ticket: string, secret: string): Promise<void>;
  /** the sign-in did not work out (a key of NOTES in Login.tsx) */
  signInFailed(note: string): void;
  /** something changed elsewhere on this device or on the Watch: fetch it */
  sync(): void;
  /** records changed by a widget, a reminder or Siri on this device */
  apply(records: AnyRecord[]): void;
  /** a task opened from a reminder or a widget (null: just today) */
  open(taskId: string | null): void;
}

export function offerToApp(page: Partial<PageForApp>) {
  if (inApp) Object.assign(((window as unknown as { bulletPage?: Partial<PageForApp> }).bulletPage ??= {}), page);
}
