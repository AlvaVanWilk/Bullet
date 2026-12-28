// Notes stuck next to what was tapped: a task (text, note, "!", deadline,
// category, project, photos, a transfer to make, follow-ups, delete), a
// category (name, colour), a project (name, icon, colour), something special,
// or an appointment from Google (to hide it). Appointments and specials also
// take the tasks that prepare them. The card of a project lies here, too.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CATEGORY_COLORS, categoryColor } from '../lib/colors';
import { eventStartDay } from '../google/events';
import { addDays, compareDays, parseDay, shortWeekday, timeLabel, weekdayName, type DayKey } from '../lib/dates';
import {
  carriedCount, carryHintDue, dayItems, deadlineShowsOn, entriesByTask, isOpenToday, isWaiting, liveCategories, pendingNames, prepRows, prepSuggestions, seriesKey,
  specialLinkKey,
} from '../lib/logic';
import type { CalEvent, Special, Task, TaskLink } from '../lib/model';
import { store } from '../store/store';
import { ui, useStore, useToday, useUi, type PostItTarget } from './state';
import { sinceLabel } from './Waiting';
import { forgetPhotosOf } from '../photos';
import { Hourglass } from './ink';
import { CategorySymbol, SYMBOLS } from './ProjectIcon';
import { FollowSection } from './Follow';
import { SubtaskSection } from './Subtasks';
import { PaySection } from './Pay';
import { PhotoStrip } from './Photos';
import { AreaNote, AreaSelect, ProjectCard, ProjectEditNote, ProjectSelect } from './Projects';
import { movePick, SuggestList } from './Suggest';
import { ChoreMinutesNote, ChoreNote, ChoresTodayNote } from './Household';
import { ThoughtNote, ThreadNote } from './Ideas';
import { longDay, ShareButton } from './Share';
import { startPicking } from './Select';
import { BeachChairIcon } from './Parked';
import { ExerciseNote, LiftNote, SetsNote } from './Training';

const WIDTH = 312;

export function PostItLayer() {
  const state = useUi();
  const target = state.postIt;
  const today = useToday();
  if (!target) return null;
  const close = () => ui.set({ postIt: null });
  return (
    // closes on letting go beside the note, while it still lies over the page: the tap never reaches
    // what is underneath (a box would be ticked, a row opened)
    <div class="postit-layer" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <EscCloses close={close} />
      <Placed
        key={`${target.kind}-${target.kind === 'event' ? target.event.id : target.kind === 'choreMinutes' ? target.weekday : target.kind === 'chore' ? `${target.id}-${target.part ?? ''}` : target.kind === 'day' ? target.day : target.id}`}
        target={target}
        variant={target.kind === 'project' ? 'pslip' : undefined}
      >
        {target.kind === 'task' && (store.task(target.id)?.smart === 'haushalt'
          ? <ChoresTodayNote day={target.day ?? today} entryId={target.entryId} close={close} />
          : <TaskNote target={target} close={close} />)}
        {target.kind === 'category' && <CategoryNote id={target.id} close={close} />}
        {target.kind === 'special' && <SpecialNote id={target.id} date={target.date} close={close} />}
        {target.kind === 'event' && <EventNote event={target.event} close={close} />}
        {target.kind === 'project' && <ProjectCard id={target.id} close={close} />}
        {target.kind === 'projectEdit' && <ProjectEditNote id={target.id} close={close} />}
        {target.kind === 'area' && <AreaNote id={target.id} close={close} />}
        {target.kind === 'chore' && <ChoreNote id={target.id} part={target.part} close={close} />}
        {target.kind === 'choreMinutes' && <ChoreMinutesNote weekday={target.weekday} close={close} />}
        {target.kind === 'thought' && <ThoughtNote id={target.id} close={close} />}
        {target.kind === 'thread' && <ThreadNote id={target.id} close={close} />}
        {target.kind === 'day' && <DayNote day={target.day} close={close} />}
        {target.kind === 'exercise' && <ExerciseNote id={target.id} close={close} />}
        {target.kind === 'lift' && <LiftNote id={target.id} close={close} />}
        {target.kind === 'sets' && <SetsNote id={target.id} close={close} />}
      </Placed>
    </div>
  );
}

