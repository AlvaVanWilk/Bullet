// Journals thrown together by dice, and what the rules of the web app make of
// them: the native apps (apple/BulletCore) have to come to the same, step by step.

import { addDays, isoWeek, mondayOf, shortWeekday, type DayKey } from '../../src/lib/dates';
import { readBang } from '../../src/lib/bang';
import { allClean, planDone } from '../../src/lib/chores';
import { stableId } from '../../src/lib/ids';
import {
  dayRows, entriesByTask, isOpenToday, isWaiting, masterEntries, openSubtasks, pendingNames, specialsOn, type DayRow,
} from '../../src/lib/logic';
import type { AnyRecord, Task } from '../../src/lib/model';
import { dayFinished, foldRushDone, rushDaysLeft, rushProjects, rushQueue } from '../../src/lib/rush';
import { exercisesOf, liftsOf, restOfExercise, stepOf, suggest } from '../../src/lib/training';
import { entryId, Store } from '../../src/store/store';

/** Dice that fall the same way every time (mulberry32). */
function dice(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  return { next, int, chance: (p: number) => next() < p, pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] };
}
type Dice = ReturnType<typeof dice>;

const WORDS = ['Zahnarzt', 'Bücher', 'Steuer', 'Fenster', 'Kuchen', 'Öl wechseln', 'Post', 'Garten „hinten“', 'Rad\tflicken', 'Übung 7', 'Mail an Jo 🙂', 'Regal\\Wand', 'Tee'];
const MUSCLES = ['beine', 'po', 'ruecken', 'brust', 'schultern', 'arme', 'bauch', 'ganz', 'ausdauer'];
const MACHINES = ['beinpresse', 'latzug', 'laufband', 'matte', 'kniebeuge', 'brustpresse', null];
const PEOPLE = ['Jo', 'Kim', 'Alex'];

export interface World {
  seed: number;
  today: DayKey;
  clock: number;
  records: AnyRecord[];
  steps: { at: number; op: string; args: unknown[]; changed: string[] }[];
  views: unknown;
}

const DAY = 86_400_000;

