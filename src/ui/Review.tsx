// Looking back on a week, at its end (from Sunday on, and in every week gone by):
// a box under the last day, like a page one writes on Sunday evening. What got
// done (and which projects moved), what stayed behind, the question of the week
// to answer, what should come first next week (it then comes first on the note
// "für heute"), and a free note. No numbers to count up, nothing to collect.

import { useEffect, useRef, useState } from 'preact/hooks';
import { addDays, isoWeek, type DayKey } from '../lib/dates';
import { reviewQuestion, weekLook } from '../lib/logic';
import { store } from '../store/store';
import { HandBox } from './ink';
import { ProjectIcon } from './ProjectIcon';
import { useStore } from './state';

/** A field that writes back when left (and a little after typing stops), like the post-its. */
function useSaved(value: string, save: (v: string) => void) {
  const [text, setText] = useState(value);
  const latest = useRef(text);
  latest.current = text;
  const saved = useRef(value);
  // changed on another device meanwhile, not here: take it
  useEffect(() => { if (latest.current === saved.current) setText(value); saved.current = value; }, [value]);
  const flush = () => { if (latest.current !== saved.current) { saved.current = latest.current; save(latest.current); } };
  useEffect(() => {
    const timer = setTimeout(flush, 900);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => () => flush(), []);
  return { text, setText, flush };
}

export function WeekReview(props: { monday: DayKey; today: DayKey }) {
  const snap = useStore();
  const review = store.review(props.monday);
  const look = weekLook(snap, props.monday);
  const question = review?.question || reviewQuestion(props.monday);
  const answer = useSaved(review?.answer ?? '', (v) => store.updateReview(props.monday, { answer: v, question }));
  const note = useSaved(review?.note ?? '', (v) => store.updateReview(props.monday, { note: v }));
  const focus = review?.focus ?? [];
  const shownDone = look.done.slice(0, 10);
  const toggle = (id: string) => store.updateReview(props.monday, {
    focus: focus.includes(id) ? focus.filter((x) => x !== id) : focus.length >= 3 ? focus : [...focus, id],
  });
  // the choices: what was chosen (even if no candidate any more), then the candidates
  const chosen = focus.map((id) => store.task(id)).filter((t): t is NonNullable<typeof t> => !!t && t.doneAt == null);
  const choices = [...chosen, ...look.candidates.filter((t) => !focus.includes(t.id))].slice(0, 9);
  const rows = (v: string) => Math.min(8, Math.max(2, v.split('\n').length + 1));

  return (
    <section class="week-review" aria-label={`Rückschau KW ${isoWeek(props.monday)}`}>
      <HandBox seed={`review${props.monday}`} class="review-box" title={<span>Rückschau · KW {isoWeek(props.monday)}</span>}>
        <div class="review-cols">
          <div class="review-col">
            <div class="review-label">geschafft</div>
            {shownDone.length ? (
              <ul class="review-done">
                {shownDone.map((t) => <li key={t.id}><span class="rv-tick" aria-hidden="true">✓</span>{t.text}</li>)}
                {look.done.length > shownDone.length && <li class="rv-more">und noch {look.done.length - shownDone.length} mehr</li>}
              </ul>
            ) : <p class="review-quiet">Diese Woche war eher still. Auch gut.</p>}
            {look.projects.length > 0 && (
              <p class="review-projects">
                vorangekommen:{' '}
                {look.projects.map((p) => (
                  <span key={p.id} class="rv-project"><ProjectIcon project={p} size={18} />{p.name}</span>
                ))}
              </p>
            )}
            {look.left.length > 0 && (
              <>
                <div class="review-label">mitgewandert</div>
                <ul class="review-left">
                  {look.left.map((t) => <li key={t.id}>{t.text}</li>)}
                </ul>
              </>
            )}
          </div>
          <div class="review-col">
            <label class="review-question">
              <span class="review-ask">{question}</span>
              <textarea
                class="review-write"
                value={answer.text}
                rows={rows(answer.text)}
                maxLength={6000}
                placeholder="…"
                onInput={(e) => answer.setText((e.target as HTMLTextAreaElement).value)}
                onBlur={answer.flush}
              />
            </label>
            <div class="review-label">Vorrang nächste Woche <small>(bis zu drei)</small></div>
            <div class="review-focus">
              {choices.map((t) => (
                <button key={t.id} type="button" class={`chip ${focus.includes(t.id) ? 'on' : ''}`} aria-pressed={focus.includes(t.id)} onClick={() => toggle(t.id)}>
                  {t.text}
                </button>
              ))}
              {!choices.length && <p class="review-quiet">Gerade steht nichts Offenes an.</p>}
            </div>
            {focus.length > 0 && <p class="review-hint">Steht nächste Woche jeden Morgen zuerst auf dem Zettel „für heute“.</p>}
            <label class="review-question">
              <span class="review-ask">Was sonst noch zur Woche?</span>
              <textarea
                class="review-write"
                value={note.text}
                rows={rows(note.text)}
                maxLength={6000}
                placeholder="…"
                onInput={(e) => note.setText((e.target as HTMLTextAreaElement).value)}
                onBlur={note.flush}
              />
            </label>
          </div>
        </div>
      </HandBox>
    </section>
  );
}

/** Whether the look back belongs on this week: a week gone by, or this one from its Sunday on. */
export const reviewShows = (monday: DayKey, today: DayKey) => today >= addDays(monday, 6);
