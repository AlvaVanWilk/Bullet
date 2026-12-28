// All records in memory, saved on the device (IndexedDB) and marked for the
// next sync whenever they change.

import { createStore, get, set } from 'idb-keyval';
import { compareDays, dayKey, type DayKey } from '../lib/dates';
import { newId, stableId } from '../lib/ids';
import { readBang } from '../lib/bang';
import { nextFreeColor, PROJECT_COLORS, projectInk } from '../lib/colors';
import { canBeSubtask, deadlineFor, isWaiting, movedOccurrence, specialLinkKey, wouldLoop, type Snapshot } from '../lib/logic';
import { milestone, reachedOnChore, reachedOnDone, reachedOnLift, reachedOnNewDay, reachedOnProject, type Reached } from '../lib/milestones';
import {
  DEFAULT_SETTINGS, SETTINGS_ID,
  type AnyRecord, type Area, type Award, type Category, type Chore, type ChoreDay, type ChoreItem, type ChoreTick, type Deco, type Thought, type Thread, type Review, type Gift, type Exercise, type Lift, type Entry, type Hide,
  type Project, type Settings, type Special, type Task, type TaskLink,
} from '../lib/model';
import { choreDayId, choreDayView, choreTickId, dayBudget, dueChores, planChores, shareOf, urgency } from '../lib/chores';
import { doneInTime, giftLocked, nextSpecial } from '../lib/gifts';
import { rankForNew, rushOfEntry, rushQueue } from '../lib/rush';
import { STORAGE_PREFIX } from '../stage';
import { isNewer } from './merge';

interface Saved {
  records: AnyRecord[];
  dirty: string[];
  lastSeq: number;
}

type Listener = () => void;
/** A task from elsewhere this new (by its clock) writes itself in when it arrives … */
const ARRIVING_MS = 15 * 60 * 1000;
/** … if no more than these arrive at once. */
const ARRIVING_MAX = 5;

/** What was done elsewhere longer ago than this is no news any more. */
const ELSEWHERE_MS = 2 * 24 * 60 * 60 * 1000;

/** Something done, ticked or trained that was not before. */
function isFeat(r: AnyRecord, was: AnyRecord | undefined): boolean {
  if (r.deleted) return false;
  if (r.type === 'task') return r.doneAt != null && !(was?.type === 'task' && was.doneAt != null);
  if (r.type === 'choretick') return r.done && !(was?.type === 'choretick' && was.done);
  return r.type === 'lift';
}

/** The one smart task of the household (the same id on every device). */
export const CHORE_TASK_ID = 'haushalt';

/**
 * One id per task and day: written into the same day on two devices at once,
 * it is the same entry, not two.
 */
export const entryId = (taskId: string, day: DayKey) => stableId('e', `${taskId}|${day}`);

type Effect = { kind: 'done'; taskId: string } | { kind: 'written'; id: string };

/** The sets of a time summed up: the heaviest weight, the most repetitions at it, how many. */
function summed(rows: NonNullable<Lift['rows']>): Pick<Lift, 'rows' | 'weight' | 'reps' | 'sets'> {
  const weight = Math.max(...rows.map((x) => x.w));
  return { weight, reps: Math.max(...rows.filter((x) => x.w === weight).map((x) => x.r)), sets: rows.length, rows };
}

let idb: ReturnType<typeof createStore> | null = null;
function db() {
  if (!idb) idb = createStore('bullet', 'state');
  return idb;
}

export class Store {
  records = new Map<string, AnyRecord>();
  dirty = new Set<string>();
  lastSeq = 0;
  /** done, ticked or trained on another device and not looked at yet (see lookElsewhere) */
  private elsewhere = new Set<string>();
  version = 0;
  /** Ids written just now, so the page can play the writing animation once. */
  fresh = new Map<string, number>();

  private listeners = new Set<Listener>();
  private effectListeners = new Set<(e: Effect) => void>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private snapshotCache: { version: number; snap: Snapshot } | null = null;
  onLocalChange: (() => void) | null = null;
  persist = true;

  private lastTick = 0;

  constructor(private clock: () => number = Date.now) {}

  /** The day it is now (the page may pretend another one, see ui/state). */
  today: () => DayKey = () => dayKey(new Date(this.clock()));

  /** The time, but never the same twice: keeps the order of quick changes. */
  private now(): number {
    this.lastTick = Math.max(this.clock(), this.lastTick + 1);
    return this.lastTick;
  }

  // --- reading ---------------------------------------------------------------

  snapshot(): Snapshot {
    if (this.snapshotCache?.version === this.version) return this.snapshotCache.snap;
    const snap: Snapshot = { tasks: [], categories: [], projects: [], areas: [], entries: [], specials: [], hides: [], decos: [], awards: [], chores: [], choreDays: [], choreTicks: [], thoughts: [], threads: [], reviews: [], exercises: [], lifts: [], gifts: [], settings: DEFAULT_SETTINGS };
    for (const r of this.records.values()) {
      switch (r.type) {
        case 'task': snap.tasks.push(r); break;
        case 'category': snap.categories.push(r); break;
        case 'project': snap.projects.push(r); break;
        case 'area': snap.areas.push(r); break;
        case 'entry': snap.entries.push(r); break;
        case 'special': snap.specials.push(r); break;
        case 'hide': snap.hides.push(r); break;
        case 'deco': snap.decos.push(r); break;
        case 'award': snap.awards.push(r); break;
        case 'chore': snap.chores.push(r); break;
        case 'choreday': snap.choreDays.push(r); break;
        case 'choretick': snap.choreTicks.push(r); break;
        case 'thought': snap.thoughts.push(r); break;
        case 'thread': snap.threads.push(r); break;
        case 'review': snap.reviews.push(r); break;
        case 'gift': snap.gifts.push(r); break;
        case 'exercise': snap.exercises.push(r); break;
        case 'lift': snap.lifts.push(r); break;
        case 'settings': {
          const calendars = r.calendars && !Array.isArray(r.calendars) ? r.calendars : {};
          snap.settings = { ...DEFAULT_SETTINGS, ...r, calendars };
          break;
        }
      }
    }
    this.snapshotCache = { version: this.version, snap };
    return snap;
  }

  get settings(): Settings {
    return this.snapshot().settings;
  }

  task(id: string): Task | undefined {
    const r = this.records.get(id);
    return r?.type === 'task' && !r.deleted ? r : undefined;
  }

  category(id: string | null | undefined): Category | undefined {
    if (!id) return undefined;
    const r = this.records.get(id);
    return r?.type === 'category' && !r.deleted ? r : undefined;
  }

  project(id: string | null | undefined): Project | undefined {
    if (!id) return undefined;
    const r = this.records.get(id);
    return r?.type === 'project' && !r.deleted ? r : undefined;
  }

  isEmpty(): boolean {
    return this.records.size === 0;
  }

  // --- subscribing -------------------------------------------------------------

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onEffect(fn: (e: Effect) => void): () => void {
    this.effectListeners.add(fn);
    return () => this.effectListeners.delete(fn);
  }

  private emit(e: Effect) {
    for (const fn of this.effectListeners) fn(e);
  }

  private changed(local: boolean) {
    this.version++;
    for (const fn of this.listeners) fn();
    this.scheduleSave();
    if (local) this.onLocalChange?.();
  }

  // --- writing -----------------------------------------------------------------

  private put(record: AnyRecord) {
    const stamp = Math.max(this.now(), (this.records.get(record.id)?.updatedAt ?? 0) + 1);
    const next = { ...record, updatedAt: stamp } as AnyRecord;
    this.records.set(next.id, next);
    this.dirty.add(next.id);
    this.snapshotCache = null;
  }

  private markFresh(id: string) {
    this.fresh.set(id, this.clock());
    this.emit({ kind: 'written', id });
  }

  isFresh(id: string, withinMs = 1500): boolean {
    const t = this.fresh.get(id);
    return t != null && this.clock() - t < withinMs;
  }

