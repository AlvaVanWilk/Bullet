// Milestones: moments that give a piece of decoration (a stamp, a sticker, a
// doodle, washi tape) to stick on the page. Nothing to work towards: there is
// no list of them in the app, each one comes once and as a surprise.

import { addDays, compareDays, weekdayIndex, type DayKey } from './dates';
import { choreDayView, planDone } from './chores';
import { dayItems, linkedTasks, type Snapshot } from './logic';
import type { Lift, Task } from './model';
import { better, levelOf, liftsOf } from './training';

export interface Milestone {
  key: string;
  /** The piece of decoration it gives (a key of DECO_PIECES). */
  piece: string;
  /** What happened, under the picture. */
  why: string;
  /** A line that goes with it. */
  saying: string;
}

export const MILESTONES: Milestone[] = [
  { key: 'tag', piece: 'poststempel', why: 'Alles erledigt, was an einem Tag stand.', saying: 'Mit Brief und Siegel.' },
  { key: 'freitag', piece: 'feierabend', why: 'An einem Freitag alles erledigt, was im Tag stand.', saying: 'Das Wochenende darf kommen.' },
  { key: 'fuenf', piece: 'funkeln', why: 'Fünf Aufgaben an einem Tag erledigt.', saying: 'Da funkelt was.' },
  { key: 'zehn', piece: 'wimpel', why: 'Zehn Aufgaben an einem Tag erledigt.', saying: 'Fähnchen raus!' },
  { key: 'faul', piece: 'faultier', why: 'Einen ganzen Tag keine Aufgabe erledigt.', saying: 'Nichtstun will auch gekonnt sein.' },
  { key: 'frueh', piece: 'vogel', why: 'Eine Deadline früher als nötig erledigt.', saying: 'Der frühe Vogel darf sich jetzt zurücklehnen.' },
  { key: 'punkt', piece: 'wecker', why: 'Eine Deadline am letzten Tag erledigt.', saying: 'Punktlandung.' },
  { key: 'spaet', piece: 'schnecke', why: 'Eine Deadline zu spät erledigt – aber erledigt!', saying: 'Auch Schnecken kommen an.' },
  { key: 'vorbereitet', piece: 'gutgemacht', why: 'Alles vorbereitet für einen Termin.', saying: 'Jetzt kann er kommen.' },
  { key: 'projekt', piece: 'lorbeer', why: 'Ein Projekt abgeschlossen.', saying: 'Lorbeeren verdient.' },
  { key: 'schritt', piece: 'pflanze', why: 'Einen nächsten Schritt erledigt.', saying: 'Schritt für Schritt wächst etwas.' },
  { key: 'nacht', piece: 'mond', why: 'Nach zehn Uhr abends noch etwas erledigt.', saying: 'Jetzt aber ab ins Bett.' },
  { key: 'morgen', piece: 'kaffee', why: 'Vor sieben Uhr morgens schon etwas erledigt.', saying: 'Erst mal Kaffee.' },
  { key: 'weile', piece: 'zweig', why: 'Eine Aufgabe erledigt, die über einen Monat gewartet hat.', saying: 'Gut Ding will Weile haben.' },
  { key: 'haushalt', piece: 'seifenblasen', why: 'Alles geschafft, was der Haushalt sich für einen Tag vorgenommen hatte.', saying: 'Blitzblank.' },
  { key: 'haushaltwoche', piece: 'picobello', why: 'Eine ganze Woche lang jeden Tag den Haushalt geschafft.', saying: 'Da kann Besuch kommen.' },
  { key: 'liegengeblieben', piece: 'waescheleine', why: 'Etwas im Haushalt erledigt, das schon lange liegen geblieben war.', saying: 'Weg damit – und frische Luft.' },
  { key: 'training', piece: 'turnschuh', why: 'Das erste Training eingetragen.', saying: 'Der Anfang ist gemacht – und der ist das Schwerste.' },
  { key: 'staerker', piece: 'bizeps', why: 'Zum ersten Mal mehr geschafft als beim Mal davor.', saying: 'Stärker als letztes Mal.' },
  { key: 'rekord', piece: 'pokal', why: 'An einem Gerät so schwer wie noch nie.', saying: 'Neue Bestmarke!' },
  { key: 'aufstieg', piece: 'medaille', why: 'An einem Gerät Fortgeschrittene geworden.', saying: 'Aufgestiegen.' },
  { key: 'profi', piece: 'krone', why: 'An einem Gerät auf Profi-Niveau.', saying: 'Krönchen richten.' },
  { key: 'ohnehilfe', piece: 'feder', why: 'Zum ersten Mal ganz ohne Unterstützung.', saying: 'Leicht wie eine Feder – aus eigener Kraft.' },
  { key: 'trainingswoche', piece: 'hantelstempel', why: 'In einer Woche an drei Tagen trainiert.', saying: 'Dranbleiben zahlt sich aus.' },
  { key: 'zehntraining', piece: 'schweissband', why: 'An zehn Tagen trainiert.', saying: 'Zehnmal hingegangen. Das Hingehen ist die halbe Miete.' },
  { key: 'n50', piece: 'laeuft', why: '50 Aufgaben erledigt.', saying: 'Läuft bei dir.' },
  { key: 'n100', piece: 'farn', why: '100 Aufgaben erledigt.', saying: 'Es wächst und wächst.' },
  { key: 'n250', piece: 'washi-rosa', why: '250 Aufgaben erledigt.', saying: 'Ein Streifen Washi-Tape für dein Journal.' },
  { key: 'n500', piece: 'washi-salbei', why: '500 Aufgaben erledigt.', saying: 'Fünfhundert. Respekt.' },
  { key: 'n1000', piece: 'washi-senf', why: '1000 Aufgaben erledigt.', saying: 'Tausend Haken – ein ganzes Buch voll.' },
];