/**
 * Carried on from day to day many times: the post-it asks, quietly, whether it should be smaller,
 * given away or let go (as one does in a paper journal when migrating). "passt so" puts it off.
 */
function CarryHint(props: { task: Task; today: DayKey; close: () => void }) {
  const snap = useStore();
  const [sure, setSure] = useState(false);
  const t = props.task;
  const carried = carriedCount(t, entriesByTask(snap.entries).get(t.id), props.today);
  if (!carryHintDue(t, carried) || store.giftLocked(t.id)) return null;
  const note = (e: Event) => (e.currentTarget as HTMLElement).closest('.note');
  return (
    <div class="carry-hint" role="note">
      <p>{carried}× mitgenommen. Vielleicht kleiner machen, abgeben – oder ist sie gar nicht mehr nötig?</p>
      <div class="chips">
        <button
          type="button"
          class="chip"
          onClick={(e) => {
            // the line for parts, opened and ready to write in
            const n = note(e);
            const open = [...(n?.querySelectorAll<HTMLButtonElement>('.pay-open') ?? [])].find((b) => b.textContent?.includes('Unteraufgabe'));
            open?.click();
            setTimeout(() => {
              const input = n?.querySelector<HTMLInputElement>('.sub-section .prep-new');
              input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
              input?.focus();
            }, 30);
          }}
        >in Teile zerlegen</button>
        <button
          type="button"
          class="chip"
          onClick={(e) => {
            const n = note(e);
            const ask = n?.querySelector<HTMLButtonElement>('.note-pending .note-bang');
            ask?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            if (ask?.getAttribute('aria-expanded') !== 'true') ask?.click();
          }}
        >abgeben</button>
        <button
          type="button"
          class={`chip ${sure ? 'sure danger' : ''}`}
          onClick={() => {
            if (!sure) { setSure(true); return; }
            void forgetPhotosOf(t.id);
            store.deleteTask(t.id);
            props.close();
          }}
        >{sure ? 'wirklich streichen?' : 'nicht mehr nötig'}</button>
        <button type="button" class="chip" onClick={() => { store.park([t.id], true); props.close(); }}>⛱ Pause im Strandkorb</button>
        <button type="button" class="chip ghost" onClick={() => store.updateTask(t.id, { carryOk: carried })}>passt so</button>
      </div>
    </div>
  );
}

/** A day, tapped on its name: what can be done with it as a whole (share it). */
function DayNote(props: { day: string; close: () => void }) {
  const snap = useStore();
  const today = useToday();
  const count = dayItems(snap, props.day, today).length;
  return (
    <div class="note day-note">
      <div class="note-title">{weekdayName(props.day)}, {longDay(props.day)}</div>
      <p class="note-hint">{count === 1 ? '1 Aufgabe' : `${count} Aufgaben`} an diesem Tag</p>
      <div class="note-actions">
        <ShareButton what={{ kind: 'day', day: props.day }} close={props.close} label="teilen" />
      </div>
    </div>
  );
}

/** Esc leaves a field of the note first (what was written stays), a second Esc closes the note. */
function EscCloses(props: { close: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && el.closest('.postit') && /^(TEXTAREA|INPUT|SELECT)$/.test(el.tagName)) {
        el.blur();
        return;
      }
      props.close();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return null;
}

/** Puts the note beside the tapped thing, inside the window. A variant looks different (the card of a project). */
function Placed(props: { target: PostItTarget; variant?: string; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width?: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const r = props.target.rect;
      const h = el.offsetHeight;
      const vw = innerWidth;
      const vh = innerHeight;
      if (props.variant === 'pslip') {
        // the slip of a project unfolds right under its line in the list, as wide as the list
        const width = Math.min(vw - 16, Math.max(250, r.width + 12));
        const left = Math.min(Math.max(8, r.left - 6), vw - width - 8);
        const top = Math.max(14, Math.min(r.bottom + 2, vh - h - 14));
        setPos({ left, top, width });
        return;
      }
      let left = r.right + 14;
      if (left + WIDTH > vw - 12) left = r.left - WIDTH - 14;
      if (left < 12) left = Math.min(vw - WIDTH - 12, Math.max(12, r.left + 24));
      const top = Math.min(Math.max(14, r.top - 24), vh - h - 14);
      setPos({ left, top: Math.max(14, top) });
    };
    place();
    // A note that grows (more tasks to prepare) moves up rather than out of the window.
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      class={`postit ${props.variant ?? ''} ${pos ? 'shown' : ''}`}
      data-scroll
      style={pos ? { left: `${pos.left}px`, top: `${pos.top}px`, width: pos.width ? `${pos.width}px` : undefined } : { left: '-9999px', top: '0px' }}
      role="dialog"
    >
      {props.children}
    </div>
  );
}