  addTask(text: string, categoryId: string | null = null, extra: Partial<Pick<Task, 'deadline' | 'link' | 'after' | 'projectId' | 'areaId' | 'parentId'>> = {}): Task | null {
    // an "!" written with it: important (and taken off the words)
    const { text: clean, important } = readBang(text);
    if (!clean) return null;
    // what it was to belong to may be gone by now (deleted while these words stood on its line)
    const live = (id: string | null | undefined) => {
      const r = id ? this.records.get(id) : undefined;
      return !!r && !r.deleted;
    };
    extra = { ...extra };
    if (extra.projectId && !live(extra.projectId)) Object.assign(extra, { projectId: null, areaId: null });
    if (extra.areaId && !live(extra.areaId)) extra.areaId = null;
    if (extra.parentId && !live(extra.parentId)) extra.parentId = null;
    // written into a project without a category of its own: it takes the project's
    const category = (live(categoryId) ? categoryId : null) ?? (extra.projectId ? this.project(extra.projectId)?.categoryId ?? null : null);
    const task: Task = {
      id: newId(), type: 'task', updatedAt: 0, text: clean, categoryId: category, important,
      deadline: null, createdAt: this.now(), doneAt: null, doneDay: null, ...extra,
    };
    this.put(task);
    this.markFresh(task.id);
    this.changed(true);
    return this.task(task.id)!;
  }

  updateTask(id: string, patch: Partial<Omit<Task, 'id' | 'type'>>) {
    const task = this.task(id);
    if (!task) return;
    // renamed with an "!": important now (an "!" taken away does not make it unimportant)
    if (patch.text !== undefined) {
      const read = readBang(patch.text);
      patch = { ...patch, text: read.text, ...(read.important ? { important: true } : {}) };
    }
    // in another project (or none) it is no next step any more, and in an area or under a task only if said so
    const moved = patch.projectId !== undefined && (patch.projectId ?? null) !== (task.projectId ?? null);
    // into a project without a category of its own, it takes the project's
    const takes = moved && patch.categoryId === undefined && !task.categoryId && patch.projectId
      ? { categoryId: this.project(patch.projectId)?.categoryId ?? null } : {};
    const next: Task = {
      ...task, ...patch, ...takes, ...(moved ? { next: false, areaId: patch.areaId ?? null, parentId: patch.parentId ?? null } : {}),
    };
    this.put(next);
    // its subtasks go along, into the other project, area or category
    if ((next.projectId ?? null) !== (task.projectId ?? null) || (next.areaId ?? null) !== (task.areaId ?? null)
      || (next.categoryId ?? null) !== (task.categoryId ?? null)) {
      for (const r of this.records.values()) {
        if (r.type === 'task' && !r.deleted && r.parentId === id) {
          this.put({
            ...r, projectId: next.projectId ?? null, areaId: next.areaId ?? null, categoryId: next.categoryId ?? null,
            ...(moved ? { next: false } : {}),
          });
        }
      }
    }
    this.changed(true);
  }

  /**
   * A subtask of another task: of the same project, or (outside projects) of
   * any other; one level only (a task with subtasks of its own stays on top).
   * It takes on the area and category of its task. Null: none any more.
   * False if not possible.
   */
  setParent(taskId: string, parentId: string | null): boolean {
    const task = this.task(taskId);
    if (!task) return false;
    if (parentId == null) {
      if (task.parentId) this.updateTask(taskId, { parentId: null });
      return true;
    }
    const parent = this.task(parentId);
    if (!parent || !canBeSubtask(task, parent, this.snapshot().tasks)) return false;
    this.updateTask(taskId, { parentId, areaId: parent.areaId ?? null, categoryId: parent.categoryId ?? null });
    return true;
  }

  /** Into the beach chair (a break, off the lists) or back out of it. */
  park(ids: string[], on: boolean) {
    for (const id of ids) {
      const t = this.task(id);
      if (!t || t.smart || t.doneAt != null || (on && this.giftLocked(id))) continue;
      // having a break, it is not the next step of its project any more
      this.put({ ...t, parked: on ? this.now() : null, parkSeen: null, ...(on && t.next ? { next: false } : {}) });
    }
    this.changed(true);
  }

  /** Asked about in the beach chair and left there: asked again a while later. */
  parkStays(id: string) {
    const t = this.task(id);
    if (!t?.parked) return;
    this.put({ ...t, parkSeen: this.now() });
    this.changed(true);
  }

  /** Asked about a task that waits long (chased, or let wait on): asked again a week later. */
  nudgeWaiting(id: string) {
    const t = this.task(id);
    if (!t?.pending) return;
    this.put({ ...t, pending: { ...t.pending, nudgedAt: this.now() } });
    this.changed(true);
  }

  /** Lies with someone else for now ("wartet auf …"), or not any more (who: null). */
  setPending(ids: string[], who: string | null) {
    const clean = who?.trim() ?? '';
    for (const id of ids) {
      const t = this.task(id);
      if (!t || t.doneAt != null) continue;
      this.put({
        ...t,
        pending: clean ? (t.pending?.who === clean ? { ...t.pending } : { who: clean, since: this.now() }) : null,
        byParent: null,
        ...(clean ? { waitedOn: { who: clean, at: this.now() } } : {}),
      });
    }
    this.changed(true);
  }

  /**
   * A task was done while some of its subtasks were open: each is done too
   * (on the same day, without writing it into the day), waits on someone, or
   * stays open. Opened again, the task takes back what happened here.
   */
  settleSubtasks(parentId: string, choices: { id: string; choice: 'done' | 'pending' | 'open' }[], who: string) {
    const parent = this.task(parentId);
    if (!parent?.doneAt) return;
    const at = parent.doneAt;
    for (const { id, choice } of choices) {
      if (choice === 'done') {
        this.toggleDone(id, parent.doneDay ?? this.today());
        const t = this.task(id);
        if (t) this.put({ ...t, byParent: { at, was: 'done' } });
      } else if (choice === 'pending' && who.trim()) {
        // one waiting already keeps whom it waits on
        if (this.task(id)?.pending) continue;
        this.setPending([id], who);
        const t = this.task(id);
        if (t) this.put({ ...t, byParent: { at, was: 'pending' } });
      } else if (choice === 'open') {
        const t = this.task(id);
        if (t?.pending) this.put({ ...t, pending: null, byParent: null });
      }
    }
    this.changed(true);
  }

  /** The next step of its project (the one open before loses the mark), or not any more. */
  setNextStep(taskId: string, on = true) {
    const task = this.task(taskId);
    if (!task?.projectId) return;
    if (on) this.unmarkOtherSteps(task);
    this.put({ ...task, next: on });
    this.changed(true);
  }

  private unmarkOtherSteps(task: Task) {
    for (const r of this.records.values()) {
      if (r.type === 'task' && !r.deleted && r.id !== task.id && r.projectId === task.projectId && r.next && r.doneAt == null) {
        this.put({ ...r, next: false });
      }
    }
  }

  /**
   * A task done frees what came after it. One that came after a next step of
   * its project (this one, or one done earlier while it still waited for this)
   * becomes the next step, if the project has none open; the oldest of them.
   */
  private passOnStep(task: Task) {
    const live = [...this.records.values()].filter((r): r is Task => r.type === 'task' && !r.deleted);
    const byId = new Map(live.map((t) => [t.id, t]));
    const afterStep = (t: Task) => (t.after ?? []).some((id) => {
      const mother = byId.get(id);
      return !!mother && mother.next === true && mother.doneAt != null && mother.projectId === t.projectId;
    });
    const freed = live
      .filter((t) => t.projectId && t.doneAt == null && t.after?.includes(task.id) && !isWaiting(t, byId) && afterStep(t))
      .sort((a, b) => a.createdAt - b.createdAt);
    const given = new Set<string>();
    for (const t of freed) {
      if (given.has(t.projectId!) || live.some((x) => x.projectId === t.projectId && x.next && x.doneAt == null)) continue;
      given.add(t.projectId!);
      this.put({ ...t, next: true });
    }
  }

