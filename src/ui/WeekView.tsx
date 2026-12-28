// The main page: the head of the week (does not scroll) with the boxes
// Termine, Deadlines and Besonderes, and below it one section per day from
// Monday up to today.

import { Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { eventEndDay, eventIsPast, eventOnDay, eventStartDay } from '../google/events';
import { categoryColor } from '../lib/colors';
import {
  addDays, compareDays, isoWeek, mondayOf, shortWeekday, timeLabel, weekDays, weekRangeLabel, type DayKey,
} from '../lib/dates';
import {
  DEADLINE_LEAVE_MS, dayItems, dayRows, entriesByTask, hiddenKeys, openLinkCounts, specialLinkKey, specialsOn, todaySuggestions, visibleEvents,
  weekDeadlines, weekSpecials, type DayItem,
} from '../lib/logic';
import type { CalEvent } from '../lib/model';
import { store } from '../store/store';
import { GRID } from './baseline';
import { DayHeading } from './DayHeading';
import { TodayNote } from './TodayNote';
import { GiftSpot } from './Gift';
import { RushBoxes, RushDoneRow } from './Rush';
import { dayFinished, foldRushDone } from '../lib/rush';
import { reviewShows, WeekReview } from './Review';
import { beyondContent, DecoLayer, onDecoMenu, onDecoPress } from './Deco';
import { clickSuppressed, startDrag } from './drag';
import { FollowToggle } from './Follow';
import { Checkbox, ClipMark, HandBox, hasClip, Hourglass, NoteMark, PendingWho, TaskText } from './ink';
import { ProjectIcon } from './ProjectIcon';
import { allClean } from '../lib/chores';
import { ChoreDayRows, ChoreExtraRows, CleanDoodle, SmartMark } from './Household';
import { StatusNote } from './StatusNote';
import { setDayFold, SubtaskDayRows, useDayFolds } from './Subtasks';
import { ui, useNow, useStore, useToday, useUi } from './state';
import { SuggestList, useOffers } from './Suggest';
import { useWeekEvents } from './useEvents';

/** How far ahead the weeks can be looked at. */
const MAX_WEEKS_AHEAD = 52;

export function WeekView() {
  const today = useToday();
  const state = useUi();
  const snap = useStore();
  const now = useNow();
  const monday = addDays(mondayOf(today), state.weekOffset * 7);
  const current = state.weekOffset === 0;
  const ahead = state.weekOffset > 0;
  // This week up to today, earlier weeks completely; a week still to come shows only its head.
  const days = ahead ? [] : weekDays(monday).filter((d) => !current || compareDays(d, today) <= 0);
  const events = visibleEvents(useWeekEvents(monday), hiddenKeys(snap.hides));
  const scrollRef = useRef<HTMLDivElement>(null);
  const index = entriesByTask(snap.entries);

  // Today is always well in view: its heading near the top, never below the middle. Until the
  // page is touched it stays so, also when appointments or entries arrive later and push it down.
  const touched = useRef(false);
  useLayoutEffect(() => { touched.current = false; }, [today, monday]);
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box || touched.current) return;
    const el = box.querySelector<HTMLElement>('.day.today');
    // a little of yesterday stays visible above
    box.scrollTop = el && current ? Math.max(0, el.offsetTop - Math.min(box.clientHeight * 0.2, 120)) : 0;
  });
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const touch = () => { touched.current = true; };
    box.addEventListener('pointerdown', touch, { passive: true });
    box.addEventListener('wheel', touch, { passive: true });
    box.addEventListener('touchstart', touch, { passive: true });
    return () => {
      box.removeEventListener('pointerdown', touch);
      box.removeEventListener('wheel', touch);
      box.removeEventListener('touchstart', touch);
    };
  }, [!ahead]);

  return (
    // held on free paper: decoration (Deco.tsx)
    <div
      class={`week ${ahead ? 'ahead' : ''}`}
      onPointerDown={onDecoPress}
      onContextMenu={onDecoMenu}
      // only today takes what is dragged in: let go anywhere on this week's page, it goes there (today lights up)
      data-drop={current ? 'day' : undefined}
      data-day={current ? today : undefined}
      data-drop-glow={current ? '.day.today' : undefined}
    >
      <WeekHead monday={monday} today={today} events={events} now={now} />
      {!ahead && (
        <div class="days paper" data-paper={snap.settings.paperMain} ref={scrollRef} data-scroll>
          {days.map((day) => (
            <DaySection
              key={day}
              day={day}
              today={today}
              items={dayItems(snap, day, today, index)}
              events={events.filter((e) => eventOnDay(e, day))}
              now={now}
            />
          ))}
          {reviewShows(monday, today) && <WeekReview monday={monday} today={today} />}
          <div class="days-tail" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

// --- head of the week ------------------------------------------------------------------

function WeekHead(props: { monday: DayKey; today: DayKey; events: CalEvent[]; now: number }) {
  const snap = useStore();
  const state = useUi();
  const now = new Date(props.now);
  const termine = props.events.filter((e) => e.kind === 'termin');
  const besondere = props.events.filter((e) => e.kind === 'besonderes');
  const specials = weekSpecials(snap.specials, props.monday);
  const deadlines = weekDeadlines(snap, props.monday, props.today, Date.now());
  // a deadline just done is struck through and fades; then it leaves the box
  const [, refresh] = useState(0);
  const leaving = deadlines.some((d) => d.mark === 'done');
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => refresh((n) => n + 1), DEADLINE_LEAVE_MS);
    return () => clearTimeout(timer);
  });
  const special = props.monday === mondayOf(props.today) ? props.today : props.monday;
  const prep = openLinkCounts(snap);
  const termineRef = useScrollHint();
  const deadlinesRef = useScrollHint();
  const besonderesRef = useScrollHint();
  // the appointments start with the next one to come (those over stand above it)
  const coming = termine.find((e) => !eventIsPast(e, now))?.id;
  useLayoutEffect(() => {
    const ul = termineRef.current;
    const box = ul?.closest<HTMLElement>('.handbox-body');
    const first = ul?.querySelector<HTMLElement>('li:not(.past)');
    if (box && ul) box.scrollTop = first ? first.offsetTop - ul.offsetTop : 0;
  }, [props.monday, coming, termine.length]);

  return (
    <header class="week-head" data-deco-anchor={`week|${props.monday}`}>
      <div class="week-title">
        <h1 class="kw">KW {isoWeek(props.monday)}</h1>
        <span class="week-range">{weekRangeLabel(props.monday)}</span>
        <nav class="week-nav" aria-label="Wochen">
          <button type="button" class="ghost-btn" onClick={() => ui.set({ weekOffset: state.weekOffset - 1 })} aria-label="Woche davor">‹</button>
          {state.weekOffset !== 0 && (
            // In another week there is no today on the page: "heute" takes a dragged deadline instead.
            <button
              type="button"
              class="ghost-btn today-btn"
              data-drop="day"
              data-day={props.today}
              onClick={() => ui.set({ weekOffset: 0 })}
            >heute</button>
          )}
          <button
            type="button"
            class="ghost-btn"
            disabled={state.weekOffset >= MAX_WEEKS_AHEAD}
            onClick={() => ui.set({ weekOffset: Math.min(MAX_WEEKS_AHEAD, state.weekOffset + 1) })}
            aria-label="Woche danach"
          >›</button>
        </nav>
        <div class="week-tools">
          <StatusNote />
          <button type="button" class="ghost-btn gear" aria-label="Einstellungen" onClick={() => ui.set({ settingsOpen: !state.settingsOpen })}>
            <GearIcon />
          </button>
        </div>
      </div>
      <div class="week-boxes">
        <HandBox class="wbox" seed={`termine${props.monday}`} title="Termine">
          <ul class="wlist clean" ref={termineRef}>
            {termine.map((ev) => (
              <li key={ev.id} class={`ev ${eventIsPast(ev, now) ? 'past' : ''}`} onClick={(e) => openEvent(ev, e)}>
                <span class="wd">{weekdaySpan(ev)}</span>
                {!ev.allDay && <span class="when">{timeLabel(new Date(ev.start))}</span>}
                <span class="what">{ev.title}</span>
                <PrepCount n={prep.get(ev.id)} />
              </li>
            ))}
            {!termine.length && <li class="none">keine</li>}
          </ul>
        </HandBox>
        <HandBox class="wbox" seed={`deadlines${props.monday}`} title="Deadlines">
          <ul class="wlist hand" ref={deadlinesRef}>
            {deadlines.map(({ task, mark }) => (
              <li
                key={task.id}
                class={`deadline ${mark}`}
                // An open deadline can be written into today to do it earlier; the deadline stays.
                onPointerDown={(e) => mark !== 'done' && startDrag(e, e.currentTarget as HTMLElement, {
                  taskId: task.id, text: task.text, from: 'week',
                })}
                onClick={(e) => {
                  if (clickSuppressed()) return;
                  ui.set({ postIt: { kind: 'task', id: task.id, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } });
                }}
              >
                <span class="wd">{shortWeekday(task.deadline!)}</span>
                <span class="what">{task.text}</span>
                {task.pending && mark !== 'done' && <Hourglass />}
              </li>
            ))}
            {!deadlines.length && <li class="none">keine</li>}
          </ul>
        </HandBox>
        <HandBox
          class="wbox"
          seed={`besonderes${props.monday}`}
          title="Besonderes"
          action={
            <button
              type="button"
              class="box-add"
              aria-label="Besonderes eintragen"
              onClick={(e) => ui.set({ postIt: { kind: 'special', id: null, date: special, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } })}
            >+</button>
          }
        >
          <ul class="wlist hand" ref={besonderesRef}>
            {besondere.map((ev) => (
              <li key={ev.id} class={`ev ${eventIsPast(ev, now) ? 'past' : ''}`} onClick={(e) => openEvent(ev, e)}>
                <span class="wd">{weekdaySpan(ev)}</span>
                <span class="what">{ev.title}</span>
                <PrepCount n={prep.get(ev.id)} />
              </li>
            ))}
            {specials.map(({ day, special: sp }) => (
              <li
                key={`${sp.id}-${day}`}
                class={`own ${compareDays(day, props.today) < 0 ? 'past' : ''}`}
                onClick={(e) => openSpecial(sp.id, day, e)}
              >
                <span class="wd">{shortWeekday(day)}</span>
                <span class="what">{sp.text}</span>
                <PrepCount n={prep.get(specialLinkKey(sp.id, day))} />
              </li>
            ))}
            {!besondere.length && !specials.length && <li class="none">nichts</li>}
          </ul>
        </HandBox>
      </div>
      <DecoLayer anchor={`week|${props.monday}`} />
    </header>
  );
}

