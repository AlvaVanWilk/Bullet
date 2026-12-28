// A final spurt ("Endspurt", see lib/rush.ts): a box under today for each project in one.
// Only the one to do now and the two after it are seen (all of them when asked); done,
// it is struck through for a moment and the next one moves up. On the project page
// (and its slip) the spurt is begun, moved on or ended.

import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { addDays, parseDay, shortWeekday, type DayKey } from '../lib/dates';
import { projectInk } from '../lib/colors';
import type { Project, Task } from '../lib/model';
import { moveInRush, RUSH_NEXT, RUSH_SPANS, rushDaysLeft, rushProjects, rushQueue } from '../lib/rush';
import { store } from '../store/store';
import { FollowToggle } from './Follow';
import { Checkbox, HandBox, NoteMark, PendingWho, TaskText } from './ink';
import { NewLine } from './NewLine';
import { ProjectIcon } from './ProjectIcon';
import { ui, useStore } from './state';

/** "Mi 23.12." */
export function rushDate(day: DayKey): string {
  const d = parseDay(day);
  return `${shortWeekday(day)} ${d.getDate()}.${d.getMonth() + 1}.`;
}

/** The boxes of all spurts going on, under today. */
export function RushBoxes(props: { today: DayKey }) {
  const snap = useStore();
  const rushes = rushProjects(snap);
  if (!rushes.length) return null;
  return (
    <div class="rush-boxes">
      {rushes.map((p) => <RushBox key={p.id} project={p} today={props.today} />)}
    </div>
  );
}

/** In a day: what was ticked in a spurt, one line for all of it; a tap folds the tasks out. */
export function RushDoneRow(props: { project: Project; count: number; children: () => ComponentChildren }) {
  const [open, setOpen] = useState(false);
  const p = props.project;
  return (
    <>
      <li class="dtask rush-done" onClick={() => setOpen(!open)}>
        <ProjectIcon project={p} class="margin-icon" />
        <span class="rush-done-box" aria-hidden="true"><Checkbox state="done" important={false} seed={`rushdone${p.id}`} label="" /></span>
        <span class="dtask-text">
          <TaskText text={p.name} />
          <span class="rush-done-n">· {props.count} erledigt</span>
        </span>
        <FollowToggle mark="triangle" count={props.count} open={open} seed={`rushdone${p.id}`} what={`Erledigtes aus ${p.name}`} showCount={false} onToggle={() => setOpen(!open)} />
      </li>
      {open && <li class="rush-fold"><ul>{props.children()}</ul></li>}
    </>
  );
}

