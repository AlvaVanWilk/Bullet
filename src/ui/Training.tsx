// Training: a page like a table kept in a notebook, one line per machine (its
// drawing, its name, the last time, when; what rests is faint with a red dot,
// what is due again has a green marker). A machine tapped opens its own page
// (like a project): its drawing on a blot, "jetzt eintragen" to write a time, the
// way the weight went, every time before. Nothing is ever written over: a new time
// is a record of its own. What got better than the time before is green, the
// heaviest yet has a drawn star.

import { useEffect, useRef, useState } from 'preact/hooks';
import rough from 'roughjs';
import { addDays, dayNumber, parseDay, shortWeekday, type DayKey } from '../lib/dates';
import type { Exercise, Lift } from '../lib/model';
import { exercisesOf, historyOf, levelOf, liftsOf, MUSCLES, num, parseNum, restOfExercise, suggest, weightFor, DEFAULT_BODY_WEIGHT, type Better, type Rest } from '../lib/training';
import { store } from '../store/store';
import { DoodleMark } from './Ideas';
import { atOnce, DatePick, useDraft, useField, useFocusFirst } from './fields';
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
  const open = (id: string) => ui.set({ view: { kind: 'exercise', id } });
  const write = (id: string, el: EventTarget | null) => ui.set({ postIt: { kind: 'sets', id, rect: rectOf(el) } });
  const bw = snap.settings.bodyWeight ?? null;
  return (
    <div class="catview training">
      <header class="cat-head">
        <span class="hh-badge tr-badge" aria-hidden="true"><DumbbellIcon size={34} /></span>
        <h1 class="cat-title"><span>Training</span></h1>
        <button type="button" class="ghost-btn close-x" aria-label="Zur Woche" onClick={() => ui.set({ view: { kind: 'week' } })}>✕</button>
      </header>
      <div class="cat-page paper tr-page" data-paper={snap.settings.paperMain} data-scroll>
        <div class="tr-spread single">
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
                    const lv = levelOf(e, liftsOf(snap, e.id), bw);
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
                            {(restLabel(r) || lv) && (
                              <small class="tr-sub-line">
                                {lv && <span class={`tr-level l${lv.level}`}>{lv.label}</span>}
                                {restLabel(r) && <span class="tr-rest">{restLabel(r)}</span>}
                              </small>
                            )}
                            {h && (
                              <span class="tr-last">
                                <Numbers lift={h.lift} better={h.better} unit={unitOf(e)} seed={h.lift.id} />
                                <span class="tr-when">{dayLabel(h.lift.day, today)}</span>
                              </span>
                            )}
                          </button>
                        </td>
                        <td>
                          <button type="button" class="tr-cell" onClick={() => open(e.id)}>
                            {h ? <Numbers lift={h.lift} better={h.better} unit={unitOf(e)} seed={h.lift.id} /> : <span class="tr-none">noch nie</span>}
                          </button>
                        </td>
                        <td><button type="button" class="tr-cell tr-when" onClick={() => open(e.id)}>{h ? dayLabel(h.lift.day, today) : ''}</button></td>
                        <td class="tr-go-col">
                          <button type="button" class="tr-go" onClick={(ev) => write(e.id, ev.currentTarget)} title="jetzt eintragen, Satz für Satz" aria-label={`${e.name}: jetzt eintragen`}>+</button>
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
            <NewLine line="exercises" placeholder="Gerät oder Übung …" onEnter={(text) => store.addExercise(text, guessIcon(text))} />
            {list.length > 0 && <BodyWeight />}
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
  const doRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (props.entry && doRef.current) ui.set({ postIt: { kind: 'sets', id: props.id, rect: rectOf(doRef.current) } });
  }, []);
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
  const r = restOfExercise(snap, e, today);
  const lv = levelOf(e, liftsOf(snap, e.id), snap.settings.bodyWeight ?? null);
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
        <button type="button" class="note-btn save tr-do" ref={doRef} onClick={(ev) => ui.set({ postIt: { kind: 'sets', id: e.id, rect: rectOf(ev.currentTarget) } })}>＋ jetzt eintragen</button>
        {lv && (
          <p class="tr-level-line">
            <span class={`tr-level l${lv.level}`}>{lv.label}</span>
            {lv.toNext != null && lv.toNext > 0 && (
              <span> · bis {lv.level === 0 ? 'Fortgeschrittene' : 'Profi'} noch etwa {num(Math.max(2.5, Math.round(weightFor(lv.toNext, 10) / 2.5) * 2.5))} {unitOf(e)} mehr (bei 10 Wiederholungen)</span>
            )}
          </p>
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
                  <td>
                    <span class={`tr-val ${b.reps ? 'up' : ''}`}>{l.reps}</span>
                    {l.rows && l.rows.length > 1 && <small class="tr-rows">({l.rows.map((x) => (x.w === l.weight ? x.r : `${num(x.w)}×${x.r}`)).join(' · ')})</small>}
                  </td>
                  <td><span class={`tr-val ${b.sets ? 'up' : ''}`}>{l.sets ?? ''}</span></td>
                  <td>{b.best && <span class="tr-star" title="so schwer wie noch nie"><DoodleMark doodle="star" seed={`best-${l.id}`} size={18} /></span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p class="hh-hint">Noch kein Eintrag. „＋ jetzt eintragen“ antippen und Gewicht und Wiederholungen hinschreiben.</p>}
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

/** How heavy one is (for the levels): a quiet line under the table; tapped, it can be written. */
function BodyWeight() {
  const bw = useStore().settings.bodyWeight ?? null;
  const [editing, setEditing] = useState(false);
  return (
    <p class="tr-bw">
      Level gerechnet für eine Frau, 42, mit{' '}
      {editing
        ? <BodyWeightField value={bw} close={() => setEditing(false)} />
        : <button type="button" class="tr-bw-btn" onClick={() => atOnce(() => setEditing(true))}>{bw ? num(bw) : `etwa ${DEFAULT_BODY_WEIGHT}`}</button>}{' '}kg Körpergewicht
    </p>
  );
}

function BodyWeightField(props: { value: number | null; close: () => void }) {
  const ref = useFocusFirst<HTMLInputElement>();
  // left empty: the average again
  const field = useField(props.value ? num(props.value) : '', (v) => {
    const n = parseNum(v);
    if (v.trim() && !(n > 30 && n < 250)) return false;
    store.updateSettings({ bodyWeight: v.trim() ? Math.round(n * 10) / 10 : null });
  });
  return (
    <input
      ref={ref}
      class="tr-num small"
      {...field.on}
      inputMode="decimal"
      placeholder={String(DEFAULT_BODY_WEIGHT)}
      onBlur={() => { field.flush(); props.close(); }}
      onKeyDown={(ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); }}
      aria-label="Körpergewicht in kg"
    />
  );
}

/**
 * Writing what was just done on a machine, set by set: each line greyed in with what
 * would be good to manage this time (the first set) or as the set before (the next ones);
 * an empty field takes the grey. "Satz speichern" keeps it (the time is there already),
 * then the next line comes; "abschließen" ends it. Opened again on the same day, it goes
 * on where it was. A set written and not kept is kept with the note; numbers begun
 * (only the weight) still stand there the next time.
 */
export function SetsNote(props: { id: string; close: () => void }) {
  const snap = useStore();
  const today = useToday();
  const e = store.exercise(props.id);
  // as it was before today's sets: they move neither the aim nor the rest
  const [begun] = useState(() => {
    const at = store.snapshot();
    const had = e && liftsOf(at, e.id).filter((l) => l.day === today && l.rows?.length).pop();
    return e ? { liftId: had?.id ?? null, aim: suggest(at, e, today), rest: restOfExercise(at, e, today, had?.id) } : null;
  });
  const [liftId, setLiftId] = useState<string | null>(begun?.liftId ?? null);
  const [w, setW] = useDraft(`sets|${props.id}|${today}|w`);
  const [r, setR] = useDraft(`sets|${props.id}|${today}|r`);
  const first = useRef<HTMLInputElement>(null);
  const left = useRef<() => void>(() => {});
  useEffect(() => () => left.current(), []);
  if (!e || !begun) return null;
  const { aim, rest } = begun;
  const rec = liftId ? snap.lifts.find((l) => l.id === liftId && !l.deleted) : undefined;
  const rows = rec?.rows ?? [];
  const prev = rows[rows.length - 1];
  const greyW = prev ? prev.w : aim.weight;
  const greyR = aim.reps;
  const unit = unitOf(e);
  const isSign = (v: string) => v.trim() === '' || v.trim() === '−' || v.trim() === '-';
  const wv = isSign(w) ? greyW : parseNum(w);
  const rv = r.trim() ? parseNum(r) : greyR;
  const ok = wv != null && Number.isFinite(wv) && Number.isFinite(rv) && rv > 0;
  const enough = rows.length >= aim.sets;
  const keep = () => {
    if (!ok) return;
    const l = store.addSet(liftId, e.id, today, wv!, rv);
    if (l) setLiftId(l.id);
    setW('');
    setR('');
  };
  const saveSet = () => {
    if (!ok) return;
    keep();
    first.current?.focus({ preventScroll: true });
  };
  // the note goes with its repetitions written: the set was done
  left.current = () => { if (r.trim()) keep(); };
  const flip = () => {
    const base = w.trim() ? w.trim() : greyW != null ? num(greyW) : '';
    setW(base.startsWith('−') || base.startsWith('-') ? base.slice(1) : `−${base}`);
    first.current?.focus();
  };
  const key = (ev: KeyboardEvent) => { if (ev.key === 'Enter') { ev.preventDefault(); saveSet(); } };
  return (
    <div class="note sets-note">
      <div class="sets-head">
        <MachineIcon icon={e.icon} size={34} seed={e.id} />
        <span class="note-title">{e.name}</span>
      </div>
      <p class="sets-aim">
        {aim.weight != null ? <>Heute gut: {aim.sets} × {aim.reps} bei {num(aim.weight)} {unit}. </> : null}
        <span class="sets-why">{aim.why}</span>
        {rest.state === 'rest' && <span class="sets-rest"> Die Muskeln ruhen noch {rest.daysLeft === 1 ? '1 Tag' : `${rest.daysLeft} Tage`}.</span>}
      </p>
      {rows.length > 0 && (
        <ol class="sets-done">
          {rows.map((x, i) => (
            <li key={i}>
              <span class="sets-n">Satz {i + 1}</span>
              <span class="tr-val">{num(x.w)}</span><span class="tr-unit">{unit} ×</span><span class="tr-val">{x.r}</span>
              <button type="button" class="note-clear" onClick={() => store.removeSet(rec!.id, i)} aria-label={`Satz ${i + 1} streichen`}>×</button>
            </li>
          ))}
        </ol>
      )}
      <div class={`sets-line ${enough ? 'extra' : ''}`}>
        <span class="sets-n">Satz {rows.length + 1}</span>
        <button type="button" class="chip tr-sign" onClick={flip} title="Gegengewicht (Unterstützung): unter null" aria-label="Vorzeichen umdrehen">±</button>
        <input
          ref={first}
          class="tr-num"
          value={w}
          inputMode="decimal"
          enterKeyHint="next"
          placeholder={greyW != null ? num(greyW) : unit}
          aria-label={`Gewicht in ${unit}`}
          onInput={(ev) => setW((ev.target as HTMLInputElement).value.replace(/[^\d.,\-−]/g, ''))}
          onKeyDown={key}
        />
        <span class="tr-unit">{unit} ×</span>
        <input
          class="tr-num"
          value={r}
          inputMode="numeric"
          enterKeyHint="done"
          placeholder={String(greyR)}
          aria-label="Wiederholungen"
          onInput={(ev) => setR((ev.target as HTMLInputElement).value.replace(/[^\d]/g, ''))}
          onKeyDown={key}
        />
        <span class="tr-unit">Wdh</span>
      </div>
      {enough && <p class="sets-enough">{aim.sets === 1 ? 'Der Satz ist geschafft' : `Die ${aim.sets} Sätze sind geschafft`} – mehr braucht es heute nicht.</p>}
      <div class="note-actions">
        <button type="button" class={`note-btn ${enough ? '' : 'save'}`} disabled={!ok} onClick={saveSet}>✓ Satz speichern</button>
        <button type="button" class={`note-btn ${enough ? 'save' : ''}`} onClick={props.close}>{rows.length ? 'abschließen' : 'schließen'}</button>
      </div>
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
  // (right of the numbers that stand at its left edge)
  const pts: [number, number][] = ws.map((w, i) => [
    58 + (i / Math.max(1, ws.length - 1)) * (W - 70),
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
  const name = useField(e?.name ?? '', (v) => {
    if (!v.trim()) return false;
    store.updateExercise(props.id, { name: v });
  });
  const note = useField(e?.note ?? '', (v) => store.updateExercise(props.id, { note: v }));
  const [sure, setSure] = useState(false);
  if (!e) return null;
  const muscles = e.muscles ?? [];
  return (
    <div class="note exercise-note">
      <input
        class="note-text single"
        {...name.on}
        onKeyDown={(ev) => { if (ev.key === 'Enter') props.close(); }}
        aria-label="Name des Geräts"
      />
      <div class="note-label">Einstellung</div>
      <input
        class="note-text single"
        placeholder="z. B. Sitz 4, Lehne 2"
        {...note.on}
        onKeyDown={(ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); }}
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
        <button type="button" class="note-btn save" onClick={props.close}>speichern</button>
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

/** The note of one time: put a typo right (written set by set: each set for itself), or take it away. */
export function LiftNote(props: { id: string; close: () => void }) {
  const today = useToday();
  useStore();
  const found = store.records.get(props.id);
  const l = found?.type === 'lift' && !found.deleted ? found : null;
  const [sure, setSure] = useState(false);
  if (!l) return null;
  const unit = unitOf(store.exercise(l.exerciseId));
  return (
    <div class="note lift-note">
      <div class="note-title">{store.exercise(l.exerciseId)?.name}</div>
      {l.rows?.length ? (
        <ol class="sets-done">
          {l.rows.map((x, i) => (
            <li key={`${i}/${l.rows!.length}`}>
              <span class="sets-n">Satz {i + 1}</span>
              <NumField value={x.w} label={`Satz ${i + 1}: Gewicht`} save={(w) => store.changeSet(l.id, i, { w })} />
              <span class="tr-unit">{unit} ×</span>
              <NumField value={x.r} count label={`Satz ${i + 1}: Wiederholungen`} save={(r) => store.changeSet(l.id, i, { r })} />
              <span class="tr-unit">Wdh</span>
              {l.rows!.length > 1 && (
                <button type="button" class="note-clear" onClick={() => store.removeSet(l.id, i)} aria-label={`Satz ${i + 1} streichen`}>×</button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div class="tr-line">
          <NumField value={l.weight} label="Gewicht" save={(weight) => store.updateLift(l.id, { weight })} />
          <span class="tr-unit">{unit} ×</span>
          <NumField value={l.reps} count label="Wiederholungen" save={(reps) => store.updateLift(l.id, { reps })} />
          <span class="tr-unit">Wdh ×</span>
          <NumField value={l.sets ?? null} count empty label="Sätze" save={(sets) => store.updateLift(l.id, { sets: sets || null })} />
          <span class="tr-unit">Sätze</span>
        </div>
      )}
      <DatePick key={l.day} class="note-row note-date" label="Tag" value={l.day} max={today} onPick={(day) => store.updateLift(l.id, { day })} />
      <div class="note-actions">
        <button type="button" class="note-btn save" onClick={props.close}>speichern</button>
        <button
          type="button"
          class={`note-btn danger ${sure ? 'sure' : ''}`}
          onClick={() => { if (!sure) { setSure(true); return; } store.deleteLift(l.id); props.close(); }}
        >{sure ? 'wirklich löschen?' : 'löschen'}</button>
      </div>
    </div>
  );
}

/** One number of a time (`count`: whole and above zero; `empty`: may be left out). What is no number is not taken. */
function NumField(props: { value: number | null; label: string; count?: boolean; empty?: boolean; save: (n: number) => void }) {
  const field = useField(props.value == null ? '' : num(props.value), (v) => {
    if (props.empty && !v.trim()) { props.save(0); return; }
    const n = parseNum(v);
    if (Number.isNaN(n) || (props.count && Math.round(n) < 1)) return false;
    props.save(props.count ? Math.round(n) : Math.round(n * 100) / 100);
  });
  return (
    <input
      class="tr-num"
      {...field.on}
      inputMode={props.count ? 'numeric' : 'decimal'}
      onKeyDown={(ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); }}
      aria-label={props.label}
    />
  );
}