  /**
   * An existing task now prepares this appointment (see deadlineFor), and so
   * does what comes after it, as far as it is open and prepares nothing else.
   */
  linkTask(id: string, link: TaskLink) {
    const seen = new Set<string>();
    const visit = (taskId: string, first: boolean) => {
      const task = this.task(taskId);
      if (!task || seen.has(taskId)) return;
      seen.add(taskId);
      if (!first && (task.doneAt != null || (task.link && task.link.key !== link.key))) return;
      if (task.link?.key !== link.key) this.updateTask(taskId, { link, deadline: deadlineFor(task, link) });
      for (const next of this.records.values()) {
        if (next.type === 'task' && !next.deleted && next.after?.includes(taskId)) visit(next.id, false);
      }
    };
    visit(id, true);
  }

  /** A deadline of today pushed on to tomorrow (">" in today's box), or back; the deadline itself stays. */
  setDeferred(id: string, on: boolean, today: DayKey = dayKey(new Date(this.now()))) {
    this.updateTask(id, { deferredOn: on ? today : null });
  }

  /** The task no longer prepares its appointment; the deadline it got from there goes too. */
  unlinkTask(id: string) {
    const task = this.task(id);
    if (!task?.link) return;
    this.updateTask(id, { link: undefined, deadline: task.deadline === task.link.day ? null : task.deadline });
  }

  /** An appointment still to come (what follows a past one is not its preparation). */
  private ahead(link: TaskLink | undefined): link is TaskLink {
    return !!link && compareDays(link.day, dayKey(new Date(this.now()))) >= 0;
  }

  /**
   * A new task that comes after another (in its category); it waits until that
   * one is done. If that one prepares an appointment, this one does, too.
   */
  addFollowUp(motherId: string, text: string): Task | null {
    const mother = this.task(motherId);
    const link = this.ahead(mother?.link) ? { link: mother!.link, deadline: mother!.link!.day } : {};
    const project = mother?.projectId ? { projectId: mother.projectId, areaId: mother.areaId ?? null } : {};
    return this.addTask(text, mother?.categoryId ?? null, { after: [motherId], ...link, ...project });
  }

  /** An existing task now (also) comes after another; false if that would close a loop. */
  linkFollowUp(motherId: string, taskId: string): boolean {
    const task = this.task(taskId);
    const mother = this.task(motherId);
    if (!task || !mother || wouldLoop(this.snapshot(), motherId, taskId)) return false;
    if (!task.after?.includes(motherId)) this.updateTask(taskId, { after: [...(task.after ?? []), motherId] });
    if (this.ahead(mother.link) && !task.link && task.doneAt == null) this.linkTask(taskId, mother.link);
    return true;
  }

  /**
   * Once per person, for what was written before follow-ups belonged to the
   * appointment of their mother: open follow-ups of tasks preparing an
   * appointment still to come now prepare it, too. Remembered in the settings,
   * so a new device does not hang a task back on that was taken off.
   */
  adoptFollowUps() {
    if (this.settings.followUpsAdopted) return;
    for (const t of this.snapshot().tasks) {
      if (!t.deleted && this.ahead(t.link)) this.linkTask(t.id, t.link);
    }
    this.updateSettings({ followUpsAdopted: true });
  }

  unlinkFollowUp(motherId: string, taskId: string) {
    const task = this.task(taskId);
    if (!task?.after?.includes(motherId)) return;
    const after = task.after.filter((id) => id !== motherId);
    this.updateTask(taskId, { after: after.length ? after : undefined });
  }

  /** Tick or untick a task on a given day. Ticking the box of the day it is done on undoes it. */
  toggleDone(taskId: string, day: DayKey) {
    const task = this.task(taskId);
    if (!task) return;
    // the smart task of the household is never done itself: its box ticks its chores of the day
    if (task.smart === 'haushalt') {
      const cd = this.choreDay(day);
      this.tickAllChores(day, !(cd && cd.items.length > 0 && cd.items.every((i) => i.done)));
      return;
    }
    if (task.doneDay === day) {
      this.reopen(task);
      return;
    }
    const wasDone = task.doneAt != null;
    // done: it lies with nobody any more
    const done = { ...task, doneDay: day, doneAt: wasDone ? task.doneAt : this.now(), pending: null, byParent: null };
    this.put(done);
    if (!wasDone) {
      this.passOnStep(done);
      this.grant(reachedOnDone(this.snapshot(), done, this.today(), done.doneAt!));
    }
    this.changed(true);
    if (!wasDone) this.emit({ kind: 'done', taskId });
  }

  setDone(taskId: string, done: boolean, today: DayKey = dayKey(new Date(this.now()))) {
    const task = this.task(taskId);
    if (!task || (task.doneAt != null) === done) return;
    if (done) this.toggleDone(taskId, today);
    else this.reopen(task);
  }

  /** Open again; a next step open again is the next step again. */
  private reopen(task: Task) {
    // what was done or given away together with it is taken back
    if (task.doneAt != null) {
      for (const r of [...this.records.values()]) {
        if (r.type !== 'task' || r.deleted || r.parentId !== task.id || r.byParent?.at !== task.doneAt) continue;
        this.put(r.byParent.was === 'done'
          ? { ...r, doneAt: null, doneDay: null, byParent: null }
          : { ...r, pending: null, byParent: null });
      }
    }
    // written in afterwards only as done: it leaves that day again
    for (const r of this.records.values()) {
      if (r.type === 'entry' && !r.deleted && r.retro && r.taskId === task.id && r.day === task.doneDay) this.put({ ...r, deleted: true });
    }
    if (task.next) this.unmarkOtherSteps(task);
    this.put({ ...task, doneAt: null, doneDay: null });
    this.changed(true);
  }

  deleteTask(id: string) {
    const task = this.task(id);
    if (!task || this.giftLocked(id)) return;
    this.put({ ...task, deleted: true });
    for (const r of [...this.records.values()]) {
      if (r.type === 'entry' && r.taskId === id && !r.deleted) this.put({ ...r, deleted: true });
      // its parts stand on their own again (and may have parts themselves)
      if (r.type === 'task' && r.parentId === id && !r.deleted) this.put({ ...r, parentId: null, byParent: null });
    }
    this.changed(true);
  }

  /** Write a task into a day. Returns null if it is already there. */
  addEntry(taskId: string, day: DayKey): Entry | null {
    const task = this.task(taskId);
    if (!task) return null;
    // written into the day it was pushed away from: it is open there again
    if (task.deferredOn === day) this.updateTask(taskId, { deferredOn: null });
    for (const r of this.records.values()) {
      if (r.type === 'entry' && !r.deleted && r.taskId === taskId && r.day === day) return null;
    }
    const entry: Entry = { id: entryId(taskId, day), type: 'entry', updatedAt: 0, taskId, day, createdAt: this.now() };
    this.put(entry);
    this.markFresh(entry.id);
    // the smart task of the household plans its chores for the day it is written into
    if (task.smart === 'haushalt') this.planChoreDay(day);
    this.changed(true);
    return entry;
  }

  /**
   * Done on a day (the post-it's "erledigt"): written into that day if it is
   * not there yet, and ticked. Unticked there, it leaves the day again.
   */
  doneOn(taskId: string, day: DayKey) {
    const task = this.task(taskId);
    if (!task || task.doneAt != null) return;
    const there = [...this.records.values()].some((r) => r.type === 'entry' && !r.deleted && r.taskId === taskId && r.day === day);
    if (!there) {
      const entry: Entry = { id: entryId(taskId, day), type: 'entry', updatedAt: 0, taskId, day, createdAt: this.now(), retro: true };
      const project = this.project(task.projectId);
      if (project?.rush) entry.rush = project.id;
      this.put(entry);
      this.markFresh(entry.id);
    }
    this.toggleDone(taskId, day);
  }