function TaskNote(props: { target: Extract<PostItTarget, { kind: 'task' }>; close: () => void }) {
  const snap = useStore();
  const today = useToday();
  const task = store.task(props.target.id);
  const [text, setText] = useState(task?.text ?? '');
  const [note, setNote] = useState(task?.note ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [askDay, setAskDay] = useState(false);
  const [moveDay, setMoveDay] = useState(false);
  const latest = useRef({ text, note });
  latest.current = { text, note };
  // what text and note said when they were last taken from the task or saved: only what was
  // changed here since is written back (an edit from another device meanwhile is not undone)
  const base = useRef({ text: task?.text ?? '', note: task?.note ?? '' });
  const flush = () => {
    saveTask(props.target.id, latest.current.text, latest.current.note, base.current);
    const t = store.task(props.target.id);
    if (t) base.current = { text: t.text, note: t.note ?? '' };
  };
  // Saving happens when the note goes away, by "speichern" or by tapping beside it; also when a
  // field is left and when the app goes into the background (iOS may close it there).
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      flush();
    };
  }, []);
  // changed elsewhere while open, and not touched here: show the new words
  useEffect(() => {
    if (!task) return;
    if (task.text !== base.current.text && latest.current.text === base.current.text) {
      base.current = { ...base.current, text: task.text };
      setText(task.text);
    }
    const n = task.note ?? '';
    if (n !== base.current.note && latest.current.note === base.current.note) {
      base.current = { ...base.current, note: n };
      setNote(n);
    }
  }, [task?.text, task?.note]);
  if (!task) return null;
  const cats = liveCategories(snap);
  const cat = cats.find((c) => c.id === task.categoryId);
  // a deadline open in today's page can be pushed on to tomorrow
  const deferrable = task.doneAt == null && deadlineShowsOn(task, today, today)
    && !isWaiting(task, new Map(snap.tasks.map((t) => [t.id, t])));
  const deferred = task.deferredOn === today;
  // "erledigt": what stands open today is done today; otherwise it asks for the day
  // (in a day the box is right there)
  const finishable = task.doneAt == null && !props.target.day;
  const openToday = isOpenToday(task, today, entriesByTask(snap.entries));
  // in a package that runs: no beach chair, no deleting for two hours
  const locked = task.doneAt == null && store.giftLocked(task.id);
  const finish = (day: DayKey) => {
    store.doneOn(task.id, day);
    props.close();
  };

  return (
    <div class="note">
      <textarea
        maxLength={6000}
        class="note-text"
        value={text}
        rows={2}
        onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        onBlur={flush}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }
        }}
        aria-label="Aufgabe"
      />
      {task.parentId && store.task(task.parentId) && (
        <div class="note-for">
          Teil von: {store.task(task.parentId)!.text}
          <button type="button" class="note-for-x" onClick={() => store.setParent(task.id, null)} aria-label="Nicht mehr Teil davon" title="nicht mehr Teil davon">×</button>
        </div>
      )}
      {task.link && (
        <div class="note-for">
          für: {task.link.title} · {shortDate(task.link.day)}
          <button type="button" class="note-for-x" onClick={() => store.unlinkTask(task.id)} aria-label="Vom Termin lösen" title="vom Termin lösen">×</button>
        </div>
      )}

      <textarea
        maxLength={6000}
        class="note-memo"
        value={note}
        onBlur={flush}
        rows={Math.min(6, Math.max(2, note.split('\n').length + 1))}
        placeholder="Notiz …"
        onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)}
        // Enter ends the note, Shift+Enter starts a new line
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }
        }}
        aria-label="Notiz"
      />

      <CarryHint task={task} today={today} close={props.close} />

      <div class="note-row">
        <button
          type="button"
          class={`note-bang ${task.important ? 'on' : ''}`}
          aria-pressed={task.important}
          onClick={() => store.updateTask(task.id, { important: !task.important })}
        >
          <span class="bang">!</span> {task.important ? 'wichtig' : 'als wichtig markieren'}
        </button>
      </div>
      {deferrable && (
        <div class="note-row">
          <button
            type="button"
            class={`note-bang note-defer ${deferred ? 'on' : ''}`}
            aria-pressed={deferred}
            onClick={() => store.setDeferred(task.id, !deferred, today)}
          >
            <span class="defer-mark">&gt;</span> {deferred ? 'auf morgen geschoben' : 'auf morgen schieben'}
          </button>
        </div>
      )}

      {task.doneAt == null && !task.smart && (
        <div class="note-row note-today">
          {openToday ? (
            <span class="note-bang on today-mark">• steht heute</span>
          ) : (
            <button type="button" class="note-bang" onClick={() => store.addEntry(task.id, today)} title="in den heutigen Tag schreiben (wie hineinziehen)">→ in heute</button>
          )}
          {locked ? (
            <span class="note-bang gift-lock" title="steckte im Päckchen: zwei Stunden bleibt sie, wo sie ist">🎁 aus dem Päckchen</span>
          ) : <button
            type="button"
            class={`note-bang park ${task.parked ? 'on' : ''}`}
            onClick={() => { store.park([task.id], !task.parked); if (!task.parked) props.close(); }}
            title={task.parked ? 'zurück in die Liste' : 'eine Pause machen lassen: raus aus der Liste, bis du sie zurückholst'}
          >
            <BeachChairIcon size={18} />
            {task.parked ? 'zurück in die Liste' : 'in den Strandkorb'}
          </button>}
        </div>
      )}
      {task.parked && <p class="note-hint park-hint">Macht gerade Pause im Strandkorb.{task.deadline ? ' Ihre Deadline gilt trotzdem.' : ''}</p>}
      {task.doneAt == null && <PendingRow task={task} today={today} />}

      <label class="note-row note-date">
        <span class="note-label">Deadline</span>
        <input
          type="date"
          value={task.deadline ?? ''}
          onChange={(e) => {
            const v = (e.target as HTMLInputElement).value;
            store.updateTask(task.id, { deadline: v || null });
          }}
        />
        {task.deadline && (
          <button type="button" class="note-clear" onClick={() => store.updateTask(task.id, { deadline: null })} aria-label="Deadline entfernen">×</button>
        )}
      </label>

      {/* category, project and area: each a menu of those there are */}
      <div class="note-selects">
        <label class="note-select">
          <span class="note-label">Kategorie</span>
          <span class="select-mark cat-mark" style={{ '--dot': cat ? categoryColor(cat.color).marker : 'transparent' }} aria-hidden="true" />
          <select
            value={cat?.id ?? ''}
            style={{ color: cat ? categoryColor(cat.color).ink : undefined }}
            // a part of a task takes its task's category: given one of its own, it stands on its own
            onChange={(e) => store.updateTask(task.id, { categoryId: (e.target as HTMLSelectElement).value || null, ...(task.parentId ? { parentId: null } : {}) })}
          >
            <option value="">ohne</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <ProjectSelect task={task} />
        <AreaSelect task={task} />
      </div>

      <div class="note-extras">
        <PhotoStrip task={task} />
        <PaySection task={task} />
        <SubtaskSection task={task} today={today} />
        <FollowSection task={task} />
      </div>

      {/* done, but really on another day */}
      {task.doneAt != null && task.doneDay && !task.smart && (
        <div class="note-row note-done-day">
          <span class="note-bang">✓ erledigt {task.doneDay === today ? 'heute' : `am ${shortDate(task.doneDay)}`}</span>
          <button type="button" class="link quiet" aria-expanded={moveDay} onClick={() => setMoveDay(!moveDay)}>anderer Tag …</button>
        </div>
      )}
      {moveDay && task.doneDay && (
        <DonePicker today={today} current={task.doneDay} onPick={(day) => { store.changeDoneDay(task.id, day); props.close(); }} />
      )}
      {askDay && <DonePicker today={today} onPick={finish} />}
      {props.target.entryId && props.target.day === today && task.doneAt == null && (
        <button
          type="button"
          class="link quiet note-out"
          onClick={() => { store.removeEntry(props.target.entryId!); props.close(); }}
        >aus heute nehmen</button>
      )}

      <div class="note-actions">
        <button type="button" class="note-btn save" onClick={props.close}>speichern</button>
        {finishable && (
          <button
            type="button"
            class={`note-btn ${askDay ? 'on' : ''}`}
            aria-expanded={openToday ? undefined : askDay}
            onClick={() => (openToday ? finish(today) : setAskDay(!askDay))}
          >erledigt</button>
        )}
        {task.doneAt != null && !props.target.day && (
          // (in a day, its box does this)
          <button type="button" class="note-btn" onClick={() => store.setDone(task.id, false)}>wieder offen</button>
        )}
        {!locked && <button
          type="button"
          class={`note-btn danger ${confirmDelete ? 'sure' : ''}`}
          onClick={() => {
            if (!confirmDelete) { setConfirmDelete(true); return; }
            void forgetPhotosOf(task.id);
            store.deleteTask(task.id);
            props.close();
          }}
        >{confirmDelete ? 'wirklich löschen?' : 'löschen'}</button>}
        <button
          type="button"
          class="note-btn icon-btn share-open"
          aria-label="teilen"
          title="teilen"
          onClick={() => { props.close(); ui.set({ share: { kind: 'task', id: task.id } }); }}
        >
          <ShareIcon />
        </button>
        {!task.smart && (
          <button
            type="button"
            class="note-btn icon-btn pick-open"
            aria-label="mehrere auswählen, mit dieser"
            title="mehrere auswählen (mit dieser): löschen, verschieben …"
            onClick={() => { props.close(); startPicking(task.id); }}
          >
            <svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true">
              <rect x="3" y="4" width="15" height="13" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2.4" />
              <path d="M6.5 10.5 L9 13 L14 7.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

/** The usual sign for sharing, drawn by hand: a box with an arrow going up out of it. */
export function ShareIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.2 9.6H6.4c-.9 0-1.4.5-1.4 1.4v8.1c0 .9.5 1.4 1.4 1.4h11.2c.9 0 1.4-.5 1.4-1.4V11c0-.9-.5-1.4-1.4-1.4h-1.8" />
      <path d="M12 3.4v11.3M8.6 6.6 12 3.3l3.4 3.3" />
    </svg>
  );
}

