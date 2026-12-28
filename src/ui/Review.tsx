// Looking back on a week, at its end (from Sunday on, and in every week gone by):
// a box under the last day, like a page one writes on Sunday evening. What got
// done (and which projects moved), what stayed behind, the question of the week
// to answer, and a free note. No numbers to count up, nothing to collect.

import { addDays, isoWeek, type DayKey } from '../lib/dates';
import { reviewQuestion, weekLook } from '../lib/logic';
import { store } from '../store/store';
import { TextArea, useField } from './fields';
import { HandBox } from './ink';
import { ProjectIcon } from './ProjectIcon';
import { useStore } from './state';

export function WeekReview(props: { monday: DayKey; today: DayKey }) {
  const snap = useStore();
  const review = store.review(props.monday);
  const look = weekLook(snap, props.monday);
  const question = review?.question || reviewQuestion(props.monday);
  const answer = useField(review?.answer ?? '', (v) => store.updateReview(props.monday, { answer: v, question }), 900);
  const note = useField(review?.note ?? '', (v) => store.updateReview(props.monday, { note: v }), 900);
  const shownDone = look.done.slice(0, 10);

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
            ) : <p class="review-quiet">In dieser Woche ist nichts abgehakt.</p>}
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
              <TextArea class="review-write" rows={2} maxLength={6000} placeholder="…" {...answer.on} />
            </label>
            <label class="review-question">
              <span class="review-ask">Was sonst noch zur Woche?</span>
              <TextArea class="review-write" rows={2} maxLength={6000} placeholder="…" {...note.on} />
            </label>
          </div>
        </div>
      </HandBox>
    </section>
  );
}

/** Whether the look back belongs on this week: a week gone by, or this one from its Sunday on. */
export const reviewShows = (monday: DayKey, today: DayKey) => today >= addDays(monday, 6);