  /**
   * Done, but on another day than it says: it stands ticked in that day instead. The day it
   * was written into by hand keeps it (the original always stays), one written in only as
   * done lets go of it. When it was ticked (`doneAt`) stays, so the lists do not change.
   */
  changeDoneDay(taskId: string, day: DayKey) {
    const task = this.task(taskId);
    const from = task?.doneDay;
    if (!task || task.doneAt == null || !from || from === day || compareDays(day, this.today()) > 0) return;
    const entries = [...this.records.values()].filter((r): r is Entry => r.type === 'entry' && !r.deleted);
    const inDay = (id: string, d: DayKey) => entries.find((e) => e.taskId === id && e.day === d);
    const old = inDay(taskId, from);
    const rush = old ? rushOfEntry(old, task) : null;
    const writeIn = (id: string, d: DayKey, spurt: string | null) => {
      if (inDay(id, d)) return;
      const entry: Entry = { id: entryId(id, d), type: 'entry', updatedAt: 0, taskId: id, day: d, createdAt: this.now(), retro: true };
      if (spurt) entry.rush = spurt;
      this.put(entry);
    };
    for (const t of [...this.records.values()]) {
      if (t.type !== 'task' || t.deleted || t.parentId !== taskId || t.doneDay !== from) continue;
      // done together with it: goes along; ticked by itself there: stays seen in that day
      if (t.byParent?.was === 'done' && t.byParent.at === task.doneAt) this.put({ ...t, doneDay: day });
      else if (old?.retro) writeIn(t.id, from, rush);
    }
    if (old?.retro) this.put({ ...old, deleted: true });
    writeIn(taskId, day, rush);
    this.put({ ...task, doneDay: day });
    this.changed(true);
  }

  /** A task written straight into a day: it is a new task of the master list, standing in that day. */
  addTaskOn(text: string, day: DayKey): Task | null {
    const task = this.addTask(text);
    if (task) this.addEntry(task.id, day);
    return task;
  }

  /** Remember what the Google calendar now holds for a task, also for deleted ones. */
  markCalendarSynced(taskId: string, sig: string | null) {
    const r = this.records.get(taskId);
    if (r?.type !== 'task' || (r.gcalSig ?? null) === sig) return;
    this.put({ ...r, gcalSig: sig });
    this.changed(true);
  }

  /** After the calendar "Bullet" was made anew, every deadline has to be written again. */
  forgetCalendarSync() {
    let any = false;
    for (const r of this.records.values()) {
      if (r.type === 'task' && r.gcalSig) {
        this.put({ ...r, gcalSig: null });
        any = true;
      }
    }
    if (any) this.changed(true);
  }

  removeEntry(id: string) {
    const r = this.records.get(id);
    if (r?.type !== 'entry' || r.deleted) return;
    // every entry of that task in that day (from before entries had one id per task and day)
    for (const e of [...this.records.values()]) {
      if (e.type === 'entry' && !e.deleted && e.taskId === r.taskId && e.day === r.day) this.put({ ...e, deleted: true });
    }
    this.changed(true);
  }

  addCategory(name: string): Category | null {
    const clean = name.trim();
    if (!clean) return null;
    const used = this.snapshot().categories.filter((c) => !c.deleted).map((c) => c.color);
    const cat: Category = {
      id: newId(), type: 'category', updatedAt: 0, name: clean, color: nextFreeColor(used), createdAt: this.now(),
    };
    this.put(cat);
    this.markFresh(cat.id);
    this.changed(true);
    return cat;
  }

  updateCategory(id: string, patch: Partial<Pick<Category, 'name' | 'color' | 'icon'>>) {
    const cat = this.category(id);
    if (!cat) return;
    this.put({ ...cat, ...patch });
    this.changed(true);
  }

  deleteCategory(id: string) {
    const cat = this.category(id);
    if (!cat) return;
    this.put({ ...cat, deleted: true });
    for (const r of this.records.values()) {
      if ((r.type === 'task' || r.type === 'project') && r.categoryId === id && !r.deleted) this.put({ ...r, categoryId: null });
    }
    this.changed(true);
  }

  /** A new project, in a colour not taken yet by another one (and in a category, if given). */
  addProject(name: string, categoryId: string | null = null): Project | null {
    const clean = name.trim();
    if (!clean) return null;
    const used = this.snapshot().projects.filter((p) => !p.deleted).map((p) => projectInk(p.color));
    const color = (PROJECT_COLORS.find((c) => !used.includes(c.ink)) ?? PROJECT_COLORS[0]).ink;
    const project: Project = {
      id: newId(), type: 'project', updatedAt: 0, name: clean, icon: 'stern', color, createdAt: this.now(),
      ...(categoryId ? { categoryId } : {}),
    };
    this.put(project);
    this.markFresh(project.id);
    this.changed(true);
    return project;
  }

  updateProject(id: string, patch: Partial<Pick<Project, 'name' | 'icon' | 'color' | 'note' | 'drawing' | 'categoryId'>>) {
    const project = this.project(id);
    if (!project) return;
    this.put({ ...project, ...patch });
    // into another category: its tasks that were in the old one (or in none) go along
    if (patch.categoryId !== undefined && (patch.categoryId ?? null) !== (project.categoryId ?? null)) {
      for (const r of this.records.values()) {
        if (r.type !== 'task' || r.deleted || r.projectId !== id) continue;
        if (!r.categoryId || r.categoryId === project.categoryId) this.put({ ...r, categoryId: patch.categoryId ?? null });
      }
    }
    this.changed(true);
  }

  /** Finished (struck through in the master list like a done task), or open again. */
  finishProject(id: string, done: boolean) {
    const project = this.project(id);
    if (!project) return;
    this.put({ ...project, doneAt: done ? this.now() : null });
    if (done) this.grant(reachedOnProject(this.today()));
    this.changed(true);
  }

  /** A final spurt till a day (none: over). The order of its tasks is kept for a next one. */
  setRush(id: string, until: DayKey | null) {
    const project = this.project(id);
    if (!project) return;
    const rush = until ? { until, since: project.rush?.since ?? this.now() } : null;
    this.put({ ...project, rush });
    this.changed(true);
  }

  /** New places in the queue of a spurt. */
  rankTasks(ranks: { id: string; rank: number }[]) {
    for (const { id, rank } of ranks) {
      const task = this.task(id);
      if (task && task.rank !== rank) this.put({ ...task, rank });
    }
    if (ranks.length) this.changed(true);
  }

  /** A task written into a spurt: at the end of its queue, with "!" at the front. */
  addRushTask(projectId: string, text: string): Task | null {
    const task = this.addTask(text, null, { projectId });
    if (!task) return null;
    const { tops } = rushQueue(this.snapshot(), projectId);
    const rank = rankForNew(tops.filter((t) => t.id !== task.id), task.important);
    if (rank != null) this.updateTask(task.id, { rank });
    return this.task(task.id) ?? null;
  }

  // --- the household ---------------------------------------------------------------------

  chore(id: string | null | undefined): Chore | undefined {
    const r = id ? this.records.get(id) : undefined;
    return r?.type === 'chore' && !r.deleted ? r : undefined;
  }

  /** A day of the household as it is seen: its plan, what of it is ticked, what was done besides. */
  choreDay(day: DayKey): ChoreDay | undefined {
    return choreDayView(this.snapshot(), day);
  }

  /** The plan of a day as it is stored (the ticks are apart). */
  private choreDayRecord(day: DayKey): ChoreDay | undefined {
    const r = this.records.get(choreDayId(day));
    return r?.type === 'choreday' && !r.deleted ? r : undefined;
  }

  /** A new chore (weekly, 15 minutes, until said otherwise); the smart task comes with the first. */
  addChore(name: string): Chore | null {
    const clean = name.trim();
    if (!clean) return null;
    const chore: Chore = { id: newId(), type: 'chore', updatedAt: 0, name: clean, every: 1, unit: 'wochen', min: 15, max: 15, createdAt: this.now() };
    this.put(chore);
    this.ensureChoreTask();
    this.markFresh(chore.id);
    this.changed(true);
    return chore;
  }

