// Training: a page like a table kept in a notebook, one line per machine (its
// drawing, its name, the last time, when; what rests is faint with a red dot,
// what is due again has a green marker), and a small box with what was done
// today. A machine tapped opens its own page (like a project): its drawing on a
// blot, "heute machen" to write a time, the way the weight went, every time
// before. Nothing is ever written over: a new time is a record of its own. What
// got better than the time before is green, the heaviest yet has a drawn star.

import { useEffect, useRef, useState } from 'preact/hooks';
import rough from 'roughjs';
import { addDays, dayNumber, parseDay, shortWeekday, type DayKey } from '../lib/dates';
import type { Exercise, Lift } from '../lib/model';
import { exercisesOf, historyOf, liftsOf, MUSCLES, num, parseNum, restOfExercise, type Better, type Rest } from '../lib/training';
import { store } from '../store/store';
import { DoodleMark } from './Ideas';
import { HandBox, seedOf } from './ink';
import { guessIcon, MachineIcon, MACHINES } from './machineIcons';
import { NewLine } from './NewLine';
import { ui, useStore, useToday } from './state';

const gen = rough.generator();
const rectOf = (el: EventTarget | null) => (el as HTMLElement).getBoundingClientRect();
const unitOf = (e: Exercise | undefined) => (e?.unit === 'stufe' ? 'Stufe' : 'kg');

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

/** "heute", "gestern", "Mo 7.12." */
function dayLabel(day: DayKey, today: DayKey): string {
  if (day === today) return 'heute';
  if (day === addDays(today, -1)) return 'gestern';
  const d = parseDay(day);
  return `${shortWeekday(day)} ${dayNumber(day)}.${d.getMonth() + 1}.`;
}

/** How a machine stands: resting (so many days), due again, or free. */
function restLabel(r: Rest): string {
  if (r.state === 'rest') return r.daysLeft === 1 ? 'ruht noch 1 Tag' : `ruht noch ${r.daysLeft} Tage`;
  if (r.state === 'due') return 'wieder dran';
  return '';
}

/** A time written small: 70 kg × 10 × 3, the better numbers green, a drawn star for the heaviest yet. */
function Numbers(props: { lift: Lift; better: Better; unit: string; seed: string }) {
  const { lift: l, better: b } = props;
  return (
    <span class="tr-nums">
      <span class={`tr-val ${b.weight ? 'up' : ''}`}>{num(l.weight)}</span>
      <span class="tr-unit">{props.unit} ×</span>
      <span class={`tr-val ${b.reps ? 'up' : ''}`}>{l.reps}</span>
      {l.sets ? <><span class="tr-unit">×</span><span class={`tr-val ${b.sets ? 'up' : ''}`}>{l.sets}</span></> : null}
      {b.best && <span class="tr-star" title="so schwer wie noch nie"><DoodleMark doodle="star" seed={`best-${props.seed}`} size={18} /></span>}
    </span>
  );
}

// --- the page of all machines -----------------------------------------------------------------

