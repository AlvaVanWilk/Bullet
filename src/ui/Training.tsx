// Training: a page with a box for each machine. In each box a line to write the
// weight, the repetitions (and sets) of today; under it every time before, newest
// first, as on a training card kept with pencil. Nothing is ever written over: a
// new time is a line of its own. What got better than the time before is green,
// the heaviest yet carries a little star; a small line shows the way the weight went.

import { useRef, useState } from 'preact/hooks';
import rough from 'roughjs';
import { addDays, dayNumber, parseDay, shortWeekday, type DayKey } from '../lib/dates';
import type { Exercise, Lift } from '../lib/model';
import { exercisesOf, historyOf, liftsOf, num, parseNum, type Better } from '../lib/training';
import { store } from '../store/store';
import { HandBox, seedOf } from './ink';
import { NewLine } from './NewLine';
import { ui, useStore, useToday } from './state';

const gen = rough.generator();
const rectOf = (el: EventTarget | null) => (el as HTMLElement).getBoundingClientRect();

/** A dumbbell, drawn like the other tab symbols (thin pen). */
export function DumbbellIcon(props: { size?: number }) {
  const z = props.size ?? 24;
  return (
    <svg class="icon dumbbell" width={z} height={z} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7.4 12.1c3-.2 6.1-.2 9.2 0" />
      <path d="M4.5 8.6c-.1 2.3-.1 4.6 0 6.9M7.3 6.7c-.2 3.6-.2 7.1 0 10.6M16.7 6.6c.2 3.6.2 7.2 0 10.8M19.5 8.5c.1 2.4.1 4.7 0 7" />
      <path d="M2.6 12c.6 0 1.2 0 1.9 0M19.5 12.1c.6 0 1.3 0 1.9-.1" />
    </svg>
  );
}

/** "Mo 7.12." */
function dayLabel(day: DayKey, today: DayKey): string {
  if (day === today) return 'heute';
  if (day === addDays(today, -1)) return 'gestern';
  const d = parseDay(day);
  return `${shortWeekday(day)} ${dayNumber(day)}.${d.getMonth() + 1}.`;
}

export function TrainingView() {
  const snap = useStore();
  const today = useToday();
  const list = exercisesOf(snap);
  return (
    <div class="catview training">
      <header class="cat-head">
        <span class="hh-badge tr-badge" aria-hidden="true"><DumbbellIcon size={34} /></span>
        <h1 class="cat-title"><span>Training</span></h1>
        <button type="button" class="ghost-btn close-x" aria-label="Zur Woche" onClick={() => ui.set({ view: { kind: 'week' } })}>✕</button>
      </header>
      <div class="cat-page paper tr-page" data-paper={snap.settings.paperMain} data-scroll>
        <div class="tr-add">
          <NewLine placeholder="Gerät oder Übung …" onEnter={(text) => store.addExercise(text)} />
        </div>
        {!list.length && (
          <p class="cat-hint">Schreib oben ein Gerät hin, zum Beispiel „Beinpresse“. Dann trägst du in seiner Box jedes Mal Gewicht und Wiederholungen ein. Was besser ist als beim letzten Mal, wird grün.</p>
        )}
        <div class="tr-grid">
          {list.map((e) => <MachineBox key={e.id} exercise={e} today={today} />)}
        </div>
      </div>
    </div>
  );
}

function MachineBox(props: { exercise: Exercise; today: DayKey }) {
  const snap = useStore();
  const e = props.exercise;
  const history = historyOf(snap, e.id);
  const last = history[0]?.lift;
  const unit = e.unit === 'stufe' ? 'Stufe' : 'kg';
  const [all, setAll] = useState(false);
  const shown = all ? history : history.slice(0, 6);
  return (
    <HandBox
      seed={`tr-${e.id}`}
      class="tr-box"
      title={(
        <button
          type="button"
          class="tr-name"
          onClick={(ev) => ui.set({ postIt: { kind: 'exercise', id: e.id, rect: rectOf(ev.currentTarget) } })}
          title="umbenennen, Einstellung, Einheit, löschen"
        >
          <span class={store.isFresh(e.id) ? 'ink-in' : ''}>{e.name}</span>
        </button>
      )}
    >
      {e.note && <p class="tr-setup">{e.note}</p>}
      <LiftLine exercise={e} last={last} today={props.today} />
      {history.length >= 2 && <WeightLine lifts={liftsOf(snap, e.id).slice(-14)} seed={e.id} />}
      {history.length > 0 && (
        <ul class="tr-history">
          {shown.map(({ lift, better }) => (
            <LiftRow key={lift.id} lift={lift} better={better} unit={unit} today={props.today} />
          ))}
        </ul>
      )}
      {history.length > 6 && (
        <button type="button" class="tr-more" onClick={() => setAll(!all)}>{all ? 'weniger' : `alle ${history.length}`}</button>
      )}
    </HandBox>
  );
}

