// The beach chair ("Strandkorb"): where tasks take a break. Some tasks stand in
// the list for so long that they weigh on it; deleting them is wrong (they still
// have to be done), so they go on holiday instead: off the master list, the
// categories and the projects, until fetched back. No shame, just a break. On a
// Monday the note "für heute" asks about the one that has rested longest.

import { useRef } from 'preact/hooks';
import { categoryColor } from '../lib/colors';
import { parkedTasks } from '../lib/logic';
import type { Task } from '../lib/model';
import { store } from '../store/store';
import { useGridRows } from './gridRows';
import { ClipMark, hasClip, NoteMark, TaskText } from './ink';
import { Lead } from './Projects';
import { ui, useStore, useToday } from './state';
import { dayKey } from '../lib/dates';

/** A beach chair, drawn with a fine pen: the hood with its stripes, the wicker basket, the feet. */
export function BeachChairIcon(props: { size?: number }) {
  const z = props.size ?? 22;
  return (
    <svg class="icon beach-chair" width={z} height={z} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.6 12.4V7.6C4.6 4.6 7.6 2.8 12 2.8s7.4 1.8 7.4 4.8v4.8" />
      <path d="M7.1 12.3V8.6c0-1.9 2-3.1 4.9-3.1s4.9 1.2 4.9 3.1v3.7" />
      <path d="M9 3.4l.7 2.3M12 2.9v2.6M15 3.4l-.7 2.3" />
      <path d="M4.4 12.4h15.2v8.2H4.4z" />
      <path d="M4.5 15.2h15M4.5 17.9h15M8 12.6v7.9M12 12.6v7.9M16 12.6v7.9" opacity="0.55" />
      <path d="M5.4 20.6v1.2M18.6 20.6v1.2" />
    </svg>
  );
}

/** "seit gestern", "seit 3 Tagen", "seit 2 Wochen" */
function since(parked: number, today: string): string {
  const days = Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${dayKey(new Date(parked))}T12:00:00`)) / 86400000);
  if (days <= 0) return 'seit heute';
  if (days === 1) return 'seit gestern';
  if (days < 14) return `seit ${days} Tagen`;
  if (days < 60) return `seit ${Math.round(days / 7)} Wochen`;
  return `seit ${Math.round(days / 30)} Monaten`;
}

export function ParkedView() {
  const snap = useStore();
  const today = useToday();
  const tasks = parkedTasks(snap);
  const listRef = useRef<HTMLUListElement>(null);
  useGridRows(listRef);
  return (
    <div class="archive waiting parked">
      <header class="cat-head">
        <span class="hh-badge park-badge" aria-hidden="true"><BeachChairIcon size={34} /></span>
        <h1 class="cat-title arch-title"><span>Im Strandkorb</span></h1>
        <button type="button" class="ghost-btn close-x" aria-label="Zur Woche" onClick={() => ui.set({ view: { kind: 'week' } })}>✕</button>
      </header>
      <div class="arch-page paper" data-paper={snap.settings.paperMain} data-scroll>
        <p class="arch-count">
          Hier machen Aufgaben Pause. Sie sind nicht vergessen, nur gerade nicht dran – und kommen zurück in die Liste, wann du willst.
        </p>
        {tasks.length > 0 ? (
          <ul class="task-list parked-list" ref={listRef}>
            {tasks.map((t) => <ParkedRow key={t.id} task={t} today={today} />)}
          </ul>
        ) : (
          <p class="cat-hint">Der Strandkorb ist leer. Wird dir eine Aufgabe in der Liste zu schwer, im Post-it „⛱ in den Strandkorb“ antippen.</p>
        )}
      </div>
    </div>
  );
}

function ParkedRow(props: { task: Task; today: string }) {
  const t = props.task;
  const cat = store.category(t.categoryId);
  const color = cat ? categoryColor(cat.color) : null;
  return (
    <li
      class="row"
      data-note={t.note ? t.id : undefined}
      data-row={t.id}
      onClick={(e) => ui.set({ postIt: { kind: 'task', id: t.id, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } })}
    >
      <Lead dot={false} bang={t.important} project={store.project(t.projectId)} />
      <TaskText text={t.text} color={color?.ink} fresh={store.isFresh(t.id)} />
      {t.note && <NoteMark />}
      {hasClip(t) && <ClipMark />}
      <span class="arch-date">{since(t.parked!, props.today)}</span>
      <button
        type="button"
        class="chip park-back"
        onClick={(e) => { e.stopPropagation(); store.park([t.id], false); }}
        title="zurück in die Liste"
      >↩ zurück</button>
    </li>
  );
}

/** The quiet line at the foot of the master list: how many are in the beach chair; tapped, its page. */
export function ParkedLine() {
  const snap = useStore();
  const n = parkedTasks(snap).length;
  if (!n) return null;
  return (
    <button type="button" class="parked-line" onClick={() => ui.set({ view: { kind: 'parked' } })} title="Aufgaben, die gerade Pause machen">
      <BeachChairIcon size={20} />
      {n === 1 ? '1 im Strandkorb' : `${n} im Strandkorb`}
    </button>
  );
}