export function TrainingView() {
  const snap = useStore();
  const today = useToday();
  const list = exercisesOf(snap);
  const open = (id: string, entry = false) => ui.set({ view: { kind: 'exercise', id, entry } });
  const todays = list.flatMap((e) => historyOf(snap, e.id).filter((h) => h.lift.day === today).map((h) => ({ e, ...h })));
  // the muscle groups that rest, and for how long still
  const resting = new Map<string, number>();
  for (const e of list) {
    const r = restOfExercise(snap, e, today);
    if (r.state !== 'rest') continue;
    for (const m of e.muscles ?? []) resting.set(m, Math.max(resting.get(m) ?? 0, r.daysLeft));
  }
  return (
    <div class="catview training">
      <header class="cat-head">
        <span class="hh-badge tr-badge" aria-hidden="true"><DumbbellIcon size={34} /></span>
        <h1 class="cat-title"><span>Training</span></h1>
        <button type="button" class="ghost-btn close-x" aria-label="Zur Woche" onClick={() => ui.set({ view: { kind: 'week' } })}>✕</button>
      </header>
      <div class="cat-page paper tr-page" data-paper={snap.settings.paperMain} data-scroll>
        <div class="tr-spread">
          <HandBox seed="training-geraete" class="hh-box tr-machines" title="Geräte">
            {list.length > 0 && (
              <table class="tr-table">
                <thead>
                  <tr><th class="tr-icon-col" /><th>Gerät</th><th>zuletzt</th><th>wann</th><th class="tr-go-col" /></tr>
                </thead>
                <tbody>
                  {list.map((e) => {
                    const h = historyOf(snap, e.id)[0];
                    const r = restOfExercise(snap, e, today);
                    return (
                      <tr key={e.id} class={`st-${r.state}`}>
                        <td class="tr-icon-col">
                          <button type="button" class="tr-cell" onClick={() => open(e.id)} aria-label={`${e.name} öffnen`}>
                            <MachineIcon icon={e.icon} size={30} seed={e.id} />
                          </button>
                        </td>
                        <td>
                          <button type="button" class="tr-cell tr-name" onClick={() => open(e.id)}>
                            <span class={`tr-name-text ${store.isFresh(e.id) ? 'ink-in' : ''}`}>{e.name}</span>
                            {restLabel(r) && <small class="tr-rest">{restLabel(r)}</small>}
                          </button>
                        </td>
                        <td>
                          <button type="button" class="tr-cell" onClick={() => open(e.id)}>
                            {h ? <Numbers lift={h.lift} better={h.better} unit={unitOf(e)} seed={h.lift.id} /> : <span class="tr-none">noch nie</span>}
                          </button>
                        </td>
                        <td><button type="button" class="tr-cell tr-when" onClick={() => open(e.id)}>{h ? dayLabel(h.lift.day, today) : ''}</button></td>
                        <td class="tr-go-col">
                          <button type="button" class="tr-go" onClick={() => open(e.id, true)} title="heute machen: eintragen" aria-label={`${e.name}: heute eintragen`}>+</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {!list.length && (
              <p class="hh-hint">Schreib ein Gerät hin, zum Beispiel „Beinpresse“. Antippen öffnet seine Seite: dort trägst du ein und siehst den Verlauf. Was besser ist als beim letzten Mal, wird grün.</p>
            )}
            <NewLine placeholder="Gerät oder Übung …" onEnter={(text) => store.addExercise(text, guessIcon(text))} />
          </HandBox>
          <HandBox seed="training-heute" class="hh-box tr-today" title="Heute">
            {todays.length ? (
              <ul class="tr-today-list">
                {todays.map(({ e, lift, better }) => (
                  <li key={lift.id}>
                    <button type="button" class="tr-cell" onClick={() => open(e.id)}>
                      <MachineIcon icon={e.icon} size={22} seed={e.id} />
                      <span class="tr-today-name">{e.name}</span>
                      <Numbers lift={lift} better={better} unit={unitOf(e)} seed={lift.id} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p class="hh-hint">Noch nichts eingetragen. Mit „+“ in der Tabelle geht’s los.</p>}
            {resting.size > 0 && (
              <p class="tr-resting">
                ruht noch:{' '}
                {[...resting].map(([m, d], i) => (
                  <span key={m}>{i > 0 && ', '}{MUSCLES.find((x) => x.key === m)?.label} ({d === 1 ? '1 Tag' : `${d} Tage`})</span>
                ))}
              </p>
            )}
          </HandBox>
        </div>
      </div>
    </div>
  );
}

// --- the page of one machine ------------------------------------------------------------------

export function ExercisePage(props: { id: string; entry: boolean }) {
  const snap = useStore();
  const today = useToday();
  const e = store.exercise(props.id);
  const [writing, setWriting] = useState(props.entry);
  if (!e) {
    return (
      <div class="catview training">
        <header class="cat-head"><h1 class="cat-title"><span>Gerät gelöscht</span></h1>
          <button type="button" class="ghost-btn close-x" aria-label="Zum Training" onClick={() => ui.set({ view: { kind: 'training' } })}>✕</button>
        </header>
      </div>
    );
  }
  const history = historyOf(snap, e.id);
  const last = history[0]?.lift;
  const r = restOfExercise(snap, e, today);
  const muscles = (e.muscles ?? []).map((m) => MUSCLES.find((x) => x.key === m)?.label).filter(Boolean);
  const edit = (ev: Event) => ui.set({ postIt: { kind: 'exercise', id: e.id, rect: rectOf(ev.currentTarget) } });
  return (
    <div class={`catview training machine st-${r.state}`}>
      <header class="cat-head tr-head">
        <button type="button" class="tr-blot" onClick={edit} aria-label="Bild, Name, Einstellung ändern">
          <svg class="tr-blot-shape" viewBox="0 0 120 100" aria-hidden="true"><path d={blot(e.id)} /></svg>
          <MachineIcon icon={e.icon} size={78} seed={e.id} class="big" />
        </button>
        <div class="tr-head-text">
          <h1 class="cat-title"><button type="button" class="tr-title" onClick={edit}>{e.name}</button></h1>
          <p class="tr-sub">
            {e.note && <span>{e.note}</span>}
            {muscles.length > 0 && <span>{muscles.join(' · ')}</span>}
            {restLabel(r) && <span class={`tr-rest-tag ${r.state}`}>{restLabel(r)}</span>}
          </p>
        </div>
        <button type="button" class="ghost-btn tr-back" onClick={() => ui.set({ view: { kind: 'training' } })} aria-label="Zurück zum Training">‹ Training</button>
      </header>
      <div class="cat-page paper tr-page" data-paper={snap.settings.paperMain} data-scroll>
        {writing ? (
          <LiftLine exercise={e} last={last} today={today} onDone={() => setWriting(false)} />
        ) : (
          <button type="button" class="note-btn save tr-do" onClick={() => setWriting(true)}>＋ heute machen</button>
        )}
        {history.length >= 2 && <WeightLine lifts={liftsOf(snap, e.id).slice(-30)} seed={e.id} unit={unitOf(e)} />}
        {history.length > 0 ? (
          <table class="tr-history">
            <thead><tr><th>Tag</th><th>{unitOf(e)}</th><th>Wdh</th><th>Sätze</th><th /></tr></thead>
            <tbody>
              {history.map(({ lift: l, better: b }) => (
                <tr key={l.id} class={`${b.any ? 'better' : ''} ${store.isFresh(l.id) ? 'ink-in' : ''}`} onClick={(ev) => ui.set({ postIt: { kind: 'lift', id: l.id, rect: rectOf(ev.currentTarget) } })}>
                  <td class="tr-day">{dayLabel(l.day, today)}</td>
                  <td><span class={`tr-val ${b.weight ? 'up' : ''}`}>{num(l.weight)}</span></td>
                  <td><span class={`tr-val ${b.reps ? 'up' : ''}`}>{l.reps}</span></td>
                  <td><span class={`tr-val ${b.sets ? 'up' : ''}`}>{l.sets ?? ''}</span></td>
                  <td>{b.best && <span class="tr-star" title="so schwer wie noch nie"><DoodleMark doodle="star" seed={`best-${l.id}`} size={18} /></span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p class="hh-hint">Noch kein Eintrag. „heute machen“ antippen und Gewicht und Wiederholungen hinschreiben.</p>}
      </div>
    </div>
  );
}

/** A blot of colour under the drawing of a machine, its own shape (from its id). */
function blot(id: string): string {
  const s = seedOf(id);
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = 36 + Math.sin(s * 0.7 + i * 2.1) * 6;
    pts.push([60 + Math.cos(a) * r * 1.25, 50 + Math.sin(a) * r]);
  }
  // a smooth closed line through the middles between the points
  const mid = (i: number): [number, number] => {
    const p = pts[i % pts.length];
    const q = pts[(i + 1) % pts.length];
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  };
  let d = `M${mid(0).map((v) => v.toFixed(1)).join(' ')}`;
  for (let i = 1; i <= pts.length; i++) {
    const c = pts[i % pts.length];
    d += ` Q${c[0].toFixed(1)} ${c[1].toFixed(1)} ${mid(i).map((v) => v.toFixed(1)).join(' ')}`;
  }
  return `${d} Z`;
}

/** The line to write today's time on: weight (± for help, below zero) × repetitions × sets; empty = as last time. */
function LiftLine(props: { exercise: Exercise; last?: Lift; today: DayKey; onDone: () => void }) {
  const { last } = props;
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  const [sets, setSets] = useState('');
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus({ preventScroll: true }); }, []);
  const unit = unitOf(props.exercise);
  const w = weight.trim() && weight.trim() !== '−' && weight.trim() !== '-' ? parseNum(weight) : last?.weight ?? NaN;
  const r = reps.trim() ? parseNum(reps) : last?.reps ?? NaN;
  const s = sets.trim() ? parseNum(sets) : last?.sets ?? null;
  const ok = Number.isFinite(w) && Number.isFinite(r) && r > 0;
  const save = () => {
    if (!ok) return;
    store.addLift(props.exercise.id, w, r, s != null && Number.isFinite(s) ? s : null, props.today);
    props.onDone();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); save(); }
    if (e.key === 'Escape') props.onDone();
  };
  // help (below zero): the sign turned, on whatever is written or was last time
  const flip = () => {
    const base = weight.trim() ? weight.trim() : last ? num(last.weight) : '';
    setWeight(base.startsWith('−') || base.startsWith('-') ? base.slice(1) : `−${base}`);
    first.current?.focus();
  };
  const field = (value: string, set: (v: string) => void, placeholder: string, label: string, ref?: typeof first, signed = false) => (
    <input
      ref={ref}
      class="tr-num"
      value={value}
      inputMode="decimal"
      enterKeyHint="done"
      placeholder={placeholder}
      aria-label={label}
      onInput={(ev) => set((ev.target as HTMLInputElement).value.replace(signed ? /[^\d.,\-−]/g : /[^\d.,]/g, ''))}
      onKeyDown={key}
    />
  );
  return (
    <div class="tr-line tr-entry">
      <button type="button" class="chip tr-sign" onClick={flip} title="Gegengewicht (Unterstützung): unter null" aria-label="Vorzeichen umdrehen">±</button>
      {field(weight, setWeight, last ? num(last.weight) : '0', `Gewicht in ${unit}`, first, true)}
      <span class="tr-unit">{unit} ×</span>
      {field(reps, setReps, last ? String(last.reps) : 'Wdh', 'Wiederholungen')}
      <span class="tr-unit">Wdh ×</span>
      {field(sets, setSets, last?.sets ? String(last.sets) : '–', 'Sätze')}
      <span class="tr-unit">Sätze</span>
      <button type="button" class="note-btn save tr-save" disabled={!ok} onClick={save}>
        {last && !weight && !reps && !sets ? '= wie zuletzt' : 'eintragen'}
      </button>
      <button type="button" class="note-btn" onClick={props.onDone}>abbrechen</button>
    </div>
  );
}

/** The way the weight went, drawn by hand (oldest left); a green dot where it got better. */
function WeightLine(props: { lifts: Lift[]; seed: string; unit: string }) {
  const W = 560;
  const H = 120;
  const ws = props.lifts.map((l) => l.weight);
  const lo = Math.min(...ws);
  const hi = Math.max(...ws);
  const pts: [number, number][] = ws.map((w, i) => [
    20 + (i / Math.max(1, ws.length - 1)) * (W - 40),
    hi === lo ? H / 2 : H - 16 - ((w - lo) / (hi - lo)) * (H - 36),
  ]);
  const drawn = gen.toPaths(gen.curve(pts, { roughness: 0.5, stroke: '#2b2b30', strokeWidth: 1.5, seed: seedOf(props.seed) }));
  return (
    <svg class="tr-graph" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {drawn.map((d, i) => <path key={i} d={d.d} />)}
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i > 0 && ws[i] > Math.max(...ws.slice(0, i)) ? 4 : 2.6} class={i > 0 && ws[i] > ws[i - 1] ? 'up' : ''} />
      ))}
      <text x={4} y={H - 16 + 5} class="tr-graph-label">{num(lo)}</text>
      {hi !== lo && <text x={4} y={20 + 5} class="tr-graph-label">{num(hi)} {props.unit}</text>}
    </svg>
  );
}

/** The note of a machine: name, setup, unit, muscles, its drawing; delete (with all its times). */
export function ExerciseNote(props: { id: string; close: () => void }) {
  useStore();
  const e = store.exercise(props.id);
  const [name, setName] = useState(e?.name ?? '');
  const [note, setNote] = useState(e?.note ?? '');
  const [sure, setSure] = useState(false);
  if (!e) return null;
  const save = () => store.updateExercise(e.id, { name, note });
  const muscles = e.muscles ?? [];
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
      <div class="note-label">Muskeln <small>(für die Ruhezeit)</small></div>
      <div class="chips">
        {MUSCLES.map((m) => (
          <button
            key={m.key}
            type="button"
            class={`chip ${muscles.includes(m.key) ? 'on' : ''}`}
            onClick={() => store.updateExercise(e.id, { muscles: muscles.includes(m.key) ? muscles.filter((x) => x !== m.key) : [...muscles, m.key] })}
          >{m.label}</button>
        ))}
      </div>
      <div class="note-label">Gewicht in</div>
      <div class="chips">
        <button type="button" class={`chip ${e.unit !== 'stufe' ? 'on' : ''}`} onClick={() => store.updateExercise(e.id, { unit: null })}>kg</button>
        <button type="button" class={`chip ${e.unit === 'stufe' ? 'on' : ''}`} onClick={() => store.updateExercise(e.id, { unit: 'stufe' })}>Stufe</button>
      </div>
      <div class="note-label">Bild</div>
      <div class="tr-icon-pick">
        {MACHINES.map((m) => (
          <button key={m.key} type="button" class={`tr-icon-opt ${e.icon === m.key ? 'on' : ''}`} onClick={() => store.updateExercise(e.id, { icon: m.key })} title={m.label} aria-label={m.label}>
            <MachineIcon icon={m.key} size={34} seed={`pick-${m.key}`} />
          </button>
        ))}
      </div>
      <div class="note-actions">
        <button type="button" class="note-btn save" onClick={() => { save(); props.close(); }}>speichern</button>
        <button
          type="button"
          class={`note-btn danger ${sure ? 'sure' : ''}`}
          onClick={() => {
            if (!sure) { setSure(true); return; }
            store.deleteExercise(e.id);
            props.close();
            ui.set({ view: { kind: 'training' } });
          }}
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
      ...(Number.isFinite(w) ? { weight: Math.round(w * 100) / 100 } : {}),
      ...(Number.isFinite(n) && n > 0 ? { reps: Math.round(n) } : {}),
      sets: Number.isFinite(s) && s > 0 ? Math.round(s) : null,
      ...(/^\d{4}-\d{2}-\d{2}$/.test(day) ? { day } : {}),
    });
    props.close();
  };
  const input = (value: string, set: (v: string) => void, label: string) => (
    <input class="tr-num" value={value} inputMode="decimal" aria-label={label} onInput={(ev) => set((ev.target as HTMLInputElement).value)} onKeyDown={(ev) => { if (ev.key === 'Enter') save(); }} />
  );
  return (
    <div class="note lift-note">
      <div class="note-title">{e?.name}</div>
      <div class="tr-line">
        {input(weight, setWeight, 'Gewicht')}
        <span class="tr-unit">{unitOf(e)} ×</span>
        {input(reps, setReps, 'Wiederholungen')}
        <span class="tr-unit">Wdh ×</span>
        {input(sets, setSets, 'Sätze')}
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