/** The line to write today's time on: weight × repetitions × sets; "wie zuletzt" fills in the last ones. */
function LiftLine(props: { exercise: Exercise; last?: Lift; today: DayKey }) {
  const { last } = props;
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  const [sets, setSets] = useState('');
  const first = useRef<HTMLInputElement>(null);
  const unit = props.exercise.unit === 'stufe' ? 'Stufe' : 'kg';
  // left empty: what it was last time
  const w = weight.trim() ? parseNum(weight) : last?.weight ?? NaN;
  const r = reps.trim() ? parseNum(reps) : last?.reps ?? NaN;
  const s = sets.trim() ? parseNum(sets) : last?.sets ?? null;
  const ok = Number.isFinite(w) && w >= 0 && Number.isFinite(r) && r > 0;
  const save = () => {
    if (!ok) return;
    store.addLift(props.exercise.id, w, r, s != null && Number.isFinite(s) ? s : null, props.today);
    setWeight('');
    setReps('');
    setSets('');
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); save(); }
    if (e.key === 'Escape') { setWeight(''); setReps(''); setSets(''); (e.currentTarget as HTMLElement).blur(); }
  };
  const field = (value: string, set: (v: string) => void, placeholder: string, label: string, mode: 'decimal' | 'numeric', ref?: typeof first) => (
    <input
      ref={ref}
      class="tr-num"
      value={value}
      inputMode={mode}
      enterKeyHint="done"
      placeholder={placeholder}
      aria-label={label}
      onInput={(ev) => set((ev.target as HTMLInputElement).value.replace(/[^\d.,]/g, ''))}
      onKeyDown={key}
    />
  );
  return (
    <div class="tr-line">
      {field(weight, setWeight, last ? num(last.weight) : '0', `Gewicht in ${unit}`, 'decimal', first)}
      <span class="tr-unit">{unit} ×</span>
      {field(reps, setReps, last ? String(last.reps) : 'Wdh', 'Wiederholungen', 'numeric')}
      <span class="tr-unit">Wdh ×</span>
      {field(sets, setSets, last?.sets ? String(last.sets) : '–', 'Sätze', 'numeric')}
      <span class="tr-unit">Sätze</span>
      <button type="button" class="chip tr-save" disabled={!ok} onClick={save} title={last && !weight && !reps ? 'wie zuletzt eintragen' : 'eintragen'}>
        {last && !weight && !reps && !sets ? '= wie zuletzt' : 'eintragen'}
      </button>
    </div>
  );
}

/** One time: its day and numbers; what got better is green, the heaviest yet has a star. */
function LiftRow(props: { lift: Lift; better: Better; unit: string; today: DayKey }) {
  const { lift: l, better: b } = props;
  return (
    <li class={`tr-row ${b.any ? 'better' : ''} ${store.isFresh(l.id) ? 'ink-in' : ''}`}>
      <button type="button" class="tr-row-btn" onClick={(e) => ui.set({ postIt: { kind: 'lift', id: l.id, rect: rectOf(e.currentTarget) } })}>
        <span class="tr-day">{dayLabel(l.day, props.today)}</span>
        <span class={`tr-val ${b.weight ? 'up' : ''}`}>{num(l.weight)}</span>
        <span class="tr-unit">{props.unit} ×</span>
        <span class={`tr-val ${b.reps ? 'up' : ''}`}>{l.reps}</span>
        {l.sets ? <><span class="tr-unit">×</span><span class={`tr-val ${b.sets ? 'up' : ''}`}>{l.sets}</span></> : null}
        {b.best && <span class="tr-best" title="so schwer wie noch nie">★</span>}
      </button>
    </li>
  );
}

/** The way the weight went, as a little line drawn by hand (oldest left). */
function WeightLine(props: { lifts: Lift[]; seed: string }) {
  const W = 220;
  const H = 34;
  const ws = props.lifts.map((l) => l.weight);
  const lo = Math.min(...ws);
  const hi = Math.max(...ws);
  const pts: [number, number][] = ws.map((w, i) => [
    4 + (i / Math.max(1, ws.length - 1)) * (W - 8),
    hi === lo ? H / 2 : H - 4 - ((w - lo) / (hi - lo)) * (H - 8),
  ]);
  const drawn = gen.toPaths(gen.linearPath(pts, { roughness: 0.6, stroke: '#2b2b30', strokeWidth: 1.3, seed: seedOf(props.seed) }));
  const end = pts[pts.length - 1];
  return (
    <svg class="tr-graph" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {drawn.map((d, i) => <path key={i} d={d.d} />)}
      <circle cx={end[0]} cy={end[1]} r="2.6" />
    </svg>
  );
}