  updateChore(id: string, patch: Partial<Pick<Chore, 'name' | 'every' | 'unit' | 'min' | 'max' | 'lastDone' | 'important'>>) {
    const c = this.chore(id);
    if (!c) return;
    const next = { ...c, ...patch };
    next.min = Math.max(5, Math.min(60, Math.round(next.min)));
    next.max = Math.max(next.min, Math.min(60, Math.round(next.max)));
    next.every = Math.max(1, Math.round(next.every));
    this.put(next);
    this.changed(true);
  }

  /** When it was last done, said afterwards (null: never); done today, it is ticked today. */
  setChoreLastDone(id: string, day: DayKey | null) {
    const c = this.chore(id);
    if (!c) return;
    const today = this.today();
    if (day === today) {
      this.tickChore(day, id, true);
      return;
    }
    // ticked today after all not: today's tick goes (it would keep the box filled)
    const tick = this.records.get(choreTickId(today, id));
    if (tick?.type === 'choretick' && !tick.deleted && tick.done) this.put({ ...tick, done: false, before: null });
    this.put({ ...c, lastDone: day, lastShare: 1 });
    this.changed(true);
  }

  deleteChore(id: string) {
    const c = this.chore(id);
    if (!c) return;
    this.put({ ...c, deleted: true });
    this.changed(true);
  }

  /** The task "Haushaltsaufgaben" in the master list: one, the same on every device. */
  private ensureChoreTask() {
    if (this.records.has(CHORE_TASK_ID)) return;
    const task: Task = {
      id: CHORE_TASK_ID, type: 'task', updatedAt: 0, text: 'Haushaltsaufgaben', categoryId: null, important: false,
      deadline: null, createdAt: this.now(), doneAt: null, doneDay: null, smart: 'haushalt',
    };
    this.put(task);
  }

  private emptyChoreDay(day: DayKey): ChoreDay {
    return { id: choreDayId(day), type: 'choreday', updatedAt: 0, day, items: [], extra: [], skipped: [] };
  }

  /** The plan stored back: only what is planned and for how long (whether done is in the ticks). */
  private putPlan(cd: ChoreDay, items: ChoreItem[], patch: Partial<ChoreDay> = {}) {
    const { planned: _view, ...stored } = cd;
    const skipped = new Set(patch.skipped ?? cd.skipped ?? []);
    const due = dueChores(this.snapshot().chores, cd.day).filter((c) => !skipped.has(c.id)).length;
    this.put({ ...stored, ...patch, due, items: items.map((i) => ({ choreId: i.choreId, minutes: i.minutes, done: false })), extra: [] });
  }

  /**
   * Plans the chores of a day anew: what is done stays, the rest is chosen
   * again (most due first, as fits the time of the day).
   */
  planChoreDay(day: DayKey, patch: Partial<ChoreDay> = {}) {
    const view = this.choreDay(day);
    const cd = { ...(this.choreDayRecord(day) ?? this.emptyChoreDay(day)), ...patch };
    const snap = this.snapshot();
    const keep = (view?.items ?? []).filter((i) => i.done);
    const besides = (view?.extra ?? []).map((i) => i.choreId);
    const items = planChores(snap.chores, day, dayBudget(snap.settings, day, cd), keep, [...(cd.skipped ?? []), ...besides]);
    this.putPlan(cd, items, patch);
  }

  /** The time for the household on this day alone (null: as on its weekday); planned anew. */
  setChoreBudget(day: DayKey, minutes: number | null) {
    this.planChoreDay(day, { budget: minutes == null ? null : Math.max(0, Math.min(240, Math.round(minutes))) });
    this.changed(true);
  }

  /** The minutes of the household on each weekday. */
  setChoreMinutes(weekday: number, minutes: number) {
    const all = [...(this.settings.choreMinutes ?? DEFAULT_SETTINGS.choreMinutes)];
    all[weekday] = Math.max(0, Math.min(240, Math.round(minutes)));
    this.updateSettings({ choreMinutes: all });
  }

  /** Taken out of the day's plan (what is done stays); swapped, another that is due takes its place. */
  private leaveOut(day: DayKey, choreId: string, replan: boolean) {
    const cd = this.choreDayRecord(day);
    const view = this.choreDay(day);
    if (!cd || !view) return;
    const skipped = [...(cd.skipped ?? []), choreId];
    if (replan) this.planChoreDay(day, { skipped });
    else this.putPlan(cd, view.items.filter((i) => i.choreId !== choreId || i.done), { skipped });
    this.changed(true);
  }

  /** Swapped out this day: another one that is due takes its place. */
  swapChore(day: DayKey, choreId: string) {
    this.leaveOut(day, choreId, true);
  }

  /** Taken out this day, and nothing in its place. */
  dropChore(day: DayKey, choreId: string) {
    this.leaveOut(day, choreId, false);
  }

  /** A chore ticked (or unticked) on a day: in its plan, or done besides. Each tick is a record of its own. */
  tickChore(day: DayKey, choreId: string, done: boolean) {
    const view = this.choreDay(day);
    const item = view?.items.find((i) => i.choreId === choreId) ?? view?.extra.find((i) => i.choreId === choreId);
    const chore = this.chore(choreId);
    if (!chore) return;
    const id = choreTickId(day, choreId);
    if (done) {
      if (item?.done) return;
      const minutes = item?.minutes ?? Math.max(chore.min, chore.max);
      const before = { lastDone: chore.lastDone ?? null, lastShare: chore.lastShare ?? 1 };
      const tick: ChoreTick = { id, type: 'choretick', updatedAt: 0, day, choreId, done: true, minutes, before };
      this.put(tick);
      // a day before the one it was last done on does not set it back
      const waited = chore.lastDone && chore.lastDone < day ? urgency(chore, day) : 0;
      if (!chore.lastDone || chore.lastDone <= day) this.put({ ...chore, lastDone: day, lastShare: shareOf(chore, minutes) });
      this.grant(reachedOnChore(this.snapshot(), day, waited));
    } else {
      if (!item?.done) return;
      if (item.before && chore.lastDone === day) this.put({ ...chore, lastDone: item.before.lastDone, lastShare: item.before.lastShare });
      const tick: ChoreTick = { id, type: 'choretick', updatedAt: 0, day, choreId, done: false, minutes: item.minutes, before: null };
      this.put(tick);
    }
    this.changed(true);
  }

  /** All chores of the day's plan ticked (or unticked). */
  tickAllChores(day: DayKey, done: boolean) {
    for (const i of this.choreDay(day)?.items ?? []) if (i.done !== done) this.tickChore(day, i.choreId, done);
  }

  /**
   * A chore done besides counted into the day's plan after all: it takes its
   * time there, and the rest is planned anew.
   */
  countChoreIn(day: DayKey, choreId: string) {
    const view = this.choreDay(day);
    const item = view?.extra.find((i) => i.choreId === choreId);
    if (!view || !item) return;
    const cd = this.choreDayRecord(day) ?? this.emptyChoreDay(day);
    this.putPlan(cd, [item, ...view.items.filter((i) => i.choreId !== choreId)]);
    this.planChoreDay(day);
    this.changed(true);
  }

  // --- areas of a project ---------------------------------------------------------------

  /** A new area: its box comes last. */
  addArea(projectId: string, name: string): Area | null {
    const clean = name.trim();
    if (!clean || !this.project(projectId)) return null;
    const last = Math.max(-1, ...this.areasOf(projectId).map((a) => a.order));
    const area: Area = { id: newId(), type: 'area', updatedAt: 0, projectId, name: clean, order: last + 1, createdAt: this.now() };
    this.put(area);
    this.markFresh(area.id);
    this.changed(true);
    return area;
  }