function RushBox(props: { project: Project; today: DayKey }) {
  const snap = useStore();
  const p = props.project;
  const [all, setAll] = useState(false);
  // ticked just now: struck through for a moment, at the top, before it goes
  const [gone, setGone] = useState<Task[]>([]);
  useEffect(() => {
    if (!gone.length) return;
    const timer = setTimeout(() => setGone([]), 1600);
    return () => clearTimeout(timer);
  }, [gone]);
  const { queue, tops, waiting } = rushQueue(snap, p.id);
  const left = rushDaysLeft(p, props.today);
  const shown = all ? queue : queue.slice(0, 1 + RUSH_NEXT);
  const more = queue.length - shown.length;
  const topOf = (t: Task) => (tops.some((x) => x.id === t.id) ? t : tops.find((x) => x.id === t.parentId) ?? null);
  const tick = (t: Task) => {
    setGone((g) => [...g, t]);
    store.doneOn(t.id, props.today);
  };
  const openTask = (t: Task, e: MouseEvent) =>
    ui.set({ postIt: { kind: 'task', id: t.id, day: props.today, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } });

  const row = (t: Task, i: number) => {
    const top = topOf(t);
    const movable = i > 0 && top === t && tops.indexOf(t) > 0;
    const parent = t.parentId ? snap.tasks.find((x) => x.id === t.parentId) : undefined;
    return (
      <li key={t.id} class={`rush-row ${i === 0 ? 'now' : ''} ${t.parentId ? 'part' : ''}`} data-note={t.note ? t.id : undefined}>
        {i === 0 ? <span class="rush-label">jetzt</span> : i === 1 ? <span class="rush-label">danach</span> : <span class="rush-label" />}
        <Checkbox state="open" important={t.important} seed={`rush${t.id}`} label={`${t.text}: erledigt`} onClick={(e) => { e.stopPropagation(); tick(t); }} />
        <span class="rush-text" onClick={(e) => openTask(t, e)}>
          <TaskText text={t.text} fresh={store.isFresh(t.id)} />
          {parent && <span class="rush-of"> · für {parent.text}</span>}
          {t.note && <NoteMark />}
        </span>
        {movable && (
          <span class="rush-move">
            {all && tops.indexOf(t) > 1 && (
              <button type="button" class="rush-btn" aria-label={`${t.text}: ganz nach vorn`} onClick={() => store.rankTasks(moveInRush(tops, t.id, 'first'))}>⤒</button>
            )}
            <button type="button" class="rush-btn" aria-label={`${t.text}: einen Platz vor`} onClick={() => store.rankTasks(moveInRush(tops, t.id, 'up'))}>↑</button>
          </span>
        )}
      </li>
    );
  };

  return (
    <section class="rush" style={{ '--proj': projectInk(p.color) }} aria-label={`Endspurt ${p.name}`}>
      <HandBox
        seed={`rush${p.id}`}
        class="rush-box"
        title={
          <button type="button" class="rush-title" onClick={() => ui.set({ view: { kind: 'project', id: p.id } })}>
            <ProjectIcon project={p} size={20} />
            <span>Endspurt · {p.name}</span>
          </button>
        }
      >
        <ul class="rush-list">
          {gone.map((t) => (
            <li key={`gone${t.id}`} class="rush-row gone" aria-hidden="true">
              <span class="rush-label" />
              <Checkbox state="done" important={t.important} seed={`rush${t.id}`} label="" />
              <span class="rush-text"><TaskText text={t.text} /></span>
            </li>
          ))}
          {shown.map(row)}
        </ul>
        {more > 0 && (
          <button type="button" class="rush-more" onClick={() => setAll(true)}>und {more} weitere</button>
        )}
        {all && queue.length > 1 + RUSH_NEXT && (
          <button type="button" class="rush-more" onClick={() => setAll(false)}>nur die nächsten</button>
        )}
        {!queue.length && <p class="rush-empty">Alles erledigt.</p>}
        <NewLine placeholder="noch etwas dazu …" onEnter={(text) => store.addRushTask(p.id, text)} />
        <div class="rush-foot">
          {waiting.length > 0 && (
            <span class="rush-waiting">
              wartet: {waiting.map((t, i) => (
                <span key={t.id} class="rush-wait" onClick={(e) => openTask(t, e as unknown as MouseEvent)}>
                  {i > 0 && ', '}{t.text}{t.pending && <PendingWho who={t.pending.who} />}
                </span>
              ))}
            </span>
          )}
          {queue.length > 0 && left > 1 && <span class="rush-left">bis {rushDate(p.rush!.until)} · noch {left} Tage</span>}
          {queue.length > 0 && left === 1 && <span class="rush-left">bis heute · letzter Tag</span>}
          {queue.length > 0 && left < 1 && (
            <span class="rush-left over">
              Die Zeit bis {rushDate(p.rush!.until)} ist um.
              <button type="button" class="rush-chip" onClick={() => store.setRush(p.id, addDays(props.today, 2))}>3 Tage mehr</button>
            </span>
          )}
          {(!queue.length || left < 1) && (
            <button type="button" class="rush-chip" onClick={() => store.setRush(p.id, null)}>Endspurt beenden</button>
          )}
        </div>
      </HandBox>
    </section>
  );
}

/** On the project page and its slip: begin a spurt, move its end, end it. */
export function RushControl(props: { project: Project; today: DayKey }) {
  const p = props.project;
  const [choose, setChoose] = useState(false);
  if (p.doneAt != null) return null;
  const set = (until: DayKey | null) => { store.setRush(p.id, until); setChoose(false); };
  const chips = (
    <span class="rush-chips">
      {RUSH_SPANS.map((n) => (
        <button key={n} type="button" class="rush-chip" onClick={() => set(addDays(props.today, n - 1))}>
          {n === 7 ? '1 Woche' : n === 14 ? '2 Wochen' : `${n} Tage`}
        </button>
      ))}
      <label class="rush-chip rush-date">
        bis
        <input
          type="date"
          min={props.today}
          value={p.rush?.until ?? ''}
          aria-label="Endspurt bis"
          onChange={(e) => { const v = (e.target as HTMLInputElement).value; if (v && v >= props.today) set(v); }}
        />
      </label>
    </span>
  );
  if (!p.rush) {
    return (
      <div class="rush-control">
        {choose ? (
          <>
            <span class="rush-ask">Endspurt – wie lange?</span>
            {chips}
            <button type="button" class="rush-chip quiet" onClick={() => setChoose(false)}>×</button>
          </>
        ) : (
          <button type="button" class="rush-start" onClick={() => setChoose(true)}>⚡ Endspurt</button>
        )}
      </div>
    );
  }
  return (
    <div class="rush-control on">
      <span class="rush-on">⚡ Endspurt bis {rushDate(p.rush.until)}</span>
      {choose ? chips : <button type="button" class="rush-chip" onClick={() => setChoose(true)}>ändern</button>}
      <button type="button" class="rush-chip" onClick={() => set(null)}>beenden</button>
    </div>
  );
}