/** The note of a machine: its name, how it is set up, what its numbers mean; delete (with all its times). */
export function ExerciseNote(props: { id: string; close: () => void }) {
  useStore();
  const e = store.exercise(props.id);
  const [name, setName] = useState(e?.name ?? '');
  const [note, setNote] = useState(e?.note ?? '');
  const [sure, setSure] = useState(false);
  if (!e) return null;
  const save = () => store.updateExercise(e.id, { name, note });
  return (
    <div class="note exercise-note">
      <input
        class="note-text"
        value={name}
        onInput={(ev) => setName((ev.target as HTMLInputElement).value)}
        onBlur={save}
        onKeyDown={(ev) => { if (ev.key === 'Enter') { save(); props.close(); } }}
        aria-label="Name des Geräts"
      />
      <div class="note-label">Einstellung</div>
      <input
        class="note-text single"
        value={note}
        placeholder="z. B. Sitz 4, Lehne 2"
        onInput={(ev) => setNote((ev.target as HTMLInputElement).value)}
        onBlur={save}
        onKeyDown={(ev) => { if (ev.key === 'Enter') { save(); (ev.target as HTMLInputElement).blur(); } }}
        aria-label="Einstellung am Gerät"
      />
      <div class="note-label">Gewicht in</div>
      <div class="chips">
        <button type="button" class={`chip ${e.unit !== 'stufe' ? 'on' : ''}`} onClick={() => store.updateExercise(e.id, { unit: null })}>kg</button>
        <button type="button" class={`chip ${e.unit === 'stufe' ? 'on' : ''}`} onClick={() => store.updateExercise(e.id, { unit: 'stufe' })}>Stufe</button>
      </div>
      <div class="note-actions">
        <button type="button" class="note-btn save" onClick={() => { save(); props.close(); }}>speichern</button>
        <button
          type="button"
          class={`note-btn danger ${sure ? 'sure' : ''}`}
          onClick={() => { if (!sure) { setSure(true); return; } store.deleteExercise(e.id); props.close(); }}
        >{sure ? 'mit allen Einträgen löschen?' : 'löschen'}</button>
      </div>
    </div>
  );
}

/** The note of one time: put a typo right, or take it away. */
export function LiftNote(props: { id: string; close: () => void }) {
  useStore();
  const r = store.records.get(props.id);
  const l = r?.type === 'lift' && !r.deleted ? r : null;
  const [weight, setWeight] = useState(l ? num(l.weight) : '');
  const [reps, setReps] = useState(l ? String(l.reps) : '');
  const [sets, setSets] = useState(l?.sets ? String(l.sets) : '');
  const [day, setDay] = useState(l?.day ?? '');
  const [sure, setSure] = useState(false);
  if (!l) return null;
  const e = store.exercise(l.exerciseId);
  const save = () => {
    const w = parseNum(weight);
    const n = parseNum(reps);
    const s = parseNum(sets);
    store.updateLift(l.id, {
      ...(Number.isFinite(w) && w >= 0 ? { weight: Math.round(w * 100) / 100 } : {}),
      ...(Number.isFinite(n) && n > 0 ? { reps: Math.round(n) } : {}),
      sets: Number.isFinite(s) && s > 0 ? Math.round(s) : null,
      ...(/^\d{4}-\d{2}-\d{2}$/.test(day) ? { day } : {}),
    });
    props.close();
  };
  const input = (value: string, set: (v: string) => void, label: string, mode: 'decimal' | 'numeric') => (
    <input class="tr-num" value={value} inputMode={mode} aria-label={label} onInput={(ev) => set((ev.target as HTMLInputElement).value)} onKeyDown={(ev) => { if (ev.key === 'Enter') save(); }} />
  );
  return (
    <div class="note lift-note">
      <div class="note-title">{e?.name}</div>
      <div class="tr-line">
        {input(weight, setWeight, 'Gewicht', 'decimal')}
        <span class="tr-unit">{e?.unit === 'stufe' ? 'Stufe' : 'kg'} ×</span>
        {input(reps, setReps, 'Wiederholungen', 'numeric')}
        <span class="tr-unit">Wdh ×</span>
        {input(sets, setSets, 'Sätze', 'numeric')}
        <span class="tr-unit">Sätze</span>
      </div>
      <label class="note-row note-date">
        <span class="note-label">Tag</span>
        <input type="date" value={day} onChange={(ev) => setDay((ev.target as HTMLInputElement).value)} />
      </label>
      <div class="note-actions">
        <button type="button" class="note-btn save" onClick={save}>speichern</button>
        <button
          type="button"
          class={`note-btn danger ${sure ? 'sure' : ''}`}
          onClick={() => { if (!sure) { setSure(true); return; } store.deleteLift(l.id); props.close(); }}
        >{sure ? 'wirklich löschen?' : 'löschen'}</button>
      </div>
    </div>
  );
}