/**
 * "Wartet auf …": the task lies with someone else for now (whom: chips of
 * those given something before, or written). Set, it shows since when, and
 * "×" takes it back.
 */
function PendingRow(props: { task: Task; today: DayKey }) {
  const snap = useStore();
  const t = props.task;
  const [asking, setAsking] = useState(false);
  const [who, setWho] = useState('');
  if (t.pending) {
    return (
      <div class="note-row note-pending on">
        <span class="note-bang on"><Hourglass /> wartet auf {t.pending.who}</span>
        <span class="note-since">{sinceLabel(t.pending.since, props.today)}</span>
        <button type="button" class="note-clear" onClick={() => store.setPending([t.id], null)} aria-label="wartet nicht mehr" title="wartet nicht mehr">×</button>
      </div>
    );
  }
  const set = (name: string) => {
    if (!name.trim()) return;
    store.setPending([t.id], name);
    setAsking(false);
    setWho('');
  };
  return (
    <div class="note-row note-pending">
      <button type="button" class="note-bang" aria-expanded={asking} onClick={() => setAsking(!asking)}>
        <Hourglass /> wartet auf …
      </button>
      {asking && (
        <WhoPicker names={pendingNames(snap)} who={who} setWho={setWho} onPick={set} />
      )}
    </div>
  );
}