function records(d: Dice, today: DayKey, clock: number): AnyRecord[] {
  const at = () => clock - d.int(1, 40 * DAY);
  const day = (from: number, to: number) => addDays(today, d.int(from, to));
  let n = 0;
  const id = (p: string) => `${p}${String(++n).padStart(3, '0')}`;
  const base = (type: string, p: string) => ({ id: id(p), type, updatedAt: at() });
  const maybe = <T extends object>(p: number, make: () => T): T | object => (d.chance(p) ? make() : {});

  const cats = Array.from({ length: d.int(0, 3) }, () => ({ ...base('category', 'c'), name: d.pick(WORDS), color: d.pick(['blau', 'rosa', '#445566']), createdAt: at(), ...maybe(0.1, () => ({ deleted: true })) }));
  const cat = () => (cats.length && d.chance(0.5) ? d.pick(cats).id : null);
  const projects = Array.from({ length: d.int(0, 3) }, () => ({
    ...base('project', 'p'), name: d.pick(WORDS), icon: 'stern', color: '#883344', createdAt: at(),
    ...maybe(0.4, () => ({ categoryId: cat() })),
    ...maybe(0.5, () => ({ rush: { until: day(-2, 9), since: at() } })),
    // (at noon: the same day in every time zone the tests may run in)
    ...maybe(0.2, () => ({ doneAt: Date.parse(`${day(-3, 0)}T12:00:00Z`) })),
    ...maybe(0.1, () => ({ deleted: true })),
  }));
  const tasks: Record<string, unknown>[] = [];
  const count = d.int(3, 16);
  for (let i = 0; i < count; i++) {
    const doneAt = d.chance(0.3) ? at() : null;
    const project = projects.length && d.chance(0.45) ? d.pick(projects).id : undefined;
    const parent = tasks.length && d.chance(0.3) ? d.pick(tasks) : null;
    tasks.push({
      ...base('task', 't'), text: d.pick(WORDS), categoryId: cat(), important: d.chance(0.25),
      deadline: d.chance(0.35) ? day(-6, 6) : null, createdAt: d.chance(0.1) ? clock - 5 * DAY : at(),
      doneAt, doneDay: doneAt == null ? null : day(-6, 0),
      ...maybe(0.15, () => ({ note: d.pick(['', 'Zeile 1\nZeile 2']) })),
      ...(project ? { projectId: project } : d.chance(0.2) ? { projectId: null } : {}),
      ...(project && d.chance(0.35) ? { next: true } : {}),
      ...(parent ? { parentId: parent.id, ...(d.chance(0.8) ? { projectId: parent.projectId } : {}) } : {}),
      ...maybe(0.25, () => ({ after: Array.from({ length: d.int(1, 2) }, () => (tasks.length ? String(d.pick(tasks).id) : 'fort')) })),
      ...(doneAt == null && d.chance(0.15) ? { pending: { who: d.pick(PEOPLE), since: at(), ...maybe(0.3, () => ({ nudgedAt: at() })) } } : {}),
      ...maybe(0.12, () => ({ deferredOn: day(-1, 0) })),
      ...maybe(0.1, () => ({ parked: at() })),
      ...maybe(0.25, () => ({ rank: d.pick([1, 2, 2.5, 3, -1]) })),
      ...maybe(0.1, () => ({ photos: ['x'] })),
      ...maybe(0.15, () => ({ spaeter: { neu: [1, 2.50, 'ä', null, true, { a: {} }] } })),
      ...maybe(0.08, () => ({ deleted: true })),
    });
  }
  // parts done together with their task
  for (const t of tasks) {
    const p = tasks.find((x) => x.id === t.parentId);
    if (p?.doneAt != null && d.chance(0.5)) {
      const was = t.doneAt != null ? 'done' : 'pending';
      if (was === 'pending') t.pending = { who: 'Jo', since: p.doneAt };
      t.byParent = { at: p.doneAt, was };
    }
  }
  const chores = Array.from({ length: d.int(0, 7) }, () => {
    const min = d.pick([5, 10, 15, 20]);
    return {
      ...base('chore', 'h'), name: d.pick(WORDS), every: d.int(1, 3), unit: d.pick(['tage', 'wochen', 'monate']), min, max: min + d.pick([0, 5, 20]),
      createdAt: at(), ...maybe(0.7, () => ({ lastDone: day(-30, 0) })), ...maybe(0.3, () => ({ lastShare: d.pick([0.25, 1 / 3, 1]) })),
      ...maybe(0.25, () => ({ important: true })), ...maybe(0.08, () => ({ deleted: true })),
    };
  });
  if (chores.length) {
    tasks.push({
      id: 'haushalt', type: 'task', updatedAt: at(), text: 'Haushaltsaufgaben', categoryId: null, important: false,
      deadline: null, createdAt: at(), doneAt: null, doneDay: null, smart: 'haushalt',
    });
  }
  const entries = new Map<string, unknown>();
  for (let i = d.int(0, 14); i > 0; i--) {
    const t = d.pick(tasks);
    const on = d.chance(0.45) ? today : day(-6, 0);
    const old = d.chance(0.15);
    const e = {
      id: old ? id('e') : entryId(String(t.id), on), type: 'entry', updatedAt: at(), taskId: t.id, day: on, createdAt: at(),
      ...maybe(0.15, () => ({ retro: true })), ...maybe(0.1, () => ({ deleted: true })),
    };
    entries.set(e.id, e);
  }
  // some of a project ticked on one day, most of them in its final spurt
  if (projects.length && d.chance(0.6)) {
    const p = d.pick(projects).id;
    const on = d.chance(0.6) ? today : day(-3, 0);
    for (const t of tasks.filter((x) => !x.smart && d.chance(0.5)).slice(0, d.int(1, 5))) {
      Object.assign(t, { doneAt: at(), doneDay: on }, d.chance(0.8) ? { projectId: p } : {});
      const e = {
        id: entryId(String(t.id), on), type: 'entry', updatedAt: at(), taskId: t.id, day: on, createdAt: at(),
        ...maybe(0.8, () => ({ retro: true, ...maybe(0.7, () => ({ rush: d.chance(0.9) ? p : 'fort' })) })),
      };
      entries.set(e.id, e);
    }
  }
  const choreDays = [today, day(-3, -1)].filter(() => chores.length && d.chance(0.6)).map((on) => ({
    id: `choreday-${on}`, type: 'choreday', updatedAt: at(), day: on,
    items: chores.filter(() => d.chance(0.35)).map((c) => ({ choreId: c.id, minutes: c.min, done: d.chance(0.2) })),
    extra: [], skipped: chores.filter(() => d.chance(0.15)).map((c) => c.id), due: d.int(0, 3),
    ...maybe(0.3, () => ({ budget: d.pick([0, 15, 45]) })),
  }));
  const ticks = chores.filter(() => d.chance(0.3)).map((c) => {
    const on = d.chance(0.7) ? today : day(-3, 0);
    const done = d.chance(0.8);
    return {
      id: `choretick-${on}-${c.id}`, type: 'choretick', updatedAt: at(), day: on, choreId: c.id, done, minutes: c.min,
      before: done && d.chance(0.8) ? { lastDone: d.chance(0.8) ? day(-20, -4) : null, lastShare: 1 } : null,
    };
  });
  const exercises = Array.from({ length: d.int(0, 4) }, () => ({
    ...base('exercise', 'x'), name: d.pick(WORDS), icon: d.pick(MACHINES), createdAt: at(),
    ...maybe(0.7, () => ({ muscles: Array.from({ length: d.int(0, 2) }, () => d.pick(MUSCLES)) })), ...maybe(0.15, () => ({ unit: 'stufe' })),
    ...maybe(0.05, () => ({ deleted: true })),
  }));
  const lifts = exercises.length ? Array.from({ length: d.int(0, 8) }, () => {
    const rows = d.chance(0.8) ? Array.from({ length: d.int(1, 4) }, () => ({ w: d.pick([-20, -2.5, 0, 17.5, 40, 60]), r: d.int(5, 14) })) : undefined;
    const top = rows ? Math.max(...rows.map((r) => r.w)) : d.pick([-5, 22.5, 50]);
    return {
      ...base('lift', 'l'), exerciseId: d.pick(exercises).id, day: day(-9, 0), weight: top,
      reps: rows ? Math.max(...rows.filter((r) => r.w === top).map((r) => r.r)) : d.int(6, 12),
      sets: rows ? rows.length : d.pick([null, 3, 5]), createdAt: at(), ...(rows ? { rows } : {}),
    };
  }) : [];
  const specials = Array.from({ length: d.int(0, 2) }, () => ({
    ...base('special', 's'), text: d.pick(WORDS), date: d.pick([today, '2024-02-29', day(-3, 3)]), yearly: d.chance(0.6), createdAt: at(),
  }));
  const settings = d.chance(0.7) ? [{
    id: 'settings', type: 'settings', updatedAt: at(), font: 'kalam', dayFormat: d.pick(['zahl', 'tag']), hideDoneAfterDays: d.pick([1, 7]),
    choreMinutes: [20, 30, 45, 15, 60, 0, 30], ...maybe(0.3, () => ({ listClearedAt: at() })), ...maybe(0.5, () => ({ waitedOn: ['Lena', 'JO'] })),
  }] : [];
  return [...settings, ...cats, ...projects, ...tasks, ...entries.values(), ...specials, ...chores, ...choreDays, ...ticks, ...exercises, ...lifts] as AnyRecord[];
}