/** A box of the head with more in it than fits: the writing fades out where it goes on. */
function useScrollHint() {
  const ref = useRef<HTMLUListElement>(null);
  const mark = () => {
    const box = ref.current?.closest<HTMLElement>('.handbox-body');
    if (!box) return;
    box.classList.toggle('more-up', box.scrollTop > 4);
    box.classList.toggle('more-down', box.scrollHeight - box.clientHeight - box.scrollTop > 4);
  };
  useLayoutEffect(mark);
  useEffect(() => {
    const box = ref.current?.closest<HTMLElement>('.handbox-body');
    if (!box) return;
    const watch = new ResizeObserver(mark);
    watch.observe(box);
    box.addEventListener('scroll', mark, { passive: true });
    return () => { watch.disconnect(); box.removeEventListener('scroll', mark); };
  }, []);
  return ref;
}

function openEvent(ev: CalEvent, e: MouseEvent) {
  ui.set({ postIt: { kind: 'event', event: ev, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } });
}

/** The day matters: tasks prepare one occurrence of a yearly special. */
function openSpecial(id: string, day: DayKey, e: MouseEvent) {
  ui.set({ postIt: { kind: 'special', id, date: day, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } });
}

/** How many tasks for this appointment are still open. */
function PrepCount(props: { n?: number }) {
  if (!props.n) return null;
  return <span class="prep-count" title={`${props.n} zum Vorbereiten`}>{props.n}</span>;
}

