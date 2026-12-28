// Subtasks wherever their task stands: in a day under it (each with its own
// box; a triangle folds them away), in the master list folded out by a
// triangle (to drag one into today), and on the post-it of the task (tick,
// open, write a new one).

import type { ComponentChild } from 'preact';
import { useState } from 'preact/hooks';
import { categoryColor } from '../lib/colors';
import type { DayKey } from '../lib/dates';
import { entriesByTask, isOpenToday, openSubtasks, type DayItem, type DayPart } from '../lib/logic';
import type { Task } from '../lib/model';
import { store } from '../store/store';
import { clickSuppressed, startDrag } from './drag';
import { atOnce } from './fields';
import { Checkbox, ClipMark, hasClip, NoteMark, PendingWho, TaskText } from './ink';
import { Lead } from './Projects';
import { observable, ui, useObservable, useStore } from './state';
import { NoteLine } from './Suggest';

const openNote = (id: string, el: HTMLElement, day?: DayKey) =>
  ui.set({ postIt: { kind: 'task', id, day, rect: el.getBoundingClientRect() } });

/**
 * Which tasks in the days have their subtasks folded away (`day|taskId`), and
 * which was folded out a moment ago. Only while Bullet is open, never saved:
 * at first everything stands open.
 */
const dayFolds = observable<{ folded: Set<string>; opened: string | null }>({ folded: new Set(), opened: null });
let openedTimer = 0;

export function useDayFolds() {
  return useObservable(dayFolds);
}

export function setDayFold(key: string, open: boolean) {
  const folded = new Set(dayFolds.get().folded);
  if (open === !folded.has(key)) return;
  if (open) folded.delete(key);
  else folded.add(key);
  dayFolds.set({ folded, opened: open ? key : null });
  // the rows fold out once, not every time they are drawn again
  clearTimeout(openedTimer);
  if (open) openedTimer = window.setTimeout(() => dayFolds.set({ opened: null }), 400);
}

/**
 * Under a task in a day: its subtasks still open (today), and those done on
 * this day (`subs`) – each with a box of its own. One written into the day
 * itself (`placed`) stands among them as the row of the day (`render`), in its order.
 */
export function SubtaskDayRows(props: {
  parts: DayPart[];
  day: DayKey;
  render: (item: DayItem, unfold: boolean) => ComponentChild;
  /** folded out just now: the rows come out from under the task */
  unfold?: boolean;
}) {
  return (
    <>
      {props.parts.map(({ task: t, state, item }) => {
        if (item) return props.render(item, !!props.unfold);
        return (
          <li key={t.id} class={`dtask sub st-${state} ${props.unfold ? 'unfold' : ''}`} data-item={t.id} data-note={t.note ? t.id : undefined}
 data-row={t.smart ? undefined : t.id}>
            <Checkbox
              state={state}
              important={t.important}
              seed={`sub-${t.id}`}
              label={state === 'done' ? 'wieder offen' : 'erledigt'}
              onClick={(e) => { e.stopPropagation(); store.toggleDone(t.id, props.day); }}
            />
            <span class="dtask-text" onClick={(e) => { if (!clickSuppressed()) openNote(t.id, e.currentTarget as HTMLElement, props.day); }}>
              <TaskText text={t.text} />
              {state === 'pending' && t.pending && <PendingWho who={t.pending.who} />}
              {t.note && <NoteMark />}
              {hasClip(t) && <ClipMark />}
            </span>
          </li>
        );
      })}
    </>
  );
}

/** In the master list, folded out under their task: the open subtasks, to drag one into today. */
export function SubtaskListRows(props: { parentId: string; colorMode: 'text' | 'marker'; today: DayKey }) {
  const snap = useStore();
  const index = entriesByTask(snap.entries);
  return (
    <>
      {openSubtasks(snap, props.parentId).map((t) => {
        const cat = store.category(t.categoryId);
        const color = cat ? categoryColor(cat.color) : null;
        return (
          <li
            key={t.id}
            class={`row sub ${t.pending ? 'pending' : ''}`}
            data-note={t.note ? t.id : undefined}
            data-row={t.smart ? undefined : t.id}
            onPointerDown={(e) => startDrag(e, e.currentTarget as HTMLElement, { taskId: t.id, text: t.text, from: 'master', color: color?.ink })}
            onClick={(e) => { if (!clickSuppressed()) openNote(t.id, e.currentTarget as HTMLElement); }}
          >
            <Lead dot={isOpenToday(t, props.today, index)} bang={t.important} pending={!!t.pending} />
            <TaskText
              text={t.text}
              color={color && props.colorMode === 'text' ? color.ink : undefined}
              marker={color && props.colorMode === 'marker' ? color.marker : null}
              fresh={store.isFresh(t.id)}
            />
            {t.pending && <PendingWho who={t.pending.who} />}
            {t.note && <NoteMark />}
            {hasClip(t) && <ClipMark />}
          </li>
        );
      })}
    </>
  );
}

/**
 * On the post-it of a task: its subtasks, each with a small box
 * (ticked, it is done today) and its name (opens its own post-it); below a
 * line for a new one.
 */
export function SubtaskSection(props: { task: Task; today: DayKey }) {
  const snap = useStore();
  const task = props.task;
  const [open, setOpen] = useState(false);
  // a part of another task has no parts of its own (a link to a deleted task does not count)
  if (isPart(task)) return null;
  const subs = snap.tasks
    .filter((t) => !t.deleted && t.parentId === task.id)
    .sort((a, b) => Number(a.doneAt != null) - Number(b.doneAt != null) || a.createdAt - b.createdAt);
  if (!open && !subs.length) {
    return <button type="button" class="pay-open sub-open" onClick={() => atOnce(() => setOpen(true))}>☰ Unteraufgabe</button>;
  }
  return (
    <div class="sub-section">
      <div class="note-label">Unteraufgaben</div>
      <ul class="sub-list">
        {subs.map((t) => {
          const done = t.doneAt != null;
          return (
            <li key={t.id} class={done ? 'done' : ''}>
              <Checkbox
                state={done ? 'done' : t.pending ? 'pending' : 'open'}
                important={t.important}
                seed={`subn-${t.id}`}
                label={done ? 'wieder offen' : 'erledigt'}
                onClick={() => store.setDone(t.id, !done, props.today)}
              />
              <button type="button" class="follow-name" onClick={(e) => openNote(t.id, e.currentTarget as HTMLElement)}>
                {t.text}
                {t.pending && !done && <small class="sub-who"> · {t.pending.who}</small>}
              </button>
            </li>
          );
        })}
      </ul>
      <NoteLine
        line={`parts|${task.id}`}
        autoFocus={open}
        placeholder="neue Unteraufgabe …"
        label="neue Unteraufgabe"
        onAdd={(text) => {
          // the task as it is now (its project or category may have changed since the note opened)
          const p = store.task(task.id);
          if (p) store.addTask(text, p.categoryId, { projectId: p.projectId ?? null, areaId: p.areaId ?? null, parentId: p.id });
        }}
      />
    </div>
  );
}

/** Whether it is a part of another task (one level only: it has none itself). */
export const isPart = (task: Task) => !!task.parentId && !!store.task(task.parentId);