/** What stands in a day, as on the page: its rows, what is folded into one line per project, whether it is finished. */
function dayView(s: Store, day: DayKey, today: DayKey) {
  const snap = s.snapshot();
  const all = dayRows(snap, day, today);
  const { rows, groups } = foldRushDone(snap, day, all);
  const row = ({ item, parts }: DayRow) => ({
    id: item.task.id, kind: item.kind, state: item.state, subs: parts.map((p) => `${p.task.id} ${p.state}`),
  });
  return {
    rows: rows.map(row),
    folded: groups.map((g) => ({ id: g.project.id, count: g.count, rows: g.rows.map(row) })),
    finished: dayFinished(snap, all),
  };
}

function views(s: Store, today: DayKey, now: number) {
  const snap = s.snapshot();
  const index = entriesByTask(snap.entries);
  const byId = new Map(snap.tasks.map((t) => [t.id, t]));
  const ids = (list: Task[]) => list.map((t) => t.id);
  const open = masterEntries(snap, now, now + DAY).flatMap((e) => {
    if (e.kind === 'project') return e.project.doneAt == null && e.next ? [`${e.next.id} ${e.project.id}`] : [];
    return e.row.task.doneAt == null ? [e.row.task.id] : [];
  });
  return {
    days: Object.fromEntries([0, -1, -2, -3, -5].map((n) => {
      const day = addDays(today, n);
      const cd = s.choreDay(day);
      return [day, {
        ...dayView(s, day, today),
        specials: specialsOn(snap.specials, day).map((x) => x.id),
        chores: cd ? {
          items: cd.items.map((i) => `${i.choreId} ${i.minutes} ${i.done}`), extra: cd.extra.map((i) => `${i.choreId} ${i.minutes}`),
          done: planDone(cd), clean: allClean(cd),
        } : null,
      }];
    })),
    open,
    openToday: ids(snap.tasks.filter((t) => isOpenToday(t, today, index))).sort(),
    waiting: ids(snap.tasks.filter((t) => isWaiting(t, byId))).sort(),
    parts: Object.fromEntries(snap.tasks.map((t) => [t.id, ids(openSubtasks(snap, t.id))]).filter(([, l]) => l.length)),
    rush: rushProjects(snap).map((p) => {
      const q = rushQueue(snap, p.id);
      return { id: p.id, left: rushDaysLeft(p, today), queue: ids(q.queue), tops: ids(q.tops), waiting: ids(q.waiting) };
    }),
    training: exercisesOf(snap).map((e) => {
      const rest = (without?: string) => { const r = restOfExercise(snap, e, today, without); return [r.state, r.daysLeft, r.since]; };
      const aim = (before?: DayKey) => { const a = suggest(snap, e, before); return [a.weight, a.reps, a.sets]; };
      // while writing today's sets, today's own time does not count
      const now = liftsOf(snap, e.id).filter((l) => l.day === today).pop();
      return { id: e.id, rest: rest(), restBefore: rest(now?.id), aim: aim(), aimBefore: aim(today), step: [stepOf(e, 40), stepOf(e, 100)] };
    }),
    names: pendingNames(snap),
    deadlines: ids(snap.tasks.filter((t) => !t.deleted && t.doneAt == null && !!t.deadline && t.deadline >= today && !isWaiting(t, byId))
      .sort((a, b) => (a.deadline! < b.deadline! ? -1 : a.deadline! > b.deadline! ? 1 : a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)))),
  };
}