function weekdaySpan(ev: CalEvent): string {
  const a = eventStartDay(ev);
  const b = eventEndDay(ev);
  return compareDays(a, b) < 0 ? `${shortWeekday(a)}–${shortWeekday(b)}` : shortWeekday(a);
}

function GearIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <path d="M13 3.2l1.6 2.6 3-.6.6 3 2.6 1.6-1.3 2.7 1.3 2.7-2.6 1.6-.6 3-3-.6L13 22.8l-1.6-2.6-3 .6-.6-3-2.6-1.6 1.3-2.7-1.3-2.7 2.6-1.6.6-3 3 .6z" />
      <circle cx="13" cy="13" r="3.4" />
    </svg>
  );
}

// --- one day ------------------------------------------------------------------------------

/** Entries of subtasks already seen arriving under their task (it folds out for them only once). */
const arrived = new Set<string>();

function DaySection(props: { day: DayKey; today: DayKey; items: DayItem[]; events: CalEvent[]; now: number }) {
  const snap = useStore();
  const isToday = props.day === props.today;
  const now = new Date(props.now);
  const specials = specialsOn(snap.specials, props.day);
  const special = props.events.filter((e) => e.kind === 'besonderes');
  const termine = props.events.filter((e) => e.kind === 'termin');
  const list = useRef<HTMLUListElement>(null);
  useSlideUnder(list);
  const folds = useDayFolds();
  const rows = dayRows(snap, props.day, props.today, props.items).map((row) => {
    const key = `${props.day}|${row.item.task.id}`;
    return { ...row, key, open: !folds.folded.has(key) };
  });
  // ticked in a final spurt: one line per project, folded out when asked
  const rush = foldRushDone(snap, props.day, rows);
  // a subtask dragged in under a task folded away: folded out once, so it is seen arriving
  const fresh = rows.flatMap((r) => r.parts.flatMap(({ item }) =>
    (item?.entry && store.isFresh(item.entry.id) ? [{ id: item.entry.id, key: r.key, open: r.open }] : [])));
  useEffect(() => {
    for (const f of fresh) {
      if (arrived.has(f.id)) continue;
      arrived.add(f.id);
      if (!f.open) setDayFold(f.key, true);
    }
  }, [fresh.map((f) => f.id).join()]);

  const dayRow = ({ item, parts, key, open }: (typeof rows)[number]) => (
    <Fragment key={item.key}>
      <DayTaskRow
        item={item}
        day={props.day}
        today={props.today}
        fold={parts.length ? { count: parts.length, open, key } : undefined}
      />
      {/* its subtasks under it, each with a box of its own (one written into the day itself too); the triangle folds them away */}
      {/* the smart task: the chores planned for the day under it */}
      {item.task.smart === 'haushalt' && <ChoreDayRows day={props.day} today={props.today} />}
      {open && !item.task.smart && (
        <SubtaskDayRows
          parts={parts}
          day={props.day}
          unfold={folds.opened === key}
          render={(sub, unfold) => <DayTaskRow key={sub.key} item={sub} day={props.day} today={props.today} sub unfold={unfold} />}
        />
      )}
    </Fragment>
  );

  return (
    <section
      class={`day ${isToday ? 'today' : ''} ${compareDays(props.day, props.today) < 0 ? 'past' : ''}`}
      data-drop={isToday ? 'day' : undefined}
      data-day={props.day}
      data-deco-anchor={`day|${props.day}`}
    >
      {/* the name of the day, tapped: a little note to share the day */}
      <div
        class="day-head-tap"
        role="button"
        tabIndex={0}
        aria-label={`Tag ${props.day}: teilen`}
        onClick={(e) => ui.set({ postIt: { kind: 'day', day: props.day, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } })}
        onKeyDown={(e) => { if (e.key === 'Enter') ui.set({ postIt: { kind: 'day', day: props.day, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } }); }}
      >
        <DayHeading day={props.day} isToday={isToday} settings={snap.settings} allDone={isToday && dayFinished(snap, rows)} />
      </div>
      {isToday && <TodayNote today={props.today} />}
      {isToday && <GiftSpot today={props.today} />}
      {(special.length > 0 || specials.length > 0) && (
        <ul class="day-specials">
          {special.map((ev) => <li key={ev.id} onClick={(e) => openEvent(ev, e)}>{ev.title}</li>)}
          {specials.map((sp) => (
            <li key={sp.id} onClick={(e) => openSpecial(sp.id, props.day, e)}>{sp.text}</li>
          ))}
        </ul>
      )}
      {termine.length > 0 && (
        <ul class="day-events">
          {termine.map((ev) => (
            <li key={ev.id} class={eventIsPast(ev, now) ? 'past' : ''} onClick={(e) => openEvent(ev, e)}>
              <span class="t">{ev.allDay ? 'ganztags' : startOnDay(ev, props.day)}</span>
              <span class="what">{ev.title}</span>
            </li>
          ))}
        </ul>
      )}
      <ul class="day-tasks" ref={list}>
        {rush.rows.map(dayRow)}
        {rush.groups.map((g) => (
          <RushDoneRow key={`rush-${g.project.id}`} project={g.project} count={g.count}>{() => g.rows.map(dayRow)}</RushDoneRow>
        ))}
        <ChoreExtraRows day={props.day} today={props.today} />
      </ul>
      {isToday && <TodayLine day={props.day} />}
      {isToday && <RushBoxes today={props.day} />}
      <DecoLayer anchor={`day|${props.day}`} />
    </section>
  );
}