  renameArea(id: string, name: string) {
    const r = this.records.get(id);
    const clean = name.trim();
    if (r?.type !== 'area' || r.deleted || !clean || clean === r.name) return;
    this.put({ ...r, name: clean });
    this.changed(true);
  }

  /** The boxes of a project in a new order. */
  reorderAreas(projectId: string, ids: string[]) {
    const areas = new Map(this.areasOf(projectId).map((a) => [a.id, a]));
    const order = [...ids.filter((id) => areas.has(id)), ...[...areas.keys()].filter((id) => !ids.includes(id))];
    order.forEach((id, i) => {
      const a = areas.get(id)!;
      if (a.order !== i) this.put({ ...a, order: i });
    });
    this.changed(true);
  }

  /** One place on (-1), back (1), or to the very front ('first'). */
  moveArea(id: string, to: -1 | 1 | 'first') {
    const r = this.records.get(id);
    if (r?.type !== 'area' || r.deleted) return;
    const ids = this.areasOf(r.projectId).map((a) => a.id);
    const at = ids.indexOf(id);
    const target = to === 'first' ? 0 : Math.min(ids.length - 1, Math.max(0, at + to));
    ids.splice(at, 1);
    ids.splice(target, 0, id);
    this.reorderAreas(r.projectId, ids);
  }

  /** The area goes; its tasks stay in the project, below the boxes. */
  deleteArea(id: string) {
    const r = this.records.get(id);
    if (r?.type !== 'area' || r.deleted) return;
    this.put({ ...r, deleted: true });
    for (const t of this.records.values()) {
      if (t.type === 'task' && !t.deleted && t.areaId === id) this.put({ ...t, areaId: null });
    }
    this.changed(true);
  }

  private areasOf(projectId: string): Area[] {
    return [...this.records.values()]
      .filter((r): r is Area => r.type === 'area' && !r.deleted && r.projectId === projectId)
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  }

  /** The project goes; its tasks stay and stand in the master list again. */
  deleteProject(id: string) {
    const project = this.project(id);
    if (!project) return;
    this.put({ ...project, deleted: true });
    for (const r of this.records.values()) {
      if (r.type === 'task' && r.projectId === id && !r.deleted) this.put({ ...r, projectId: null, next: false, areaId: null });
      // its idea sheet goes with it
      if ((r.type === 'thought' || r.type === 'thread') && r.projectId === id && !r.deleted) this.put({ ...r, deleted: true });
    }
    this.changed(true);
  }

  // --- the idea sheet of a project -------------------------------------------------------

  thought(id: string | null | undefined): Thought | undefined {
    const r = id ? this.records.get(id) : undefined;
    return r?.type === 'thought' && !r.deleted ? r : undefined;
  }

  /** A thought written on the sheet at a square; with `from`, a thread ties it to that one (a branch). */
  addThought(projectId: string, text: string, x: number, y: number, from?: string | null): Thought | null {
    const clean = text.trim();
    if (!clean || !this.project(projectId)) return null;
    const t: Thought = {
      id: newId(), type: 'thought', updatedAt: 0, projectId, text: clean, x: Math.round(x), y: Math.round(y), style: 'plain', createdAt: this.now(),
    };
    this.put(t);
    this.markFresh(t.id);
    if (from) this.connect(projectId, from, t.id);
    this.changed(true);
    return t;
  }

  updateThought(id: string, patch: Partial<Pick<Thought, 'text' | 'x' | 'y' | 'style' | 'mark' | 'big' | 'color' | 'doodle' | 'fill' | 'note' | 'taskId'>>) {
    const t = this.thought(id);
    if (!t) return;
    const next = { ...t, ...patch };
    if (patch.note !== undefined) next.note = patch.note?.trim() ? patch.note.trimEnd().slice(0, 6000) : null;
    if (patch.text !== undefined) {
      next.text = patch.text.trim();
      if (!next.text) return;
    }
    next.x = Math.round(next.x);
    next.y = Math.round(next.y);
    this.put(next);
    this.changed(true);
  }

  /** Rubbed out: its threads go with it (the task it became stays). */
  deleteThought(id: string) {
    const t = this.thought(id);
    if (!t) return;
    this.put({ ...t, deleted: true });
    for (const r of [...this.records.values()]) {
      if (r.type === 'thread' && !r.deleted && (r.from === id || r.to === id)) this.cutThread(r.id);
    }
    this.changed(true);
  }

  /** A thread cut, and the branches that grew from it (a Y loses its arm with its stem). */
  private cutThread(id: string, depth = 0) {
    const r = this.records.get(id);
    if (r?.type !== 'thread' || r.deleted || depth > 20) return;
    this.put({ ...r, deleted: true });
    for (const x of [...this.records.values()]) {
      if (x.type === 'thread' && !x.deleted && (x.from === id || x.to === id)) this.cutThread(x.id, depth + 1);
    }
  }

  /** What a thread can end at: a thought, the name in the middle ("root"), or another thread (a branch from its middle: a Y). */
  private threadEnd(id: string): boolean {
    if (id === 'root' || this.thought(id)) return true;
    const r = this.records.get(id);
    return r?.type === 'thread' && !r.deleted;
  }

  // --- training ---------------------------------------------------------------------------

  exercise(id: string): Exercise | undefined {
    const r = this.records.get(id);
    return r?.type === 'exercise' && !r.deleted ? r : undefined;
  }

  addExercise(name: string, icon: string | null = null): Exercise | null {
    const clean = name.trim().slice(0, 120);
    if (!clean) return null;
    const e: Exercise = { id: newId(), type: 'exercise', updatedAt: 0, name: clean, icon, createdAt: this.now() };
    this.put(e);
    this.markFresh(e.id);
    this.changed(true);
    return e;
  }

  updateExercise(id: string, patch: Partial<Pick<Exercise, 'name' | 'unit' | 'note' | 'muscles' | 'icon'>>) {
    const e = this.exercise(id);
    if (!e) return;
    const next = { ...e, ...patch };
    if (patch.name !== undefined) next.name = patch.name.trim().slice(0, 120) || e.name;
    if (patch.note !== undefined) next.note = patch.note?.trim().slice(0, 1000) || null;
    this.put(next);
    this.changed(true);
  }

  /** A machine gone, with all its times. */
  deleteExercise(id: string) {
    const e = this.exercise(id);
    if (!e) return;
    this.put({ ...e, deleted: true });
    for (const r of [...this.records.values()]) if (r.type === 'lift' && !r.deleted && r.exerciseId === id) this.put({ ...r, deleted: true });
    this.changed(true);
  }

  /** A new time on a machine (never instead of an old one). */
  addLift(exerciseId: string, weight: number, reps: number, sets: number | null, day: DayKey): Lift | null {
    // a weight below zero is help (a machine that takes weight off, as for pull-ups)
    if (!this.exercise(exerciseId) || !Number.isFinite(weight) || !(reps > 0)) return null;
    const l: Lift = {
      id: newId(), type: 'lift', updatedAt: 0, exerciseId, day,
      weight: Math.round(weight * 100) / 100, reps: Math.round(reps), sets: sets && sets > 0 ? Math.round(sets) : null, createdAt: this.now(),
    };
    this.put(l);
    this.markFresh(l.id);
    this.changed(true);
    return l;
  }

  /**
   * One set more of today's time on a machine (the first one starts the time). The time
   * sums its sets up: the heaviest weight, the most repetitions at it, how many sets.
   */
  addSet(liftId: string | null, exerciseId: string, day: DayKey, w: number, r: number): Lift | null {
    if (!this.exercise(exerciseId) || !Number.isFinite(w) || !(r > 0)) return null;
    const had = liftId ? this.records.get(liftId) : undefined;
    const base = had?.type === 'lift' && !had.deleted ? had : null;
    const lift: Lift = {
      ...(base ?? { id: newId(), type: 'lift' as const, updatedAt: 0, exerciseId, day, createdAt: this.now() }),
      ...summed([...(base?.rows ?? []), { w: Math.round(w * 100) / 100, r: Math.round(r) }]),
    };
    this.put(lift);
    if (!base) this.markFresh(lift.id);
    this.grant(reachedOnLift(this.snapshot(), lift, this.settings.bodyWeight ?? null));
    this.changed(true);
    return lift;
  }