/** One journal, a few things done in it, and how it stands then. `ids` starts the ids of new records over. */
export function world(seed: number, ids: { n: number }): World {
  const d = dice(seed);
  ids.n = 0;
  const today = addDays('2026-01-01', d.int(0, 800));
  let clock = Date.parse(`${today}T12:00:00Z`) + d.int(0, 3_600_000);
  const started = clock;
  const given = records(d, today, clock);
  const s = new Store(() => clock);
  s.persist = false;
  // decoration is given by the page alone, and it alone remembers names (the settings are one
  // record: a watch that was away for a while must not set the rest of them back)
  Object.assign(s, { grant: () => {}, rememberWho: () => {} });
  s.applyRemote(structuredClone(given));

  const steps: World['steps'] = [];
  const live = (type: string) => [...s.records.values()].filter((r) => r.type === type && !r.deleted) as (AnyRecord & { id: string })[];
  const anyDay = () => (d.chance(0.7) ? today : addDays(today, -d.int(1, 5)));
  const anyText = () => d.pick(['Milch', 'Milch !', '! Brot', 'Ja!Nein', '  Eier  ', '!!!', 'a ! b', 'zwei  Räume', '']);
  for (let i = d.int(4, 9); i > 0; i--) {
    clock += d.pick([0, 0, 1, 40, 5000, 600_000]);
    const at = clock;
    const before = new Map([...s.records].map(([k, r]) => [k, r]));
    const task = () => (d.chance(0.1) && s.records.has('haushalt') ? 'haushalt' : live('task').length ? d.pick(live('task')).id : 'fort');
    const run = (op: string, args: unknown[], doIt: () => void) => {
      doIt();
      steps.push({ at, op, args, changed: [...s.records.values()].filter((r) => before.get(r.id) !== r).map((r) => JSON.stringify(r)) });
    };
    const roll = d.int(0, 15);
    if (roll <= 3) { const t = task(), on = anyDay(); run('toggle', [t, on], () => s.toggleDone(t, on)); }
    else if (roll === 4) { const t = task(), on = anyDay(); run('done', [t, on], () => s.doneOn(t, on)); }
    else if (roll === 5) { const t = task(), on = d.chance(0.5); run('setDone', [t, on, today], () => s.setDone(t, on, today)); }
    else if (roll === 6) { const x = anyText(); run('add', [x], () => { s.addTask(x); }); }
    else if (roll === 7) { const x = anyText(); run('addOn', [x, today], () => { s.addTaskOn(x, today); }); }
    else if (roll === 8) { const t = task(); run('write', [t, today], () => { s.addEntry(t, today); }); }
    else if (roll === 9) { const t = task(), on = d.chance(0.6); run('defer', [t, on, today], () => s.setDeferred(t, on, today)); }
    else if (roll === 10) { const t = task(), who = d.pick([null, ' Jo ', 'Kim', '']); run('pending', [t, who], () => s.setPending([t], who)); }
    else if (roll === 11) {
      // a task with open parts done, and what about each of them
      const parents = live('task').filter((t) => openSubtasks(s.snapshot(), t.id).length) as Task[];
      if (!parents.length) continue;
      const p = d.pick(parents);
      if (p.doneAt == null) run('toggle', [p.id, today], () => s.toggleDone(p.id, today));
      const choices = openSubtasks(s.snapshot(), p.id).map((t) => ({ id: t.id, choice: d.pick(['done', 'pending', 'open'] as const) }));
      const who = d.pick(['Alex', '']);
      before.clear();
      for (const [k, r] of s.records) before.set(k, r);
      run('settle', [p.id, choices, who], () => s.settleSubtasks(p.id, choices, who));
    } else if (roll === 12) {
      const ps = live('project');
      if (!ps.length) continue;
      const p = d.pick(ps).id, x = anyText();
      run('rush', [p, x], () => { s.addRushTask(p, x); });
    } else if (roll === 13) {
      const cs = live('chore');
      if (!cs.length) continue;
      const c = d.pick(cs).id, on = anyDay(), yes = d.chance(0.7);
      run('chore', [c, on, yes], () => s.tickChore(on, c, yes));
    } else if (roll === 14) {
      const xs = live('exercise');
      if (!xs.length) continue;
      const x = d.pick(xs).id;
      const ls = (live('lift') as { id: string; exerciseId?: string }[]).filter((l) => l.exerciseId === x);
      const l = ls.length && d.chance(0.6) ? d.pick(ls).id : null;
      if (l && d.chance(0.3)) { const n = d.int(0, 2); run('unset', [l, n], () => s.removeSet(l, n)); }
      else { const w = d.pick([22.504, -5, 0, 60]), r = d.pick([0, 8, 12]); run('set', [l, x, today, w, r], () => { s.addSet(l, x, today, w, r); }); }
    } else {
      // from another device: newer, older or just as old
      const all = [...s.records.values()];
      const r = structuredClone(d.pick(all)) as AnyRecord & { text?: string };
      r.updatedAt += d.pick([-5, 0, 0, 7, 100_000_000]);
      if ('text' in r) r.text = `${r.text}${d.pick(['', ' a', '…'])}`;
      run('remote', [r], () => s.applyRemote([structuredClone(r)]));
    }
  }
  return {
    seed, today, clock: started, records: given, steps,
    views: { dirty: [...s.dirty].sort(), at: clock, ...views(s, today, clock) },
  };
}

/** Days, words and ids: the small rules one by one. */
export function smallRules() {
  const d = dice(7);
  const days = Array.from({ length: 60 }, () => {
    const day = addDays('2024-01-01', d.int(0, 5000));
    const n = d.int(-400, 400);
    return { day, n, add: addDays(day, n), monday: mondayOf(day), week: isoWeek(day), wd: shortWeekday(day) };
  });
  const bangs = ['Milch', 'Milch!', '! Milch', 'Milch !!', '!!!', 'Ja!Nein', 'a ! b', 'a  b', 'a  b !', ' !a', 'a! b', '！ jetzt', '', 'eins !zwei', 'a\n! b', '! a ! b !']
    .map((written) => ({ written, ...readBang(written) }));
  const stable = ['', 'a', 'haushalt|2026-12-28', 'Grüße 🙂', 'ß'].map((text) => ({ text, id: stableId('e', text) }));
  return { days, bangs, stable };
}
