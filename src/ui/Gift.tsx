// The surprise package on today: it rattles now and then; tapped, a little note asks
// whether to unwrap it. Unwrapped, its task is written into today and two hours run
// (shown small where the package lay). What happens when it is done in time: Specials.tsx.

import { useEffect, useState } from 'preact/hooks';
import { giftToday } from '../lib/gifts';
import { store } from '../store/store';
import { useNow, useStore } from './state';

export function PackageArt(props: { open?: boolean }) {
  // kraft paper, a ribbon across, a bow on top; open: the lid lifted off
  return (
    <svg class={`gift-art ${props.open ? 'open' : ''}`} viewBox="0 0 64 60" aria-hidden="true">
      <g class="gift-box">
        <path class="kraft" d="M9.5 27.2 L54.2 26.6 L53.4 55.4 L10.6 56.1 Z" />
        <path class="ribbon" d="M29.3 27 L35.1 26.9 L34.8 55.6 L29.6 55.7 Z" />
        <path class="edge" d="M9.5 27.2 L54.2 26.6 L53.4 55.4 L10.6 56.1 Z" />
      </g>
      <g class="gift-lid">
        <path class="kraft" d="M6.4 18.3 L57.6 17.4 L57.2 27.4 L6.9 28.1 Z" />
        <path class="ribbon" d="M28.8 17.8 L35.6 17.7 L35.5 27.6 L28.9 27.7 Z" />
        <path class="edge" d="M6.4 18.3 L57.6 17.4 L57.2 27.4 L6.9 28.1 Z" />
        <path class="bow" d="M32 17.6 C26 6.5, 17.2 7.2, 19.4 13.4 C21 17.4, 27.6 17.8, 32 17.6 Z" />
        <path class="bow" d="M32 17.6 C37.4 6.1, 47 7.4, 44.6 13.6 C43 17.5, 36.4 17.9, 32 17.6 Z" />
        <path class="bow-tail" d="M31 18.2 C28.6 22, 26.2 23.2, 24.4 23.6 M33 18.2 C35.6 21.8, 38.2 23, 40.2 23.2" />
        <circle class="knot" cx="32" cy="17.4" r="2.6" />
      </g>
    </svg>
  );
}

const left = (until: number, now: number) => {
  const min = Math.max(0, Math.ceil((until - now) / 60000));
  return min >= 60 ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} Std.` : `${min} Min.`;
};

export function GiftSpot(props: { today: string }) {
  const snap = useStore();
  const clock = useNow();
  const now = Math.max(clock, Date.now());
  const st = giftToday(snap, props.today, now, new Date(now).getHours());
  const [asking, setAsking] = useState(false);
  // unwrapped just now: the lid flies off, a slip with the task rises
  const [unwrapped, setUnwrapped] = useState<string | null>(null);
  useEffect(() => {
    if (!unwrapped) return;
    const t = setTimeout(() => setUnwrapped(null), 9000);
    return () => clearTimeout(t);
  }, [unwrapped]);

  if (unwrapped) {
    return (
      <div class="gift-spot unwrapping" onClick={() => setUnwrapped(null)}>
        <PackageArt open />
        <div class="gift-slip" role="status">
          <small>Drin war:</small>
          <strong>{unwrapped}</strong>
          <small>Steht jetzt in heute. Zwei Stunden – los!</small>
        </div>
      </div>
    );
  }
  if (st.kind === 'running') {
    return (
      <div class="gift-spot running" title={`Päckchen: ${st.task.text}`}>
        <PackageArt open />
        <span class="gift-time">noch {left(st.until, now)}</span>
      </div>
    );
  }
  if (st.kind !== 'offered') return null;
  return (
    <div class={`gift-spot offered ${asking ? 'asking' : ''}`}>
      <button type="button" class="gift-btn" aria-label="ein Päckchen" title="ein Päckchen" onClick={() => setAsking(!asking)}>
        <PackageArt />
      </button>
      {asking && (
        <div class="gift-ask" role="dialog" aria-label="Päckchen">
          <div class="gift-ask-head">ein Päckchen!</div>
          <p>Darin steckt eine Aufgabe aus deiner Liste. Packst du es aus, hast du <b>zwei Stunden</b> für sie – in den Strandkorb oder löschen geht dann nicht.</p>
          <p class="gift-ask-more">Schaffst du es, passiert etwas.</p>
          <div class="gift-ask-acts">
            <button
              type="button"
              class="chip on"
              onClick={() => {
                store.acceptGift(props.today, st.task.id);
                setAsking(false);
                setUnwrapped(st.task.text);
              }}
            >
              auspacken
            </button>
            <button type="button" class="chip" onClick={() => { store.declineGift(props.today); setAsking(false); }}>heute nicht</button>
          </div>
        </div>
      )}
    </div>
  );
}
