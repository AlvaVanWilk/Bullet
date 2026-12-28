// A post-it stuck on today: one task that might fit today (tapped, written in; or off to the
// beach chair), on Mondays one that has rested there for a while, and what has waited too long
// on someone (chase it today, let it wait on, or it is back). Nothing is written into the day by
// itself; put away, the note is gone until tomorrow (on this device).

import { entriesByTask, morningSuggestions, rested, waitingTooLong } from '../lib/logic';
import { store } from '../store/store';
import { device, useNow, useObservable, useStore } from './state';
import { sinceLabel } from './Waiting';
import { Hourglass } from './ink';

export function TodayNote(props: { today: string }) {
  const snap = useStore();
  const now = useNow();
  const dev = useObservable(device);
  if (dev.todayNoteClosed === props.today) return null;
  // one task only, and once it is taken, no next one that day: one thing, not a list
  const ideas = dev.todayIdeaTaken === props.today ? [] : morningSuggestions(snap, props.today, 1, entriesByTask(snap.entries));
  const chase = waitingTooLong(snap, Math.max(now, Date.now())).slice(0, 3);
  const back = dev.restedAsked === props.today ? null : rested(snap, props.today, Math.max(now, Date.now()));
  if (!ideas.length && !chase.length && !back) return null;
  const close = () => device.set({ todayNoteClosed: props.today });
  const answered = () => device.set({ restedAsked: props.today });
  return (
    <aside class="today-postit" aria-label="Für heute">
      <button type="button" class="today-postit-x" onClick={close} aria-label="weglegen (bis morgen)" title="weglegen (bis morgen)">×</button>
      {ideas.length > 0 && (
        <>
          <div class="today-postit-head">vielleicht heute?</div>
          <ul>
            {ideas.map(({ task, why }) => (
              <li key={task.id}>
                <button type="button" class="today-postit-take" onClick={() => { store.addEntry(task.id, props.today); device.set({ todayIdeaTaken: props.today }); }} title="in heute schreiben">
                  <span class="tp-plus" aria-hidden="true">+</span>
                  <span class="tp-text">{task.text}</span>
                </button>
                <small class="tp-why">{why}</small>
                <span class="tp-acts">
                  <button type="button" class="chip" onClick={() => { store.park([task.id], true); close(); }} title="aus der Liste nehmen, bis du sie zurückholst">⛱ in den Strandkorb</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {back && (
        <>
          <div class="today-postit-head">⛱ ausgeruht?</div>
          <ul>
            <li class="tp-chase">
              <span class="tp-text">{back.text}</span>
              <small class="tp-why">liegt seit einer Weile im Strandkorb</small>
              <span class="tp-acts">
                <button type="button" class="chip" onClick={() => { store.park([back.id], false); answered(); }}>zurück in die Liste</button>
                <button type="button" class="chip" onClick={() => { store.parkStays(back.id); answered(); }}>darf bleiben</button>
              </span>
            </li>
          </ul>
        </>
      )}
      {chase.length > 0 && (
        <>
          <div class="today-postit-head"><Hourglass /> nachhaken?</div>
          <ul>
            {chase.map((t) => (
              <li key={t.id} class="tp-chase">
                <span class="tp-text">{t.text}</span>
                <small class="tp-why">bei {t.pending!.who} · {sinceLabel(t.pending!.since, props.today)}</small>
                <span class="tp-acts">
                  <button type="button" class="chip" onClick={() => { store.addEntry(t.id, props.today); store.nudgeWaiting(t.id); }}>heute nachhaken</button>
                  <button type="button" class="chip" onClick={() => store.nudgeWaiting(t.id)}>noch warten</button>
                  <button type="button" class="chip" onClick={() => store.setPending([t.id], null)}>ist zurück</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