/** The dashed line under today: a task is written here (and so into the master list), or dragged here from the list. */
function TodayLine(props: { day: DayKey }) {
  const snap = useStore();
  const { on, offers, enter } = useOffers({
    line: 'today',
    // begun and not entered, it still stands there after a look at another page, and after midnight
    stays: true,
    onAdd: (text) => store.addTaskOn(text, props.day),
    // few, so they fit above the keyboard
    find: (text) => todaySuggestions(snap, props.day, text, Date.now(), 3),
    onTake: (t) => store.addEntry(t.id, props.day),
  });

  return (
    <div class="today-write">
      <form class="drop-hint today-line" onSubmit={(e) => { e.preventDefault(); enter(); }}>
        <span class="new-line-mark" aria-hidden="true">+</span>
        <input
          {...on}
          placeholder={narrow() ? 'Aufgabe für heute …' : 'Aufgabe für heute schreiben oder hierher ziehen'}
          onFocus={(e) => roomBelow(e.currentTarget)}
          aria-label="Aufgabe für heute"
        />
      </form>
      <SuggestList {...offers} class="inline compact" head="in der Liste – antippen zum Hineinschreiben:" />
    </div>
  );
}

/** A phone held upright, where only short hints fit. */
function narrow(): boolean {
  return matchMedia('(max-width: 760px)').matches;
}