const BY_KEY = new Map(MILESTONES.map((m) => [m.key, m]));

export function milestone(key: string): Milestone | undefined {
  return BY_KEY.get(key);
}

/** A milestone reached, and the day it counts for. */
export interface Reached {
  key: string;
  day: DayKey;
}

const DAY_MS = 86400000;
/** At least this many boxes ticked in a day for "Tag geschafft". */
const FULL_DAY = 3;
const TOTALS: [number, string][] = [[50, 'n50'], [100, 'n100'], [250, 'n250'], [500, 'n500'], [1000, 'n1000']];

/**
 * What ticking this box reached. `s` already holds the task as done (on its
 * doneDay); `now` is the time it was ticked.
 */
export function reachedOnDone(s: Snapshot, task: Task, today: DayKey, now: number): Reached[] {
  const day = task.doneDay;
  if (!day || task.doneAt == null) return [];
  const out: string[] = [];
  const live = s.tasks.filter((t) => !t.deleted);

  const doneThatDay = live.filter((t) => t.doneDay === day).length;
  if (doneThatDay >= 5) out.push('fuenf');
  if (doneThatDay >= 10) out.push('zehn');

  // everything in the day done (a deadline pushed on to tomorrow does not count against it)
  const items = dayItems(s, day, today);
  const full = items.filter((i) => i.state === 'done').length >= FULL_DAY
    && items.every((i) => i.state === 'done' || i.state === 'doneBefore' || (i.kind === 'deadline' && i.task.deferredOn === day));
  if (full && items.some((i) => i.task.id === task.id)) {
    out.push('tag');
    if (weekdayIndex(day) === 4) out.push('freitag');
  }

  if (task.deadline) {
    const c = compareDays(day, task.deadline);
    out.push(c < 0 ? 'frueh' : c === 0 ? 'punkt' : 'spaet');
  }

  if (task.link && compareDays(day, task.link.day) <= 0) {
    const all = linkedTasks(s, task.link.key);
    if (all.length && all.every((t) => t.doneAt != null)) out.push('vorbereitet');
  }

  if (task.next && task.projectId) out.push('schritt');

  const hour = new Date(now).getHours();
  if (hour >= 22 || hour < 4) out.push('nacht');
  else if (hour < 7) out.push('morgen');

  if (now - task.createdAt >= 30 * DAY_MS) out.push('weile');

  const total = live.filter((t) => t.doneAt != null).length;
  for (const [n, key] of TOTALS) if (total >= n) out.push(key);

  return out.map((key) => ({ key, day }));
}

/** A project finished. */
export function reachedOnProject(today: DayKey): Reached[] {
  return [{ key: 'projekt', day: today }];
}

/**
 * Looking back when a new day has begun: yesterday nothing was done (only
 * for someone who already had tasks by then).
 */
export function reachedOnNewDay(s: Snapshot, today: DayKey, now: number): Reached[] {
  const yesterday = addDays(today, -1);
  const live = s.tasks.filter((t) => !t.deleted);
  const hadTasks = live.some((t) => t.createdAt < now - DAY_MS);
  // household work counts too: a day of only chores was no idle day
  const choresDone = s.choreTicks.some((t) => !t.deleted && t.done && t.day === yesterday);
  if (!hadTasks || choresDone || live.some((t) => t.doneDay === yesterday)) return [];
  return [{ key: 'faul', day: yesterday }];
}

/**
 * A chore ticked on a day: the household's plan of the day all done, a week
 * of such days, or a chore done that had waited long (twice its rhythm and more).
 */
export function reachedOnChore(s: Snapshot, day: DayKey, urgencyBefore: number): Reached[] {
  const out: string[] = [];
  const view = choreDayView(s, day);
  if (planDone(view) && view!.items.length > 0) {
    out.push('haushalt');
    if (Array.from({ length: 6 }, (_, i) => addDays(day, -1 - i)).every((d) => planDone(choreDayView(s, d)))) out.push('haushaltwoche');
  }
  if (urgencyBefore >= 2) out.push('liegengeblieben');
  return out.map((key) => ({ key, day }));
}

/**
 * A set written for a machine: the first training ever, the first time better than the
 * time before, the heaviest yet, a level reached, the first time without help, three days
 * of training in a week, ten days of training.
 */
export function reachedOnLift(s: Snapshot, lift: Lift, bodyWeight: number | null): Reached[] {
  const out: string[] = [];
  const day = lift.day;
  const all = liftsOf(s, lift.exerciseId);
  const before = all.filter((l) => l.id !== lift.id && (l.day < day || (l.day === day && l.createdAt < lift.createdAt)));
  const days = new Set(s.lifts.filter((l) => !l.deleted).map((l) => l.day));
  if (days.size === 1) out.push('training');
  const b = better(lift, before);
  if (b.any) out.push('staerker');
  if (b.best) out.push('rekord');
  const e = s.exercises.find((x) => x.id === lift.exerciseId);
  if (e) {
    const was = levelOf(e, before, bodyWeight)?.level ?? 0;
    const now = levelOf(e, [...before, lift], bodyWeight)?.level ?? 0;
    if (now >= 1 && was < 1) out.push('aufstieg');
    if (now >= 2 && was < 2) out.push('profi');
  }
  if (lift.weight >= 0 && before.some((l) => l.weight < 0)) out.push('ohnehilfe');
  const monday = addDays(day, -weekdayIndex(day));
  if ([...days].filter((d) => compareDays(d, monday) >= 0 && compareDays(d, addDays(monday, 6)) <= 0).length >= 3) out.push('trainingswoche');
  if (days.size >= 10) out.push('zehntraining');
  return out.map((key) => ({ key, day }));
}