/** Whom (or what) a task waits for: one given something before, or a new name. */
export function WhoPicker(props: {
  names: string[]; who: string; setWho: (v: string) => void; onPick: (name: string) => void; first?: string; selected?: string;
}) {
  const names = props.first && !props.names.some((n) => n.toLowerCase() === props.first!.toLowerCase())
    ? [props.first, ...props.names]
    : props.names;
  return (
    <div class="who-picker">
      {names.length > 0 && (
        <div class="who-names">
          {names.slice(0, 6).map((n) => (
            <button
              key={n}
              type="button"
              class={`chip ${props.selected?.trim().toLowerCase() === n.toLowerCase() ? 'on' : ''}`}
              onClick={() => props.onPick(n)}
            >{n}</button>
          ))}
        </div>
      )}
      <input
        class="who-input"
        value={props.who}
        placeholder="auf wen oder was? (z. B. Antwort von Lena)"
        enterKeyHint="done"
        onInput={(e) => props.setWho((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') props.onPick(props.who);
          if (e.key === 'Escape') props.setWho('');
        }}
      />
    </div>
  );
}

/** On which day a task was done that stands in no day (today, the six days before, or earlier). */
function DonePicker(props: { today: DayKey; /** the day it says now */ current?: DayKey; onPick: (day: DayKey) => void }) {
  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(props.today, -n));
  const label = (day: DayKey, i: number) => (i === 0 ? 'heute' : i === 1 ? 'gestern' : `${shortWeekday(day)} ${parseDay(day).getDate()}.`);
  return (
    <div class="note-when">
      <span class="note-label">Wann erledigt?</span>
      <div class="note-when-days">
        {days.map((day, i) => (
          <button key={day} type="button" class={`chip ${day === props.current ? 'on' : ''}`} onClick={() => props.onPick(day)}>{label(day, i)}</button>
        ))}
      </div>
      <label class="note-when-older">
        <span>früher:</span>
        <input
          type="date"
          max={addDays(props.today, -7)}
          value={props.current && compareDays(props.current, addDays(props.today, -7)) <= 0 ? props.current : ''}
          onChange={(e) => {
            const v = (e.target as HTMLInputElement).value;
            if (v && compareDays(v, props.today) <= 0) props.onPick(v);
          }}
        />
      </label>
    </div>
  );
}

