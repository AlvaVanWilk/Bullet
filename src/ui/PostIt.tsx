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
  carriedCount, carryHintDue, dayItems, deadlineShowsOn, entriesByTask, isOpenToday, isWaiting, liveCategories, movedOccurrence, pendingNames, prepRows, prepSuggestions, seriesKey,
  specialLinkKey,
} from '../lib/logic';
import type { CalEvent, Special, Task, TaskLink } from '../lib/model';
import { store } from '../store/store';
import { ui, useEsc, useStore, useToday, useUi, type PostItTarget } from './state';
import { sinceLabel } from './Waiting';
import { deleteTask } from '../photos';
import { atOnce, beforeHiding, DatePick, TextArea, useField, useFocusFirst, useLine, writeLines } from './fields';
import { Hourglass } from './ink';
import { CategorySymbol, SYMBOLS } from './ProjectIcon';
import { FollowSection } from './Follow';
import { isPart, SubtaskSection } from './Subtasks';
import { PaySection } from './Pay';
import { PhotoStrip } from './Photos';
import { AreaNote, AreaSelect, ProjectCard, ProjectEditNote, ProjectSelect } from './Projects';
import { NoteLine } from './Suggest';
import { ChoreMinutesNote, ChoreNote, ChoresTodayNote } from './Household';
import { ThoughtNote, ThreadNote } from './Ideas';
import { longDay, ShareButton } from './Share';
import { startPicking } from './Select';
import { BeachChairIcon } from './Parked';
import { ExerciseNote, LiftNote, SetsNote } from './Training';

const WIDTH = 312;