  /** A set taken back from a time (the last one gone: the time is gone). */
  removeSet(liftId: string, index: number) {
    const r = this.records.get(liftId);
    if (r?.type !== 'lift' || r.deleted || !r.rows) return;
    const rows = r.rows.filter((_, i) => i !== index);
    if (!rows.length) { this.deleteLift(liftId); return; }
    this.put({ ...r, ...summed(rows) });
    this.changed(true);
  }

  /** One set of a time put right. */
  changeSet(liftId: string, index: number, patch: Partial<{ w: number; r: number }>) {
    const l = this.records.get(liftId);
    if (l?.type !== 'lift' || l.deleted || !l.rows?.[index]) return;
    const row = { ...l.rows[index], ...patch };
    if (!Number.isFinite(row.w) || !(row.r > 0)) return;
    this.put({ ...l, ...summed(l.rows.map((x, i) => (i === index ? { w: Math.round(row.w * 100) / 100, r: Math.round(row.r) } : x))) });
    this.changed(true);
  }

  /** A time put right (a typo): only that one changes (its sets one by one: changeSet). */
  updateLift(id: string, patch: Partial<Pick<Lift, 'weight' | 'reps' | 'sets' | 'day'>>) {
    const r = this.records.get(id);
    if (r?.type !== 'lift' || r.deleted) return;
    this.put({ ...r, ...patch });
    this.changed(true);
  }

  deleteLift(id: string) {
    const r = this.records.get(id);
    if (r?.type !== 'lift' || r.deleted) return;
    this.put({ ...r, deleted: true });
    this.changed(true);
  }

  /** The look back on a week (one per week, the same id on every device). */
  review(week: DayKey): Review | undefined {
    const r = this.records.get(stableId('rv', week));
    return r?.type === 'review' && !r.deleted ? r : undefined;
  }

  updateReview(week: DayKey, patch: Partial<Pick<Review, 'question' | 'answer' | 'note' | 'focus'>>) {
    const id = stableId('rv', week);
    const had = this.review(week);
    const next: Review = { id, type: 'review', updatedAt: 0, week, ...had, ...patch };
    if (patch.answer !== undefined) next.answer = patch.answer?.trimEnd().slice(0, 6000) || null;
    if (patch.note !== undefined) next.note = patch.note?.trimEnd().slice(0, 6000) || null;
    if (patch.focus) next.focus = [...new Set(patch.focus)].slice(0, 3);
    this.put(next);
    this.changed(true);
  }

  // --- the surprise package ---------------------------------------------------------

  gift(day: DayKey): Gift | undefined {
    const r = this.records.get(stableId('gift', day));
    return r?.type === 'gift' && !r.deleted ? r : undefined;
  }

  /** Taken on: the task is written into the day, and the two hours run. */
  acceptGift(day: DayKey, taskId: string) {
    if (this.gift(day)) return;
    this.put({ id: stableId('gift', day), type: 'gift', updatedAt: 0, day, taskId, acceptedAt: this.now() });
    this.addEntry(taskId, day);
    this.changed(true);
  }

  declineGift(day: DayKey) {
    if (this.gift(day)) return;
    this.put({ id: stableId('gift', day), type: 'gift', updatedAt: 0, day, declined: true });
    this.changed(true);
  }

  /** Done in time: the special of the day is written down (the same on every device). */
  winGift(day: DayKey) {
    const g = this.gift(day);
    const t = g?.taskId ? this.task(g.taskId) : undefined;
    if (!g || g.wonAt != null || !doneInTime(g, t)) return;
    this.put({ ...g, wonAt: t!.doneAt!, special: nextSpecial(this.snapshot().gifts, day) });
    this.changed(true);
  }

  /** The task of a package that runs stays where it is. */
  giftLocked(taskId: string): boolean {
    return giftLocked(this.snapshot(), taskId, this.now());
  }

  /** The thread between two (the same on every device, whichever end was first). */
  threadId(projectId: string, a: string, b: string): string {
    const [x, y] = a < b ? [a, b] : [b, a];
    return stableId('th', `${projectId}|${x}|${y}`);
  }

  /** Ties two thoughts (or a thought and "root", the name in the middle) together; again, it does nothing. */
  connect(projectId: string, a: string, b: string, arrow: Thread['arrow'] = null): Thread | null {
    if (a === b || !this.threadEnd(a) || !this.threadEnd(b)) return null;
    // a branch does not grow from a thread that ends at the other end itself
    const ends = (x: string, y: string) => { const r = this.records.get(x); return r?.type === 'thread' && (r.from === y || r.to === y); };
    if (ends(a, b) || ends(b, a)) return null;
    const id = this.threadId(projectId, a, b);
    const had = this.records.get(id);
    if (had?.type === 'thread' && !had.deleted) return had;
    const th: Thread = { id, type: 'thread', updatedAt: 0, projectId, from: a, to: b, arrow, createdAt: this.now() };
    this.put(th);
    this.markFresh(id);
    this.changed(true);
    return th;
  }

  /** Arrowheads on a thread: none, at its end, at its start, at both. */
  setArrow(id: string, arrow: Thread['arrow']) {
    const r = this.records.get(id);
    if (r?.type !== 'thread' || r.deleted) return;
    this.put({ ...r, arrow: arrow ?? null });
    this.changed(true);
  }

  /** A thread written on, coloured, drawn otherwise. */
  updateThread(id: string, patch: Partial<Pick<Thread, 'label' | 'color' | 'labelColor' | 'line'>>) {
    const r = this.records.get(id);
    if (r?.type !== 'thread' || r.deleted) return;
    const next = { ...r, ...patch };
    if (patch.label !== undefined) next.label = patch.label?.replace(/\s+/g, ' ').trim().slice(0, 80) || null;
    this.put(next);
    this.changed(true);
  }

  /** A thread bent by hand (null: back to its own little bow). */
  setBend(id: string, bend: Thread['bend']) {
    const r = this.records.get(id);
    if (r?.type !== 'thread' || r.deleted) return;
    const clean = bend ? { n: Math.round(Math.max(-2000, Math.min(2000, bend.n))), t: Math.round(Math.max(-0.45, Math.min(0.45, bend.t)) * 1000) / 1000 } : null;
    this.put({ ...r, bend: clean });
    this.changed(true);
  }

  /** Several thoughts carried together: each to its new square, in one go. */
  moveThoughts(moves: { id: string; x: number; y: number }[]) {
    let any = false;
    for (const m of moves) {
      const t = this.thought(m.id);
      if (!t) continue;
      const x = Math.round(m.x);
      const y = Math.round(m.y);
      if (x === t.x && y === t.y) continue;
      this.put({ ...t, x, y });
      any = true;
    }
    if (any) this.changed(true);
  }

  disconnect(id: string) {
    const r = this.records.get(id);
    if (r?.type !== 'thread' || r.deleted) return;
    this.cutThread(id);
    this.changed(true);
  }

  /** A thought becomes a task of its project (the thought stays, with the task's box before it). */
  thoughtToTask(id: string): Task | null {
    const t = this.thought(id);
    if (!t || (t.taskId && this.task(t.taskId))) return null;
    const task = this.addTask(t.text, null, { projectId: t.projectId });
    if (task) this.updateThought(id, { taskId: task.id });
    return task;
  }

  addSpecial(text: string, date: DayKey, yearly: boolean): Special | null {
    const clean = text.trim();
    if (!clean) return null;
    const sp: Special = { id: newId(), type: 'special', updatedAt: 0, text: clean, date, yearly, createdAt: this.now() };
    this.put(sp);
    this.changed(true);
    return sp;
  }