function saveTask(id: string, text: string, note: string, base: { text: string; note: string }) {
  const t = store.task(id);
  if (!t) return;
  const patch: { text?: string; note?: string } = {};
  const clean = text.trim();
  if (clean && text !== base.text && clean !== t.text) patch.text = clean;
  const memo = note.trim();
  if (note !== base.note && memo !== (t.note ?? '')) patch.note = memo;
  if (Object.keys(patch).length) store.updateTask(id, patch);
}

/** An appointment from Google: it can be hidden here, the event itself stays. */
function EventNote(props: { event: CalEvent; close: () => void }) {
  const ev = props.event;
  const when = eventWhen(ev);
  return (
    <div class="note">
      <div class="note-event">{ev.title}</div>
      <div class="note-label">{when}</div>
      <PrepList link={{ key: ev.id, title: ev.title, day: eventStartDay(ev) }} />
      <p class="note-hint">Ausblenden zeigt den Termin in Bullet nicht mehr an. Im Google-Kalender bleibt er, wie er ist.</p>
      <div class="note-actions">
        <button
          type="button"
          class="note-btn"
          onClick={() => { store.hideEvent(ev.id, ev.title, when); props.close(); }}
        >ausblenden</button>
        {ev.seriesId && (
          <button
            type="button"
            class="note-btn"
            onClick={() => { store.hideEvent(seriesKey(ev)!, ev.title, 'alle Wiederholungen'); props.close(); }}
          >alle Wiederholungen ausblenden</button>
        )}
      </div>
    </div>
  );
}

function eventWhen(ev: CalEvent): string {
  const date = shortDate(eventStartDay(ev));
  return ev.allDay ? `${date} ganztags` : `${date} ${timeLabel(new Date(ev.start))}–${timeLabel(new Date(ev.end))}`;
}