export function PostItLayer() {
  useStore();
  const target = useUi().postIt;
  const today = useToday();
  // a finger (or the mouse) went down beside the note, since it is there
  const beside = useRef(false);
  useLayoutEffect(() => { beside.current = false; }, [target]);
  const close = () => ui.set({ postIt: null });
  // Esc leaves a field of the note first (what was written stays), a second one closes it
  useEsc(close, !!target);
  if (!target) return null;
  // what it is about was deleted meanwhile (on another device)
  if ('id' in target && target.id && !live(target.id)) {
    queueMicrotask(close);
    return null;
  }
  return (
    // closes on letting go beside the note, while it still lies over the page: the tap never reaches
    // what is underneath (a box would be ticked, a row opened). Only by a tap that also began here:
    // the one that opened the note may end on this layer, and so may one that marks text in a field.
    <div
      class="postit-layer"
      onPointerDown={(e) => { beside.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && beside.current) close(); }}
    >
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

function live(id: string): boolean {
  const r = store.records.get(id);
  return !!r && !r.deleted;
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
  // opens another part of the note, ready to write in (within the tap: so the iPad shows its keyboard)
  const go = (e: Event, opener: string, part: string) => {
    const note = (e.currentTarget as HTMLElement).closest('.note')!;
    if (!note.querySelector(part)) note.querySelector<HTMLButtonElement>(opener)?.click();
    const field = note.querySelector<HTMLElement>(`${part} input`);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  return (
    <div class="carry-hint" role="note">
      <p>{carried}× mitgenommen. Vielleicht kleiner machen, abgeben – oder ist sie gar nicht mehr nötig?</p>
      <div class="chips">
        {/* (a part has no parts of its own) */}
        {!isPart(t) && <button type="button" class="chip" onClick={(e) => go(e, '.sub-open', '.sub-section')}>in Teile zerlegen</button>}
        <button type="button" class="chip" onClick={(e) => go(e, '.note-pending .note-bang', '.who-picker')}>abgeben</button>
        <button
          type="button"
          class={`chip ${sure ? 'sure danger' : ''}`}
          onClick={() => {
            if (!sure) { setSure(true); return; }
            deleteTask(t.id);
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
    // A note that grows (more tasks to prepare) moves up rather than out of the window; a
    // window turned or made smaller keeps it inside.
    const watch = new ResizeObserver(place);
    watch.observe(el);
    addEventListener('resize', place);
    return () => { watch.disconnect(); removeEventListener('resize', place); };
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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [askDay, setAskDay] = useState(false);
  const [moveDay, setMoveDay] = useState(false);
  const write = (patch: Partial<Task>) => store.updateTask(props.target.id, patch);
  // Saving happens when the note goes away, by "speichern" or by tapping beside it, and when a field is left.
  const text = useField(task?.text ?? '', (t) => (t.trim() ? write({ text: t }) : false));
  const note = useField(task?.note ?? '', (t) => write({ note: t.trim() }));
  // (Safari sets today as soon as the empty field is opened: the deadline counts when it is left)
  const deadline = useField(task?.deadline ?? '', (day) => write({ deadline: day || null }));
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
    // (a part still on its line belongs to what is asked about then)
    writeLines(`parts|${task.id}`);
    store.doneOn(task.id, day);
    props.close();
  };

  return (
    <div class="note">
      <TextArea class="note-text" rows={2} maxLength={6000} enterEnds {...text.on} aria-label="Aufgabe" />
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

      <TextArea class="note-memo" rows={2} maxLength={6000} enterEnds {...note.on} placeholder="Notiz …" aria-label="Notiz" />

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
      {task.parked && <p class="note-hint park-hint">Macht gerade Pause im Strandkorb.{task.deadline ? ' Die Deadline gilt weiter.' : ''}</p>}
      {task.doneAt == null && <PendingRow task={task} today={today} />}

      <label class="note-row note-date">
        <span class="note-label">Deadline</span>
        <input type="date" {...deadline.on} />
        {deadline.text && (
          <button type="button" class="note-clear" onClick={() => { deadline.set(''); deadline.flush(); }} aria-label="Deadline entfernen">×</button>
        )}
      </label>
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
            deleteTask(task.id);
            props.close();
          }}
        >{confirmDelete ? 'wirklich löschen?' : 'löschen'}</button>}
        <span class="note-tools">
          <ShareButton what={{ kind: 'task', id: task.id }} close={props.close} />
          {!task.smart && (
            <button
              type="button"
              class="note-btn icon-btn"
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
        </span>
      </div>
    </div>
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
  // as everywhere on the post-its, a name written counts when the note goes away
  const name = useLine(`who|${t.id}`, (who) => store.setPending([t.id], who));
  if (t.pending) {
    return (
      <div class="note-row note-pending on">
        <span class="note-bang on"><Hourglass /> wartet auf {t.pending.who}</span>
        <span class="note-since">{sinceLabel(t.pending.since, props.today)}</span>
        <button type="button" class="note-clear" onClick={() => store.setPending([t.id], null)} aria-label="wartet nicht mehr" title="wartet nicht mehr">×</button>
      </div>
    );
  }
  const pick = (who: string) => {
    name.set(who);
    if (name.submit()) setAsking(false);
  };
  const open = asking || !!name.text;
  return (
    <div class="note-row note-pending">
      <button
        type="button"
        class="note-bang"
        aria-expanded={open}
        onClick={() => atOnce(() => { name.set(''); setAsking(!open); })}
      >
        <Hourglass /> wartet auf …
      </button>
      {open && (
        <WhoPicker names={pendingNames(snap)} who={name.text} setWho={name.set} onPick={pick} autoFocus />
      )}
    </div>
  );
}

/** Whom (or what) a task waits for: one given something before, or a new name. */
export function WhoPicker(props: {
  names: string[]; who: string; setWho: (v: string) => void; onPick: (name: string) => void; first?: string; selected?: string;
  /** opened on purpose: with no names to tap, the keyboard comes right away */
  autoFocus?: boolean;
}) {
  const names = props.first && !props.names.some((n) => n.toLowerCase() === props.first!.toLowerCase())
    ? [props.first, ...props.names]
    : props.names;
  const input = useFocusFirst<HTMLInputElement>(!!props.autoFocus && !names.length);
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
        ref={input}
        class="who-input"
        value={props.who}
        placeholder="auf wen oder was? (z. B. Antwort von Lena)"
        enterKeyHint="done"
        onInput={(e) => props.setWho(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.isComposing) props.onPick(props.who);
          // (and leaves the field, see useEsc)
          if (e.key === 'Escape') props.setWho('');
        }}
      />
    </div>
  );
}

/** On which day a task was done that stands in no day (today, the six days before, or earlier). */
function DonePicker(props: { today: DayKey; /** the day it says now */ current?: DayKey; onPick: (day: DayKey) => void }) {
  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(props.today, -n));
  // (the first one counts: closing the note brings no second one)
  const said = useRef(false);
  const pick = (day: DayKey) => {
    if (said.current) return;
    said.current = true;
    props.onPick(day);
  };
  const label = (day: DayKey, i: number) => (i === 0 ? 'heute' : i === 1 ? 'gestern' : `${shortWeekday(day)} ${parseDay(day).getDate()}.`);
  return (
    <div class="note-when">
      <span class="note-label">Wann erledigt?</span>
      <div class="note-when-days">
        {days.map((day, i) => (
          <button key={day} type="button" class={`chip ${day === props.current ? 'on' : ''}`} onClick={() => pick(day)}>{label(day, i)}</button>
        ))}
      </div>
      <DatePick
        class="note-when-older"
        label="früher:"
        name="früher erledigt, am"
        max={props.today}
        value={props.current && compareDays(props.current, addDays(props.today, -7)) <= 0 ? props.current : null}
        onPick={pick}
      />
    </div>
  );
}

/** An appointment from Google: it can be hidden here, the event itself stays. */
function EventNote(props: { event: CalEvent; close: () => void }) {
  const ev = props.event;
  const when = eventWhen(ev);
  return (
    <div class="note">
      <div class="note-event">{ev.title}</div>
      <div class="note-label">{when}</div>
      <PrepList line={ev.id} link={() => ({ key: ev.id, title: ev.title, day: eventStartDay(ev) })} />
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
function PrepList(props: { line: string; /** as it is when asked (its day may be moved on the same note) */ link: () => TaskLink }) {
  const snap = useStore();
  const today = useToday();
  const link = props.link();
  const rows = prepRows(snap, link.key);
  // Once the day is over there is nothing left to prepare (a new task would be overdue at once).
  const over = compareDays(link.day, today) < 0;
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
        <NoteLine
          line={`prep|${props.line}`}
          placeholder={rows.length ? 'noch etwas …' : 'Was ist vorher zu tun?'}
          label="Aufgabe zum Vorbereiten"
          head="in der Liste – antippen zum Dazunehmen:"
          find={(text) => prepSuggestions(snap, link.key, text, Date.now())}
          onAdd={(text) => {
            const to = props.link();
            store.addTask(text, null, { deadline: to.day, link: to });
          }}
          onTake={(t) => store.linkTask(t.id, props.link())}
        />
      )}
    </div>
  );
}

