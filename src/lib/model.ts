// The data Bullet keeps and syncs. Every record carries an id, a type and the
// time of its last change; the newer version wins when two devices disagree.

import type { DayKey } from './dates';

export type PaperStyle = 'grid' | 'lines' | 'dots';
export type ColorMode = 'text' | 'marker';
export type FontKey = string;
/** "6 DIENSTAG" or "DIENSTAG 6" */
export type DayFormat = 'zahl' | 'tag';
/** How the heading of a day is set off. */
export type DayStyle = 'marker' | 'woche' | 'linie' | 'striche' | 'rahmen' | 'ohne';
export type CalendarRole = 'termine' | 'besonderes' | 'aus';
export type ReminderMode = 'google' | 'eve' | 'none';

interface Base {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface Task extends Base {
  type: 'task';
  text: string;
  categoryId: string | null;
  important: boolean;
  /** Hard deadline; never shown as a date, it only makes the task appear. */
  deadline: DayKey | null;
  createdAt: number;
  /** When the box was ticked (real time), drives the strike order and hiding. */
  doneAt: number | null;
  /** The day the task counts as done on (can be set afterwards). */
  doneDay: DayKey | null;
  /** What was last written to Google for the deadline (null: nothing there). */
  gcalSig?: string | null;
  /** A longer note on the post-it. */
  note?: string;
  /** The appointment this task prepares (its day was the first deadline). */
  link?: TaskLink;
  /** Photos (ids; the pictures themselves are kept apart, see photos.ts). */
  photos?: string[];
  /** A bank transfer the task stands for, e.g. an invoice to pay. */
  pay?: Payment;
  /** The tasks this one comes after: it waits (out of the list) until all are done. */
  after?: string[];
  /** The day a deadline was pushed on to the next: ">" in its box that day; the deadline stays. */
  deferredOn?: DayKey | null;
  /**
   * Taking a break in the beach chair ("Strandkorb"): since when (none: in the lists). It is off
   * the lists until fetched back; its deadline still shows.
   */
  parked?: number | null;
  /** when the note "für heute" last asked about it in the beach chair */
  parkSeen?: number | null;
  /** How often it had been carried on when "passt so" was said to the hint about it (it comes back later). */
  carryOk?: number | null;
  /** The project the task belongs to: in the master list it stands only inside its project. */
  projectId?: string | null;
  /**
   * The next step of its project: it stands in the master list in place of the
   * project (one open at a time; done ones keep the mark and stay struck there).
   */
  next?: boolean;
  /** The area of its project it belongs to (none: it stands below the boxes). */
  areaId?: string | null;
  /** The task it is part of (a subtask; one level only, within a project). */
  parentId?: string | null;
  /** Lies with someone else for now ("wartet auf …"): who, and since when. */
  pending?: Pending | null;
  /** On whom it waited last, and when that was written: the name is offered again (`pendingNames`). */
  waitedOn?: { who: string; at: number };
  /**
   * Done or given away together with its task (the question when that was
   * done): opened again, the task takes it back. `at` is the task's doneAt.
   */
  byParent?: { at: number; was: 'done' | 'pending' } | null;
  /** Its place in the queue of its project's final spurt (smaller first; none: after those with one). */
  rank?: number | null;
  /** A task that does something by itself: "haushalt" plans the chores of the day it is written into. */
  smart?: 'haushalt';
}

export interface Pending {
  /** whom or what it waits for, e.g. "Thomas", "Claude", "Antwort von Lena" */
  who: string;
  since: number;
  /** when it was last asked about (heute nachhaken / noch warten): asked again a week later */
  nudgedAt?: number | null;
}

export interface Payment {
  name: string;
  iban: string;
  /** as typed, e.g. "1.234,56" */
  amount: string;
  purpose: string;
}

export interface TaskLink {
  /** "calendarId|eventId" for a Google appointment, "special|id|day" for something special. */
  key: string;
  title: string;
  day: DayKey;
}

export interface Category extends Base {
  type: 'category';
  name: string;
  color: string;
  /** A small symbol drawn finely in black on its blot (a key of the things among the project icons). */
  icon?: string | null;
  createdAt: number;
}

/**
 * A project: in the master list one line with its icon instead of all its
 * tasks; it has a page of its own.
 */
export interface Project extends Base {
  type: 'project';
  name: string;
  /** A hand-drawn icon (key of ICON_SHAPES), or "eigen" for one drawn by the person (see drawing). */
  icon: string;
  /** The colour of the icon: "#rrggbb", or (from before) a key of PROJECT_COLORS. */
  color: string;
  /** An icon drawn by the person: its strokes as SVG paths on 24 × 24. */
  drawing?: string[];
  createdAt: number;
  /** Notes on the project page: what it is about, ideas, things to know. */
  note?: string;
  /** Finished: struck through in the master list like a done task. */
  doneAt?: number | null;
  /** The category it belongs to: it stands on that category's page, its new tasks take it on. */
  categoryId?: string | null;
  /**
   * A final spurt ("Endspurt"): a short time of intense work on it, till a day. Meanwhile its
   * tasks stand one after the other in a box under today (see lib/rush.ts).
   */
  rush?: { until: DayKey; since: number } | null;
}

/** A part of a project (e.g. one area of an app): a box of its own on the project page. */
export interface Area extends Base {
  type: 'area';
  projectId: string;
  name: string;
  /** Its place among the boxes of the project (smaller first). */
  order: number;
  createdAt: number;
}

/** A task written into a day. Dragging copies: the earlier entry stays. */
export interface Entry extends Base {
  type: 'entry';
  taskId: string;
  day: DayKey;
  createdAt: number;
  /** Written in afterwards, done (the post-it's "erledigt"): unticked, it leaves the day again. */
  retro?: boolean;
  /** Ticked in the final spurt of this project: in the day such ones are folded into one line. */
  rush?: string;
}

export interface Special extends Base {
  type: 'special';
  text: string;
  date: DayKey;
  yearly: boolean;
  createdAt: number;
}

/** An appointment from Google that should not be shown (the event itself stays as it is). */
export interface Hide extends Base {
  type: 'hide';
  /** "calendarId|eventId" for one appointment, "calendarId|series:id" for all its repetitions. */
  key: string;
  title: string;
  /** When it was, as shown in the list of hidden appointments. */
  when: string;
  createdAt: number;
}

/**
 * A decoration stuck on the page: a stamp, a sticker, a doodle or a strip of
 * washi tape. It does nothing; it only lies there, on a day or on the head of
 * a week, and scrolls with it.
 */
export interface Deco extends Base {
  type: 'deco';
  /** Which one (a key of DECO_PIECES). */
  piece: string;
  /** What it sticks to: "day|2026-10-09", or "week|2026-10-05" for the head of that week. */
  anchor: string;
  /** Its middle: x as a share of the width of what it sticks to, y in rows of the paper from its top. */
  x: number;
  y: number;
  /** 1 is its own size. */
  size: number;
  /** Turned by so many degrees. */
  rot: number;
  /** The date a postmark shows. */
  date?: DayKey;
  createdAt: number;
}

/** A milestone reached: it gives one piece of decoration (once; the id comes from the milestone). */
export interface Award extends Base {
  type: 'award';
  /** A key of MILESTONES. */
  milestone: string;
  at: number;
  /** The day it was earned on. */
  day?: DayKey;
  /** Shown and put away (on any device): it is not announced again. */
  seen: boolean;
}

export interface Settings extends Base {
  type: 'settings';
  paperSidebar: PaperStyle;
  paperMain: PaperStyle;
  colorMode: ColorMode;
  font: FontKey;
  hideDoneAfterDays: number;
  calendars: Record<string, CalendarRole>;
  bulletCalendarId: string | null;
  reminders: ReminderMode;
  dayFormat: DayFormat;
  dayStyle: DayStyle;
  sounds: boolean;
  /** "Aufräumen": tasks done up to this time are off the list (they stay in the archive). */
  listClearedAt: number;
  /** The colour of the cover the pages lie on: a key of COVER_COLORS or "#rrggbb". */
  cover: string;
  /** Follow-ups written before they belonged to the appointment of their mother have been taken up (once per person). */
  followUpsAdopted: boolean;
  /** Decoration: milestones give stamps, stickers and doodles to stick on the page. */
  deco: boolean;
  /** Body weight for the levels of the training (none: about the average). */
  bodyWeight?: number | null;
  /** Minutes for the household on each weekday, Monday first. */
  choreMinutes: number[];
}

export type ChoreUnit = 'tage' | 'wochen' | 'monate';

/** A chore of the household: what, how often, how long; and when it was last done. */
export interface Chore extends Base {
  type: 'chore';
  name: string;
  /** every so many days, weeks or months */
  every: number;
  unit: ChoreUnit;
  /** minutes it takes; max above min: it may be done shorter on a day with little time */
  min: number;
  max: number;
  /** the day it was last done, and how much of it (a share of max: done shorter, it is due sooner) */
  lastDone?: DayKey | null;
  lastShare?: number;
  /** worse to leave undone ("!"): once due, it counts twice as urgent */
  important?: boolean;
  createdAt: number;
}

/** One chore on a day: planned (or counted in), for so many minutes, done or not. */
export interface ChoreItem {
  choreId: string;
  minutes: number;
  done: boolean;
  /** what the chore said before it was ticked here (unticked, it is put back) */
  before?: { lastDone: DayKey | null; lastShare: number } | null;
}

/**
 * The chores of one day (id from the day): the plan of the smart task. Whether
 * one is done comes from its tick (see ChoreTick; `done` and `extra` here only
 * from before ticks were kept apart, and in the view of a day put together).
 */
export interface ChoreDay extends Base {
  type: 'choreday';
  day: DayKey;
  /** the minutes of this day, if set for it alone */
  budget?: number | null;
  /** what the smart task holds this day */
  items: ChoreItem[];
  /** done this day outside it (ticked on the household page) */
  extra: ChoreItem[];
  /** swapped out this day: not planned again */
  skipped?: string[];
  /** how many chores were due (and not left out) when it was last planned: none, and the day is clean */
  due?: number;
  /** (only in the view of a day, never stored) whether the smart task planned it */
  planned?: boolean;
}

/**
 * A chore ticked (or unticked again) on a day: a record of its own (id from day
 * and chore), so that ticks on two devices at once never overwrite each other.
 */
export interface ChoreTick extends Base {
  type: 'choretick';
  day: DayKey;
  choreId: string;
  done: boolean;
  /** how long it was done */
  minutes: number;
  /** what the chore said before it was ticked (unticked, it is put back) */
  before?: { lastDone: DayKey | null; lastShare: number } | null;
}

/** The frame drawn around a thought ('marker' is from before marks had their own field: a highlight, no frame). */
export type ThoughtStyle = 'plain' | 'box' | 'cloud' | 'circle' | 'burst' | 'marker';
/** A stroke under or behind the words. */
export type ThoughtMark = 'marker' | 'underline' | 'double' | 'wavy';
/** A little drawing beside a thought. */
export type ThoughtDoodle =
  | 'star' | 'bang' | 'question' | 'check' | 'heart' | 'bulb' | 'bolt' | 'flower'
  | 'target' | 'skill' | 'money' | 'music' | 'clock' | 'chat' | 'person' | 'pin' | 'flag' | 'book';

/**
 * A thought on the idea sheet of a project: written freely anywhere on the
 * paper, around the project's name in the middle. Not (yet) a task; it can become one.
 */
export interface Thought extends Base {
  type: 'thought';
  projectId: string;
  text: string;
  /** where it lies, in squares of the paper from the middle (where the name of the project stands) */
  x: number;
  y: number;
  style: ThoughtStyle;
  /** a stroke under or behind the words */
  mark?: ThoughtMark | null;
  /** written big, to stand out */
  big?: boolean;
  /** the colour of the pen: a key of THOUGHT_COLORS (none: ink) */
  color?: string | null;
  /** a little drawing beside it */
  doodle?: ThoughtDoodle | null;
  /** a note to it, as a task has (a small "i" shows there is one) */
  note?: string | null;
  /** its frame filled in with a marker: 'projekt' or a key of the marker colours (none: empty) */
  fill?: string | null;
  /** the task it became (its box shows whether that is done) */
  taskId?: string | null;
  createdAt: number;
}

/** A thread drawn between two thoughts (or a thought and the name in the middle: "root"); the id comes from the pair. */
export type ThreadLineStyle = 'solid' | 'dashed' | 'dotted' | 'thick' | 'double';

export interface Thread extends Base {
  type: 'thread';
  projectId: string;
  from: string;
  to: string;
  /** arrowheads: at the end it goes to, at its start, at both (none: a plain line) */
  arrow?: 'to' | 'from' | 'both' | null;
  /** bent by hand: where its middle lies, across the line (px) and along it (share of its length); none: its own little bow */
  bend?: { n: number; t: number } | null;
  /** written small along it */
  label?: string | null;
  /** the pen of the line (a key of the thought colours; none: ink) and of its writing (none: as the line) */
  color?: string | null;
  labelColor?: string | null;
  /** how it is drawn (none: a plain line) */
  line?: ThreadLineStyle | null;
  createdAt: number;
}

/**
 * Looking back on a week (on its Sunday, or later): the question of the week and what was
 * answered, and a free note. One per week (its id from its Monday). (`focus`, what should come
 * first in the next week, is from before: no longer asked or shown.)
 */
export interface Review extends Base {
  type: 'review';
  /** the Monday of the week */
  week: DayKey;
  question?: string | null;
  answer?: string | null;
  note?: string | null;
  focus?: string[];
}

/** A machine (or exercise) at the gym: its name, what its numbers mean, how it is set up. */
export interface Exercise extends Base {
  type: 'exercise';
  name: string;
  /** what the weight is counted in: kg (none) or a level of the machine */
  unit?: 'kg' | 'stufe' | null;
  /** how it is set up (seat, back rest …) */
  note?: string | null;
  /** the muscles it works (keys of MUSCLES in lib/training.ts): for the rest they need */
  muscles?: string[];
  /** its drawing (a key of MACHINES in ui/machineIcons.tsx) */
  icon?: string | null;
  createdAt: number;
}

/**
 * One time on a machine: the weight, how many repetitions (and sets). Each is a record of
 * its own: a new one never overwrites an old one, so the way there stays to be seen.
 */
export interface Lift extends Base {
  type: 'lift';
  exerciseId: string;
  day: DayKey;
  weight: number;
  reps: number;
  sets?: number | null;
  /** each set on its own (weight, repetitions), as written set by set; weight/reps/sets above sum them up */
  rows?: { w: number; r: number }[];
  createdAt: number;
}

/**
 * A surprise package of a day (one per day, its id from the day): a hidden task, taken on
 * (two hours to do it) or not; done in time, something special for a day (`special`, a key
 * of lib/gifts.ts SPECIALS).
 */
export interface Gift extends Base {
  type: 'gift';
  day: DayKey;
  taskId?: string | null;
  acceptedAt?: number | null;
  declined?: boolean | null;
  wonAt?: number | null;
  special?: string | null;
}

export type AnyRecord = Task | Category | Project | Area | Entry | Special | Settings | Hide | Deco | Award | Chore | ChoreDay | ChoreTick | Thought | Thread | Review | Exercise | Lift | Gift;
export type RecordType = AnyRecord['type'];
export const RECORD_TYPES: RecordType[] = ['task', 'category', 'project', 'area', 'entry', 'special', 'settings', 'hide', 'deco', 'award', 'chore', 'choreday', 'choretick', 'thought', 'thread', 'review', 'exercise', 'lift', 'gift'];

export const SETTINGS_ID = 'settings';

export const DEFAULT_SETTINGS: Settings = {
  id: SETTINGS_ID,
  type: 'settings',
  updatedAt: 0,
  paperSidebar: 'dots',
  paperMain: 'dots',
  colorMode: 'text',
  font: 'patrick',
  hideDoneAfterDays: 7,
  calendars: {},
  bulletCalendarId: null,
  reminders: 'google',
  dayFormat: 'zahl',
  dayStyle: 'marker',
  sounds: true,
  listClearedAt: 0,
  cover: 'nachtblau',
  followUpsAdopted: false,
  deco: true,
  choreMinutes: [30, 30, 30, 30, 30, 30, 30],
};

/** An appointment read from Google (not synced, cached per week). */
export interface CalEvent {
  id: string;
  calendarId: string;
  title: string;
  /** ISO date-time for timed events, DayKey for all-day events. */
  start: string;
  end: string;
  allDay: boolean;
  kind: 'termin' | 'besonderes';
  /** Id of the repeating event this one belongs to. */
  seriesId?: string;
}