/** "Di 13.10." */
function shortDate(day: DayKey): string {
  const d = parseDay(day);
  return `${shortWeekday(day)} ${d.getDate()}.${d.getMonth() + 1}.`;
}

/**
 * What has to be done before an appointment. Each line becomes an ordinary task
 * in the master list, with the appointment's day as its deadline. While typing,
 * matching tasks that already exist are offered; picking one adds it instead.
 */
function PrepList(props: { link: TaskLink }) {
  const snap = useStore();
  const today = useToday();
  const [text, setText] = useState('');
  const [pick, setPick] = useState(-1);
  const latest = useRef(text);
  latest.current = text;
  const add = (value: string) => store.addTask(value, null, { deadline: props.link.day, link: props.link });
  // As everywhere on the post-its, what was written counts when the note goes away.
  useEffect(() => () => { add(latest.current); }, []);
  const rows = prepRows(snap, props.link.key);
  const found = prepSuggestions(snap, props.link.key, text, Date.now());
  const done = () => { setText(''); setPick(-1); };
  const take = (t: Task) => { store.linkTask(t.id, props.link); done(); };
  const submit = () => {
    if (pick >= 0 && found[pick]) take(found[pick]);
    else if (add(text)) done();
  };
  // Once the day is over there is nothing left to prepare (a new task would be overdue at once).
  const over = compareDays(props.link.day, today) < 0;
  if (over && !rows.length) return null;

  return (
    <div class="prep">
      <div class="note-label">Vorbereiten</div>
      {rows.length > 0 && (
        <ul class="prep-list">
          {rows.map(({ task: t, depth, waiting }) => (
            <li
              key={t.id}
              class={`${t.doneAt != null ? 'done' : ''} ${waiting ? 'waiting' : ''} ${depth ? 'after' : ''}`}
              style={{ '--depth': depth }}
              onClick={(e) => ui.set({ postIt: { kind: 'task', id: t.id, rect: (e.currentTarget as HTMLElement).getBoundingClientRect() } })}
            >
              {t.important && <span class="bang">!</span>}
              <span class="prep-text">{t.text}</span>
            </li>
          ))}
        </ul>
      )}
      {!over && (
        <input
          class="prep-new"
          value={text}
          placeholder={rows.length ? 'noch etwas …' : 'Was ist vorher zu tun?'}
          enterKeyHint="enter"
          autoComplete="off"
          onInput={(e) => { setText((e.target as HTMLInputElement).value); setPick(-1); }}
          onKeyDown={(e) => {
            if (movePick(e, found.length, setPick)) return;
            if (e.key === 'Escape') { done(); (e.currentTarget as HTMLInputElement).blur(); return; }
            if (e.key !== 'Enter' || e.isComposing) return;
            e.preventDefault();
            submit();
          }}
          aria-label="Aufgabe zum Vorbereiten"
        />
      )}
      {!over && (
        <SuggestList
          text={text}
          found={found}
          pick={pick}
          head="schon da – antippen zum Dazunehmen:"
          onNew={() => { if (add(text)) done(); }}
          onTake={take}
        />
      )}
    </div>
  );
}