function CategoryNote(props: { id: string; close: () => void }) {
  useStore();
  const cat = store.category(props.id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const name = useField(cat?.name ?? '', (n) => (n.trim() ? store.updateCategory(props.id, { name: n.trim() }) : false));
  if (!cat) return null;
  return (
    <div class="note">
      <input
        class="note-text single"
        {...name.on}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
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
  // (a new one has no record yet; written down when the app went into the background, it has)
  const [id, setId] = useState(props.id);
  const existing = id ? (store.records.get(id) as Special | undefined) : undefined;
  const [now, set] = useState({ text: existing?.text ?? '', date: existing?.date ?? props.date ?? today, yearly: existing?.yearly ?? false });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  // As everywhere on the post-its, what was written counts when the note goes away; only what was
  // changed here is written (not over what came from another device meanwhile).
  const said = useRef({ id, now, before: now }).current;
  said.now = now;
  // The occurrence of a yearly one that was tapped is what its tasks prepare; when the special is
  // moved (here or elsewhere), it goes along as they do.
  const tapped = useRef({ of: existing?.date, day: props.date ?? existing?.date ?? today }).current;
  const link = (): TaskLink => {
    const sp = store.records.get(said.id!) as Special;
    if (sp.date !== tapped.of) {
      tapped.day = tapped.of ? movedOccurrence(tapped.day, sp, today) : sp.date;
      tapped.of = sp.date;
    }
    return { key: specialLinkKey(sp.id, tapped.day), title: sp.text, day: tapped.day };
  };
  const save = () => {
    const { text, date, yearly } = said.now;
    const { before } = said;
    said.before = said.now;
    if (!said.id) {
      if (text.trim()) said.id = store.addSpecial(text.trim(), date || props.date || today, yearly)?.id ?? null;
      return;
    }
    const patch: Partial<Pick<Special, 'text' | 'date' | 'yearly'>> = {};
    if (text.trim() && text !== before.text) patch.text = text.trim();
    if (date && date !== before.date) patch.date = date;
    if (yearly !== before.yearly) patch.yearly = yearly;
    if (Object.keys(patch).length) store.updateSpecial(said.id, patch);
  };
  useEffect(() => {
    const stop = beforeHiding(() => { save(); setId(said.id); });
    return () => { stop(); save(); };
  }, []);
  const finish = () => { if (now.text.trim() || existing) props.close(); else field.current?.focus(); };

  return (
    <div class="note">
      <div class="note-label">Besonderes</div>
      <input
        ref={field}
        class="note-text single"
        value={now.text}
        placeholder="z. B. Geburtstag Lisa"
        onInput={(e) => set({ ...now, text: e.currentTarget.value })}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) finish(); }}
        aria-label="Was ist besonders?"
      />
      <label class="note-row note-date">
        <span class="note-label">Tag</span>
        <input type="date" value={now.date} onChange={(e) => set({ ...now, date: e.currentTarget.value })} />
      </label>
      <label class="note-row note-check">
        <input type="checkbox" checked={now.yearly} onChange={(e) => set({ ...now, yearly: e.currentTarget.checked })} />
        <span>jedes Jahr</span>
      </label>
      {existing && <PrepList line={existing.id} link={link} />}
      <div class="note-actions">
        <button type="button" class="note-btn save" onClick={finish}>{existing ? 'speichern' : 'eintragen'}</button>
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