/**
 * On the iPad the keyboard covers the lower part of the page. Once it is up, the
 * days move just far enough for the line and a few offers below it to stay in view.
 */
function roomBelow(input: HTMLElement) {
  const box = input.closest<HTMLElement>('[data-scroll]');
  if (!box) return;
  const fit = () => {
    const vv = window.visualViewport;
    const visibleBottom = vv ? vv.offsetTop + vv.height : innerHeight;
    const line = input.getBoundingClientRect();
    const short = line.bottom + 5 * GRID - visibleBottom;
    // never further than the top of the days
    const room = line.top - box.getBoundingClientRect().top - GRID;
    if (short > 0 && room > 0) box.scrollTop += Math.min(short, room);
  };
  fit();
  // while the keyboard comes up; later the page stays where it is moved to
  const vv = window.visualViewport;
  vv?.addEventListener('resize', fit);
  setTimeout(() => vv?.removeEventListener('resize', fit), 1200);
}

function startOnDay(ev: CalEvent, day: DayKey): string {
  const start = new Date(ev.start);
  return eventStartDay(ev) === day ? timeLabel(start) : 'ab 00:00';
}

/**
 * A row of a day that goes under its task (or out from under it again) slides
 * there from where it stood, instead of jumping.
 */
function useSlideUnder(list: { current: HTMLUListElement | null }) {
  const last = useRef(new Map<string, { top: number; sub: boolean }>());
  useLayoutEffect(() => {
    const ul = list.current;
    if (!ul) return;
    const now = new Map<string, { top: number; sub: boolean }>();
    for (const li of ul.querySelectorAll<HTMLElement>('li[data-item]')) {
      const key = li.dataset.item!;
      const here = { top: li.offsetTop, sub: li.classList.contains('sub') };
      const before = last.current.get(key);
      if (before && before.sub !== here.sub && typeof li.animate === 'function') {
        const dx = before.sub ? SUB_INDENT : -SUB_INDENT;
        li.animate(
          [{ transform: `translate(${dx}px, ${before.top - here.top}px)` }, { transform: 'none' }],
          { duration: 360, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' },
        );
      }
      now.set(key, here);
    }
    last.current = now;
  });
}

/** How far a subtask stands in under its task (`.dtask.sub`). */
const SUB_INDENT = 30;

function DayTaskRow(props: {
  item: DayItem;
  day: DayKey;
  today: DayKey;
  /** standing under its task */
  sub?: boolean;
  /** come out from under its task just now */
  unfold?: boolean;
  /** subtasks stand under it: the triangle that folds them away */
  fold?: { count: number; open: boolean; key: string };
}) {
  const { item } = props;
  const task = item.task;
  const cat = store.category(task.categoryId);
  const color = cat ? categoryColor(cat.color) : null;
  const project = store.project(task.projectId);
  const past = compareDays(props.day, props.today) < 0;
  const faded = item.state === 'migrated' || item.state === 'dropped' || item.state === 'doneBefore';
  // Undone tasks from an earlier day can be dragged into today (a copy).
  const draggable = past && task.doneAt == null;
  const smart = task.smart === 'haushalt';
  // nothing was due when the smart task planned the day: a little sparkle instead
  const clean = smart && allClean(store.choreDay(props.day));

  return (
    <li
      class={`dtask ${item.kind} st-${item.state} ${faded ? 'faded' : ''} ${props.sub ? 'sub' : ''} ${props.unfold ? 'unfold' : ''} ${props.day === props.today && task.doneAt == null && store.giftLocked(task.id) ? 'gifted' : ''}`}
      data-item={task.id}
      data-note={task.note ? task.id : undefined}
      // a chore done besides is carried onto the smart task to count in
      data-drop={smart ? 'chores' : undefined}
      data-day={smart ? props.day : undefined}
      // right of the writing the row is free paper (for decoration), not the task
      onPointerDown={(e) => draggable && !beyondContent(e.currentTarget as HTMLElement, e.clientX) && startDrag(e, e.currentTarget as HTMLElement, {
        taskId: task.id, text: task.text, from: 'day', day: props.day, color: item.kind === 'deadline' ? 'var(--red)' : undefined,
      })}
    >
      {/* a task of a project: its icon in the margin before the box (under its task, that one has it) */}
      {project && !props.sub && <ProjectIcon project={project} class="margin-icon" />}
      {smart ? (
        // the household is not ticked: its chores are; it turns green (with a sparkle) when they are all done
        <SmartMark state={item.state} />
      ) : (
        <Checkbox
          state={item.state}
          important={task.important}
          seed={item.key}
          label={`${task.text}: ${item.state === 'done' ? 'wieder offen' : 'erledigt'}`}
          onClick={(e) => {
            e.stopPropagation();
            store.toggleDone(task.id, props.day);
          }}
        />
      )}
      <span
        class="dtask-text"
        onClick={(e) => {
          if (clickSuppressed()) return;
          ui.set({ postIt: { kind: 'task', id: task.id, day: props.day, entryId: item.entry?.id, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } });
        }}
      >
        <TaskText text={task.text} fresh={item.entry ? store.isFresh(item.entry.id) : false} />
        {item.state === 'pending' && task.pending && <PendingWho who={task.pending.who} />}
        {task.note && <NoteMark />}
        {hasClip(task) && <ClipMark />}
      </span>
      {clean && <CleanDoodle />}
      {color && !props.sub && <span class="cat-dot" style={{ '--dot': color.marker }} aria-label={cat!.name} />}
      {props.fold && (
        <FollowToggle
          mark="triangle"
          showCount
          count={props.fold.count}
          open={props.fold.open}
          seed={`dsub${task.id}`}
          what="Unteraufgaben"
          onToggle={() => setDayFold(props.fold!.key, !props.fold!.open)}
        />
      )}
    </li>
  );
}