  updateSpecial(id: string, patch: Partial<Pick<Special, 'text' | 'date' | 'yearly'>>) {
    const r = this.records.get(id);
    if (r?.type !== 'special' || r.deleted) return;
    const next = { ...r, ...patch };
    this.put(next);
    const today = this.today();
    // the tasks that prepare it go along: they carry its name, and its new day (as their
    // deadline, too, if they have none of their own)
    for (const t of [...this.records.values()]) {
      if (t.type !== 'task' || t.deleted || !t.link?.key.startsWith(specialLinkKey(id, ''))) continue;
      const was = t.link.day;
      const day = next.date === r.date ? was : movedOccurrence(was, next, today);
      this.put({
        ...t,
        link: { key: specialLinkKey(id, day), title: next.text, day },
        ...(t.doneAt == null && t.deadline === was ? { deadline: day } : {}),
      });
    }
    this.changed(true);
  }

  deleteSpecial(id: string) {
    const r = this.records.get(id);
    if (r?.type !== 'special' || r.deleted) return;
    this.put({ ...r, deleted: true });
    this.changed(true);
  }

  /** Stop showing an appointment (or all repetitions of it); the event in Google stays. */
  hideEvent(key: string, title: string, when: string) {
    const id = stableId('h', key);
    const hide: Hide = { id, type: 'hide', updatedAt: 0, key, title, when, createdAt: this.now() };
    this.put(hide);
    this.changed(true);
  }

  unhideEvent(id: string) {
    const r = this.records.get(id);
    if (r?.type !== 'hide' || r.deleted) return;
    this.put({ ...r, deleted: true });
    this.changed(true);
  }

  // --- decoration ---------------------------------------------------------------------

  /** Milestones reached: each gives its piece once, announced on the page (unless decoration is off). */
  private grant(reached: Reached[]) {
    for (const { key, day } of reached) {
      const id = stableId('award', key);
      if (this.records.has(id) || !milestone(key)) continue;
      const award: Award = { id, type: 'award', updatedAt: 0, milestone: key, at: this.now(), day, seen: !this.settings.deco };
      this.put(award);
    }
  }

  /** A new day has begun (looked at once all records are there): a look back at yesterday. */
  checkNewDay() {
    if (this.records.has(stableId('award', 'faul'))) return;
    const before = this.dirty.size;
    this.grant(reachedOnNewDay(this.snapshot(), this.today(), this.clock()));
    if (this.dirty.size !== before) this.changed(true);
  }

  seeAward(id: string) {
    const r = this.records.get(id);
    if (r?.type !== 'award' || r.seen) return;
    this.put({ ...r, seen: true });
    this.changed(true);
  }

  /** The pieces given so far (by milestones reached). */
  unlockedPieces(): string[] {
    const pieces = this.snapshot().awards.filter((a) => !a.deleted).sort((a, b) => a.at - b.at)
      .map((a) => milestone(a.milestone)?.piece).filter((p): p is string => !!p);
    return [...new Set(pieces)];
  }

  addDeco(piece: string, anchor: string, x: number, y: number, extra: Partial<Pick<Deco, 'date' | 'rot' | 'size'>> = {}): Deco {
    const deco: Deco = {
      id: newId(), type: 'deco', updatedAt: 0, piece, anchor, x, y, size: 1, rot: 0, createdAt: this.now(), ...extra,
    };
    this.put(deco);
    this.changed(true);
    return deco;
  }

  updateDeco(id: string, patch: Partial<Pick<Deco, 'anchor' | 'x' | 'y' | 'size' | 'rot'>>) {
    const r = this.records.get(id);
    if (r?.type !== 'deco' || r.deleted) return;
    this.put({ ...r, ...patch });
    this.changed(true);
  }

  removeDeco(id: string) {
    const r = this.records.get(id);
    if (r?.type !== 'deco' || r.deleted) return;
    this.put({ ...r, deleted: true });
    this.changed(true);
  }

  updateSettings(patch: Partial<Omit<Settings, 'id' | 'type'>>) {
    this.put({ ...this.settings, ...patch, id: SETTINGS_ID, type: 'settings' });
    this.changed(true);
  }

  // --- sync and storage ----------------------------------------------------------

  /**
   * Records from the server; the newer version of each wins. A few tasks just
   * written elsewhere (another device, Siri) write themselves in, as if by hand;
   * not on the first sync of a device, when everything arrives at once.
   */
  applyRemote(records: AnyRecord[]) {
    let any = false;
    const arriving: string[] = [];
    for (const r of records) {
      const was = this.records.get(r.id);
      if (isNewer(r, was)) {
        this.records.set(r.id, r);
        this.dirty.delete(r.id);
        any = true;
        if (this.lastSeq > 0 && this.clock() - r.updatedAt < ELSEWHERE_MS && isFeat(r, was)) this.elsewhere.add(r.id);
        if (!was && this.lastSeq > 0 && r.type === 'task' && !r.deleted && Math.abs(this.clock() - r.createdAt) < ARRIVING_MS) {
          arriving.push(r.id);
        }
      }
    }
    if (arriving.length <= ARRIVING_MAX) for (const id of arriving) this.markFresh(id);
    if (any) this.changed(false);
  }

  /**
   * After a sync: what was done, ticked or trained on the Watch, in a widget or by a reminder reaches
   * its milestones, too (another open page sees to that itself, its awards come along).
   */
  lookElsewhere() {
    if (!this.elsewhere.size) return;
    const snap = this.snapshot();
    const today = this.today();
    const before = this.dirty.size;
    for (const id of this.elsewhere) {
      const r = this.records.get(id);
      if (r?.type === 'task' && !r.deleted && r.doneAt != null) this.grant(reachedOnDone(snap, r, today, r.doneAt));
      else if (r?.type === 'lift' && !r.deleted) this.grant(reachedOnLift(snap, r, this.settings.bodyWeight ?? null));
      else if (r?.type === 'choretick' && !r.deleted && r.done) {
        const chore = this.chore(r.choreId);
        const waited = chore && r.before?.lastDone && r.before.lastDone < r.day ? urgency({ ...chore, ...r.before }, r.day) : 0;
        this.grant(reachedOnChore(snap, r.day, waited));
      }
    }
    this.elsewhere.clear();
    if (this.dirty.size !== before) this.changed(true);
  }

  pendingChanges(): AnyRecord[] {
    return [...this.dirty].map((id) => this.records.get(id)).filter((r): r is AnyRecord => !!r);
  }

  /** After a sync: forget the changes the server took, unless they changed again meanwhile. */
  acknowledge(sent: AnyRecord[], seq: number) {
    for (const r of sent) {
      if (this.records.get(r.id)?.updatedAt === r.updatedAt) this.dirty.delete(r.id);
    }
    this.lastSeq = seq;
    this.scheduleSave();
  }

  async load(): Promise<void> {
    try {
      const saved = (await get(`${STORAGE_PREFIX}state`, db())) as Saved | undefined;
      if (!saved) return;
      for (const r of saved.records) this.records.set(r.id, r);
      this.dirty = new Set(saved.dirty);
      this.lastSeq = saved.lastSeq ?? 0;
      this.version++;
      for (const fn of this.listeners) fn();
    } catch (err) {
      console.warn('Bullet: could not read local data', err);
    }
  }

  /** Forget everything on this device (on sign-out). */
  async clear(): Promise<void> {
    this.records.clear();
    this.dirty.clear();
    this.lastSeq = 0;
    this.version++;
    await this.saveNow();
    for (const fn of this.listeners) fn();
  }

  private scheduleSave() {
    if (!this.persist) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.saveNow(), 250);
  }

  async saveNow(): Promise<void> {
    if (!this.persist) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const data: Saved = { records: [...this.records.values()], dirty: [...this.dirty], lastSeq: this.lastSeq };
    try {
      await set(`${STORAGE_PREFIX}state`, data, db());
    } catch (err) {
      console.warn('Bullet: could not save local data', err);
    }
  }
}

export const store = new Store();