function CategoryNote(props: { id: string; close: () => void }) {
  useStore();
  const cat = store.category(props.id);
  const [name, setName] = useState(cat?.name ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const latest = useRef(name);
  latest.current = name;
  useEffect(() => () => {
    const c = store.category(props.id);
    const clean = latest.current.trim();
    if (c && clean && clean !== c.name) store.updateCategory(c.id, { name: clean });
  }, []);
  if (!cat) return null;
  const save = () => {
    const clean = name.trim();
    if (clean && clean !== cat.name) store.updateCategory(cat.id, { name: clean });
  };
  return (
    <div class="note">
      <input
        class="note-text single"
        value={name}
        onInput={(e) => setName((e.target as HTMLInputElement).value)}
        onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') { save(); (e.target as HTMLInputElement).blur(); } }}
        aria-label="Name der Kategorie"
      />
      <div class="note-label">Farbe</div>
      <div class="palette">
        {CATEGORY_COLORS.map((c) => (
          <button
            key={c.key}
            type="button"
            class={`swatch ${cat.color === c.key ? 'on' : ''}`}
            style={{ '--blob': c.marker }}
            aria-label={c.name}
            onClick={() => store.updateCategory(cat.id, { color: c.key })}
          />
        ))}
      </div>
      <div class="note-label">Symbol</div>
      <div class="icon-picker cat-symbols" role="radiogroup" aria-label="Symbol">
        <div class="icon-grid">
          <button
            type="button"
            class={`icon-opt no-symbol ${!cat.icon ? 'on' : ''}`}
            role="radio"
            aria-checked={!cat.icon}
            onClick={() => store.updateCategory(cat.id, { icon: null })}
          >ohne</button>
          {SYMBOLS.map((sym) => (
            <button
              key={sym.key}
              type="button"
              class={`icon-opt ${cat.icon === sym.key ? 'on' : ''}`}
              role="radio"
              aria-checked={cat.icon === sym.key}
              aria-label={sym.label}
              title={sym.label}
              onClick={() => store.updateCategory(cat.id, { icon: sym.key })}
            >
              <CategorySymbol icon={sym.key} seed={cat.id} size={22} />
            </button>
          ))}
        </div>
      </div>
      <div class="note-actions">
        <button
          type="button"
          class="note-btn"
          onClick={() => { ui.set({ view: { kind: 'category', id: cat.id }, postIt: null }); }}
        >öffnen</button>
        <button
          type="button"
          class={`note-btn danger ${confirmDelete ? 'sure' : ''}`}
          onClick={() => {
            if (!confirmDelete) { setConfirmDelete(true); return; }
            const view = ui.get().view;
            store.deleteCategory(cat.id);
            if (view.kind === 'category' && view.id === cat.id) ui.set({ view: { kind: 'week' } });
            props.close();
          }}
        >{confirmDelete ? 'löschen? Aufgaben bleiben' : 'löschen'}</button>
        <ShareButton what={{ kind: 'category', id: cat.id }} close={props.close} />
      </div>
    </div>
  );
}

function SpecialNote(props: { id: string | null; date?: string; close: () => void }) {
  useStore();
  const today = useToday();
  const existing = props.id ? (store.records.get(props.id) as Special | undefined) : undefined;
  const [text, setText] = useState(existing?.text ?? '');
  const [date, setDate] = useState(existing?.date ?? props.date ?? today);
  const [yearly, setYearly] = useState(existing?.yearly ?? false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = () => {
    if (!text.trim() || !date) return false;
    if (existing) store.updateSpecial(existing.id, { text: text.trim(), date, yearly });
    else store.addSpecial(text, date, yearly);
    return true;
  };

  return (
    <div class="note">
      <div class="note-label">Besonderes</div>
      <input
        class="note-text single"
        value={text}
        placeholder="z. B. Geburtstag Lisa"
        onInput={(e) => setText((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && save()) props.close(); }}
        aria-label="Was ist besonders?"
      />
      <label class="note-row note-date">
        <span class="note-label">Tag</span>
        <input type="date" value={date} onChange={(e) => setDate((e.target as HTMLInputElement).value)} />
      </label>
      <label class="note-row note-check">
        <input type="checkbox" checked={yearly} onChange={(e) => setYearly((e.target as HTMLInputElement).checked)} />
        <span>jedes Jahr</span>
      </label>
      {existing && <PrepList link={specialLink(existing, props.date ?? existing.date)} />}
      <div class="note-actions">
        <button type="button" class="note-btn" onClick={() => { if (save()) props.close(); }}>
          {existing ? 'speichern' : 'eintragen'}
        </button>
        {existing && (
          <button
            type="button"
            class={`note-btn danger ${confirmDelete ? 'sure' : ''}`}
            onClick={() => {
              if (!confirmDelete) { setConfirmDelete(true); return; }
              store.deleteSpecial(existing.id);
              props.close();
            }}
          >{confirmDelete ? 'wirklich löschen?' : 'löschen'}</button>
        )}
      </div>
    </div>
  );
}

/** A yearly special is prepared anew each year, so the link names the day it falls on. */
function specialLink(sp: Special, day: DayKey): TaskLink {
  return { key: specialLinkKey(sp.id, day), title: sp.text, day };
}
