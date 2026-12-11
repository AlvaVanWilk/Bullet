// What a surprise package brings when its task is done in time: for a day, the journal
// turns into something else. Kept secret on purpose (the one using it wants to be
// surprised): no list of them anywhere in the interface, and none in the README.
//
// GiftLayer (in App): notices a package done in time and writes it down as won, sets
// <html data-special="…"> while one is on (styles/specials.css), plays its arrival once
// per device, keeps its scene running (particles, things passing by) and answers each
// ticked task. A small ✦ lets it rest (normal paper) and come back.

import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { activeSpecial, giftToday, SPECIAL_MS, type SpecialKey } from '../lib/gifts';
import type { Gift } from '../lib/model';
import { store } from '../store/store';
import { Fx, lastPointer, lessMotion, pick, rnd } from './specialFx';
import { device, useNow, useObservable, useStore, useToday } from './state';

const TITLES: Record<SpecialKey, string> = {
  schneekugel: 'Ein Tag in der Schneekugel',
  weltraum: 'Ein Tag im All',
  zeitreise: 'Willkommen in 1957',
  regenbogen: 'Ein Tag voller Farben',
  unterwasser: 'Ein Tag unter Wasser',
  stummfilm: 'Ein Tag im Stummfilm',
  garten: 'Ein Tag im Garten',
};

export function GiftLayer() {
  const snap = useStore();
  const clock = useNow();
  const today = useToday();
  const dev = useObservable(device);
  const now = Math.max(clock, Date.now());
  const st = giftToday(snap, today, now, new Date(now).getHours());
  const winning = st.kind === 'winning' ? st.gift.day : null;
  useEffect(() => { if (winning) store.winGift(winning); }, [winning]);

  const active = activeSpecial(snap, now);
  const kind = (active?.special ?? null) as SpecialKey | null;
  const on = !!active && !!kind && kind in TITLES && dev.specialOff !== active.id;
  const intro = on && dev.specialIntro !== active!.id;
  // some arrivals change the look only half-way through
  const [revealed, setRevealed] = useState<string | null>(null);
  const shown = on && (!intro || revealed === active!.id);

  useEffect(() => {
    const html = document.documentElement;
    if (shown) html.dataset.special = kind!;
    else delete html.dataset.special;
    return () => { delete html.dataset.special; };
  }, [shown, kind]);

  // it ends a day after it was won: look again then (the clock only ticks every 30 s)
  const endsAt = active ? active.wonAt! + SPECIAL_MS : 0;
  const [, bump] = useState(0);
  useEffect(() => {
    if (!endsAt) return;
    const t = setTimeout(() => bump((n) => n + 1), Math.max(1000, Math.min(endsAt - Date.now() + 500, 2 ** 31 - 1)));
    return () => clearTimeout(t);
  }, [endsAt]);

  if (!active || !kind || !(kind in TITLES)) return null;
  return createPortal(
    <>
      {on && !intro && <Scene key={kind} kind={kind} gift={active} />}
      {intro && (
        <Intro
          key={`intro${active.id}`}
          kind={kind}
          gift={active}
          reveal={() => setRevealed(active.id)}
          done={() => device.set({ specialIntro: active.id })}
        />
      )}
      {!intro && (
        <button
          type="button"
          class={`special-chip ${on ? 'on' : ''}`}
          onClick={() => device.set({ specialOff: on ? active.id : null })}
          title={on ? 'für eine Weile wieder normales Papier' : 'zurück ins Besondere'}
          aria-label={on ? 'wieder normales Papier' : 'zurück ins Besondere'}
        >
          <span aria-hidden="true">✦</span>{!on && <span class="special-chip-text">wieder an</span>}
        </button>
      )}
    </>,
    document.body,
  );
}

const until = (g: Gift) => {
  const d = new Date(g.wonAt! + SPECIAL_MS);
  return `bis morgen, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// --- the running scene --------------------------------------------------------------------

interface Env {
  layer: HTMLElement;
  calm: boolean;
}

interface Running {
  tick: (x: number, y: number) => void;
  cleanup?: () => void;
}

function Scene(props: { kind: SpecialKey; gift: Gift }) {
  const layer = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const snap = useStore();
  useEffect(() => {
    const calm = lessMotion();
    const fx = new Fx(canvas.current!);
    const run = SCENES[props.kind](fx, { layer: layer.current!, calm });
    if (!calm) fx.start();
    const off = store.onEffect((e) => {
      if (e.kind !== 'done' || calm) return;
      // the box just ticked is under the last tap; without one (keyboard), the middle
      const fresh = Date.now() - lastPointer.at < 3000;
      run.tick(fresh ? lastPointer.x : fx.w / 2, fresh ? lastPointer.y : fx.h / 2);
    });
    return () => { off(); fx.stop(); run.cleanup?.(); };
  }, [props.kind]);
  // the garden: a flower for each task done since it began
  const flowers = props.kind === 'garten'
    ? snap.tasks.filter((t) => !t.deleted && t.doneAt != null && t.doneAt >= props.gift.wonAt! - 1000).sort((a, b) => a.doneAt! - b.doneAt!).slice(-36)
    : [];
  return (
    <div class={`special-layer sl-${props.kind}`} ref={layer} aria-hidden="true">
      <SceneDecor kind={props.kind} />
      <canvas class="special-canvas" ref={canvas} />
      {props.kind === 'garten' && (
        <div class="gd-bed">
          {flowers.map((t, i) => <Flower key={t.id} id={t.id} i={i} />)}
        </div>
      )}
    </div>
  );
}

/** The fixed things of a scene (drawn once; the styles move them). */
function SceneDecor(props: { kind: SpecialKey }) {
  switch (props.kind) {
    case 'schneekugel':
      return (
        <>
          <div class="sg-dome" />
          <div class="sg-shine" />
          <svg class="sg-drift" viewBox="0 0 1200 90" preserveAspectRatio="none">
            <path d="M0 52 C90 34, 170 30, 260 44 C350 58, 430 26, 540 30 C640 34, 700 56, 800 50 C910 44, 980 22, 1080 34 C1140 41, 1180 46, 1200 40 L1200 90 L0 90 Z" />
          </svg>
        </>
      );
    case 'weltraum':
      return <div class="sp-nebula" />;
    case 'zeitreise':
      return (
        <>
          <svg class="tr-corner tl" viewBox="0 0 160 160"><Starburst x={52} y={50} r={34} color="#e0614a" /><Starburst x={112} y={98} r={18} color="#2fa39a" /><path class="tr-boom" d="M18 118 Q 44 86 74 118" /></svg>
          <svg class="tr-corner br" viewBox="0 0 160 160"><Starburst x={104} y={104} r={36} color="#2fa39a" /><Starburst x={44} y={60} r={16} color="#d9a441" /><path class="tr-boom coral" d="M82 34 Q 108 4 138 34" /></svg>
        </>
      );
    case 'regenbogen':
      return (
        <>
          <svg class="rb-arc" viewBox="0 0 400 220">
            {RAINBOW.map((c, i) => <path key={c} d={`M ${20 + i * 9} 210 A ${180 - i * 9} ${180 - i * 9} 0 0 1 ${380 - i * 9} 210`} stroke={c} />)}
          </svg>
          <div class="rb-prism" />
        </>
      );
    case 'unterwasser':
      return (
        <>
          <div class="uw-tint" />
          <div class="uw-caustics" />
          <div class="uw-rays" />
          <svg class="uw-weed left" viewBox="0 0 120 260"><Weed /></svg>
          <svg class="uw-weed right" viewBox="0 0 120 260"><Weed /></svg>
          <svg class="uw-weed mid" viewBox="0 0 120 260"><Weed /></svg>
        </>
      );
    case 'stummfilm':
      return (
        <>
          <div class="sf-vignette" />
          <div class="sf-flicker" />
        </>
      );
    case 'garten':
      return (
        <>
          <svg class="gd-vine tl" viewBox="0 0 260 260"><Vine /></svg>
          <svg class="gd-vine br" viewBox="0 0 260 260"><Vine /></svg>
          <svg class="gd-vine tr" viewBox="0 0 260 260"><Vine /></svg>
          <svg class="gd-vine bl" viewBox="0 0 260 260"><Vine /></svg>
        </>
      );
  }
}

const RAINBOW = ['#d9574a', '#e58b3a', '#e6c24a', '#6fb36a', '#4a9bc4', '#5d6fc0', '#9a64b4'];

function Starburst(props: { x: number; y: number; r: number; color: string }) {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    const r = i % 2 ? props.r * 0.55 : props.r;
    return `M ${props.x + Math.cos(a) * props.r * 0.16} ${props.y + Math.sin(a) * props.r * 0.16} L ${props.x + Math.cos(a) * r} ${props.y + Math.sin(a) * r}`;
  }).join(' ');
  return (
    <g class="tr-star">
      <path d={rays} stroke={props.color} />
      <circle cx={props.x} cy={props.y} r={props.r * 0.12} fill={props.color} />
    </g>
  );
}

function Weed() {
  return (
    <g>
      <path class="w1" d="M30 260 C 20 210, 46 180, 30 130 C 18 92, 40 60, 32 20" />
      <path class="w2" d="M62 260 C 70 220, 50 190, 66 150 C 80 116, 58 90, 70 54" />
      <path class="w3" d="M92 260 C 84 230, 102 210, 94 176 C 88 150, 104 130, 98 104" />
    </g>
  );
}

function Vine() {
  return (
    <g>
      <path class="vine" d="M0 6 C 40 10, 70 30, 96 60 C 122 90, 150 96, 190 92 C 214 90, 236 98, 256 112" />
      <path class="vine" d="M6 0 C 10 40, 24 70, 52 96 C 78 120, 84 150, 80 188 C 78 212, 86 234, 100 256" />
      {[[40, 16, -30], [78, 42, 20], [120, 82, -10], [168, 94, 30], [222, 96, -20], [16, 44, 60], [38, 80, 10], [74, 120, 70], [80, 168, 20], [90, 222, 60]].map(([x, y, r], i) => (
        <path key={i} class="leaf" d="M0 0 C 6 -8, 18 -8, 22 0 C 18 8, 6 8, 0 0 Z" transform={`translate(${x} ${y}) rotate(${r})`} />
      ))}
      {[[96, 60], [52, 96], [190, 92]].map(([x, y], i) => (
        <g key={`b${i}`} class="bloom" transform={`translate(${x} ${y})`}>
          {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-6" rx="4" ry="6.5" transform={`rotate(${a})`} />)}
          <circle r="3" class="heart" />
        </g>
      ))}
    </g>
  );
}

const FLOWER_COLORS = ['#d98b9b', '#e3b25a', '#b48ac8', '#e48a6a', '#7fa8d4', '#f0d36b', '#d46f7a'];

function Flower(props: { id: string; i: number }) {
  let h = 0;
  for (const c of props.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const x = 3 + ((h % 1000) / 1000) * 94;
  const tall = 26 + (h % 5) * 7;
  const color = FLOWER_COLORS[h % FLOWER_COLORS.length];
  const petals = 5 + (h % 3);
  return (
    <svg class="gd-flower" style={{ left: `${x}%`, height: `${tall + 18}px` }} viewBox={`-14 -14 28 ${tall + 18}`}>
      <path class="stem" d={`M0 ${tall + 4} C ${(h % 7) - 3} ${tall * 0.6}, ${3 - (h % 5)} ${tall * 0.3}, 0 0`} />
      <path class="leaf" d={`M0 ${tall * 0.62} C 5 ${tall * 0.5}, 10 ${tall * 0.52}, 11 ${tall * 0.46} C 8 ${tall * 0.6}, 4 ${tall * 0.64}, 0 ${tall * 0.62} Z`} />
      <g class="head">
        {Array.from({ length: petals }, (_, k) => (
          <ellipse key={k} cx="0" cy="-5.5" rx="3.6" ry="6" fill={color} transform={`rotate(${(360 / petals) * k})`} />
        ))}
        <circle r="2.8" fill="#8a6a2e" />
      </g>
    </svg>
  );
}

// --- the scenes: what comes by itself, and what a ticked task does --------------------------

type Setup = (fx: Fx, env: Env) => Running;

/** Something passing by (a ship, a fish …): an element that crosses and goes again. */
function flyer(env: Env, cls: string, svg: string, ms: number, style: Record<string, string>): HTMLElement {
  const el = document.createElement('div');
  el.className = `sp-flyer ${cls}`;
  el.innerHTML = svg;
  for (const [k, v] of Object.entries(style)) el.style.setProperty(k, v);
  el.style.animationDuration = `${ms}ms`;
  env.layer.appendChild(el);
  setTimeout(() => el.remove(), ms + 100);
  return el;
}

/** Calls fn now and then (between a and b seconds), until stopped. */
function every(a: number, b: number, fn: () => void, first = a): () => void {
  let t: ReturnType<typeof setTimeout>;
  const next = (s: number) => { t = setTimeout(() => { if (document.visibilityState === 'visible') fn(); next(rnd(a, b)); }, s * 1000); };
  next(first);
  return () => clearTimeout(t);
}

const SHIP = `<svg viewBox="0 0 180 70"><defs><linearGradient id="hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9eefc"/><stop offset="1" stop-color="#8f9bc4"/></linearGradient></defs>
<path class="flame" d="M30 30 C 10 26, 2 35, 0 35 C 2 35, 10 44, 30 40 Z" fill="#7df9ff"/>
<path class="flame f2" d="M30 32 C 18 30, 12 35, 10 35 C 12 35, 18 40, 30 38 Z" fill="#fff"/>
<path d="M28 26 L 120 22 C 150 22, 172 30, 178 35 C 172 40, 150 48, 120 48 L 28 44 Z" fill="url(#hull)" stroke="#3b4670" stroke-width="1.5"/>
<path d="M112 26 C 132 24, 150 28, 160 34 C 148 34, 128 33, 112 33 Z" fill="#7df9ff" opacity=".85" stroke="#3b4670" stroke-width="1"/>
<path d="M50 24 L 34 6 L 70 22 Z M50 46 L 34 64 L 70 48 Z" fill="#c45b8a" stroke="#3b4670" stroke-width="1.4"/>
<circle cx="66" cy="35" r="3" fill="#ffb86b"/><circle cx="80" cy="35" r="3" fill="#ffb86b"/><circle cx="94" cy="35" r="3" fill="#ffb86b"/>
</svg>`;

const UFO = `<svg viewBox="0 0 90 70"><path class="beam" d="M30 34 L 12 70 L 78 70 L 60 34 Z" fill="#7df9ff" opacity=".18"/>
<ellipse cx="45" cy="22" rx="14" ry="12" fill="#a9f3ff" stroke="#3b4670" stroke-width="1.4"/>
<ellipse cx="45" cy="30" rx="40" ry="10" fill="#c9cfe6" stroke="#3b4670" stroke-width="1.5"/>
<circle cx="22" cy="31" r="2.4" fill="#ff6bd6"/><circle cx="45" cy="34" r="2.4" fill="#ffb86b"/><circle cx="68" cy="31" r="2.4" fill="#7df9ff"/></svg>`;

const fish = (color: string) => `<svg viewBox="0 0 80 44"><path d="M58 22 L 78 8 L 74 22 L 78 36 Z" fill="${color}" stroke="#20415a" stroke-width="1.4" stroke-linejoin="round" class="tail"/>
<path d="M4 22 C 14 4, 44 2, 60 22 C 44 42, 14 40, 4 22 Z" fill="${color}" stroke="#20415a" stroke-width="1.6"/>
<path d="M30 10 C 34 18, 34 26, 30 34" fill="none" stroke="#20415a" stroke-width="1.1" opacity=".5"/>
<circle cx="16" cy="19" r="2.6" fill="#20415a"/><circle cx="15.2" cy="18.2" r=".8" fill="#fff"/></svg>`;

const JELLY = `<svg viewBox="0 0 60 90"><path d="M6 30 C 6 6, 54 6, 54 30 C 46 34, 14 34, 6 30 Z" fill="#e7b6d8" opacity=".75" stroke="#9a5f8c" stroke-width="1.2"/>
<path d="M14 32 C 10 50, 20 62, 14 84 M24 33 C 22 52, 30 64, 26 88 M36 33 C 38 52, 30 64, 34 86 M46 32 C 50 50, 40 62, 46 82" fill="none" stroke="#9a5f8c" stroke-width="1.2" opacity=".7"/></svg>`;

const BUTTERFLY = (c: string) => `<svg viewBox="0 0 40 32"><g class="wing l"><path d="M20 16 C 10 0, 0 2, 2 12 C 3 18, 12 18, 20 16 Z M20 17 C 12 20, 6 28, 12 30 C 16 31, 19 24, 20 17 Z" fill="${c}" stroke="#4a3a2a" stroke-width="1"/></g>
<g class="wing r"><path d="M20 16 C 30 0, 40 2, 38 12 C 37 18, 28 18, 20 16 Z M20 17 C 28 20, 34 28, 28 30 C 24 31, 21 24, 20 17 Z" fill="${c}" stroke="#4a3a2a" stroke-width="1"/></g>
<path d="M20 9 L 20 25" stroke="#4a3a2a" stroke-width="2" stroke-linecap="round"/><path d="M20 9 C 18 5, 16 4, 15 3 M20 9 C 22 5, 24 4, 25 3" stroke="#4a3a2a" stroke-width=".9" fill="none"/></svg>`;

const SCENES: Record<SpecialKey, Setup> = {
  schneekugel(fx, env) {
    let drift = 0;
    fx.ambient = (f, dt) => {
      if (Math.random() < dt * 16) {
        const vy = rnd(16, 42);
        f.add({ x: rnd(-20, f.w + 20), y: -8, vy, vx: rnd(-6, 6), wob: rnd(10, 32), wobF: rnd(0.6, 1.6), size: rnd(1.8, 5), life: (f.h + 20) / vy + 1, color: 'rgba(255,255,255,0.96)', shape: 'flake' });
      }
    };
    return {
      tick(x, y) {
        const desk = document.querySelector('.desk');
        desk?.classList.remove('sg-shake');
        void (desk as HTMLElement | null)?.offsetWidth;
        desk?.classList.add('sg-shake');
        for (let i = 0; i < 130; i++) {
          fx.add({ x: rnd(0, fx.w), y: fx.h + rnd(0, 30), vx: rnd(-140, 140), vy: rnd(-520, -180), ay: 150, drag: 0.9, wob: rnd(10, 40), wobF: rnd(0.5, 1.5), size: rnd(1.4, 4), life: rnd(4, 7), color: 'rgba(255,255,255,0.96)', shape: 'flake' });
        }
        for (let i = 0; i < 10; i++) {
          const a = rnd(0, Math.PI * 2);
          fx.add({ x, y, vx: Math.cos(a) * rnd(40, 120), vy: Math.sin(a) * rnd(40, 120), drag: 2.5, size: rnd(2, 3.5), life: 0.9, color: '#b8cbe6', shape: 'spark' });
        }
        drift = Math.min(1, drift + 0.08);
        env.layer.style.setProperty('--drift', String(drift));
      },
    };
  },

  weltraum(fx, env) {
    let ship: HTMLElement | null = null;
    fx.ambient = (f, dt) => {
      if (Math.random() < dt * 2.2) f.add({ x: rnd(0, f.w), y: rnd(0, f.h), size: rnd(0.8, 2.2), life: rnd(2, 4), color: pick(['#ffffff', '#cfe7ff', '#7df9ff']), shape: 'spark', glow: true, twinkle: rnd(4, 9) });
      if (Math.random() < dt / 9) {
        const x = rnd(f.w * 0.1, f.w * 0.8);
        f.add({ x, y: rnd(-10, f.h * 0.3), vx: rnd(500, 800), vy: rnd(160, 300), size: 90, life: 1.1, color: '#ffffff', shape: 'streak', glow: true });
      }
      if (ship?.isConnected) {
        const r = ship.getBoundingClientRect();
        const back = ship.classList.contains('rtl');
        const ex = back ? r.right - r.width * 0.02 : r.left + r.width * 0.02;
        const ey = r.top + r.height / 2;
        for (let i = 0; i < 3; i++) {
          f.add({ x: ex, y: ey + rnd(-3, 3), vx: (back ? 1 : -1) * rnd(30, 90), vy: rnd(-12, 12), drag: 1.5, size: rnd(1.5, 3.5), life: rnd(0.5, 1.1), color: pick(['#7df9ff', '#ffb86b', '#ff6bd6', '#ffffff']), shape: 'dot', glow: true });
        }
      }
    };
    let n = 0;
    const fly = () => {
      const rtl = Math.random() < 0.5;
      const ufo = ++n % 3 === 0;
      ship = flyer(env, `${ufo ? 'sp-ufo' : 'sp-ship'} ${rtl ? 'rtl' : ''}`, ufo ? UFO : SHIP, ufo ? 14000 : rnd(9000, 13000), { '--top': `${rnd(12, 68)}vh`, '--lift': `${rnd(-12, 12)}vh` });
    };
    const stop = every(35, 75, fly, 4);
    return {
      tick(x, y) {
        fx.add({ x, y, size: 46, life: 0.6, color: '#7df9ff', shape: 'ring', glow: true });
        fx.add({ x, y, size: 26, life: 0.45, color: '#ff6bd6', shape: 'ring', glow: true });
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          const v = rnd(120, 260);
          fx.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3, size: rnd(1.5, 3), life: rnd(0.5, 0.9), color: pick(['#7df9ff', '#ff6bd6', '#ffffff', '#ffb86b']), shape: 'spark', glow: true });
        }
      },
      cleanup: stop,
    };
  },

  zeitreise(fx) {
    const COLORS = ['rgba(224,97,74,0.55)', 'rgba(47,163,154,0.55)', 'rgba(217,164,65,0.6)'];
    fx.ambient = (f, dt) => {
      if (Math.random() < dt / 2.5) f.add({ x: rnd(0, f.w), y: rnd(0, f.h), vx: rnd(-8, 8), vy: rnd(-8, 8), size: rnd(8, 16), vr: rnd(-0.6, 0.6), life: rnd(6, 10), color: pick(COLORS), shape: pick(['star8', 'star8', 'boomerang']) });
    };
    return {
      tick(x, y) {
        fx.add({ x, y, size: 34, vr: 3, life: 0.9, color: '#e0614a', shape: 'star8' });
        fx.add({ x, y, size: 50, life: 0.7, color: '#2fa39a', shape: 'ring' });
        for (let i = 0; i < 12; i++) {
          const a = rnd(0, Math.PI * 2);
          const v = rnd(120, 300);
          fx.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: 220, drag: 2, vr: rnd(-6, 6), size: rnd(5, 11), life: rnd(0.8, 1.3), color: pick(['#e0614a', '#2fa39a', '#d9a441']), shape: pick(['star8', 'boomerang', 'dot']) });
        }
      },
    };
  },

  regenbogen(fx) {
    fx.ambient = (f, dt) => {
      if (Math.random() < dt * 3) f.add({ x: rnd(0, f.w), y: rnd(0, f.h), vy: rnd(4, 14), size: rnd(1.6, 4.2), life: rnd(1.8, 3.2), color: pick(RAINBOW), shape: 'spark', twinkle: rnd(5, 10) });
    };
    return {
      tick(x, y) {
        for (let i = 0; i < 64; i++) {
          fx.add({ x, y, vx: rnd(-220, 220), vy: rnd(-520, -180), ay: 640, size: rnd(1.8, 4.4), vr: rnd(-4, 4), life: rnd(1.1, 1.9), color: pick(RAINBOW), shape: 'spark', twinkle: rnd(6, 12) });
        }
        for (let i = 0; i < 30; i++) {
          fx.add({ x: x + rnd(-120, 120), y: y - rnd(40, 160), vy: rnd(30, 80), wob: rnd(10, 30), wobF: 2, size: rnd(1, 2.2), life: rnd(1.5, 2.6), color: pick(RAINBOW), shape: 'dot', twinkle: 9 });
        }
      },
    };
  },

  unterwasser(fx, env) {
    fx.ambient = (f, dt) => {
      if (Math.random() < dt * 4) {
        const vy = -rnd(25, 60);
        f.add({ x: rnd(0, f.w), y: f.h + 10, vy, wob: rnd(14, 30), wobF: rnd(1.5, 3), size: rnd(2, 7), life: (f.h + 40) / -vy, shape: 'bubble' });
      }
    };
    const swim = () => {
      const rtl = Math.random() < 0.5;
      const school = Math.random() < 0.35;
      const color = pick(['#e07a5f', '#e0b04a', '#3d9a8b', '#5a7fb5', '#d98b9b']);
      const ms = rnd(14000, 22000);
      const top = rnd(14, 74);
      for (let i = 0; i < (school ? 4 : 1); i++) {
        flyer(env, `uw-fish ${rtl ? 'rtl' : ''} ${school ? 'small' : ''}`, fish(color), ms + i * 380, { '--top': `${top + (school ? rnd(-5, 5) : 0)}vh`, '--lift': `${rnd(-6, 6)}vh`, 'animation-delay': `${i * 260}ms` });
      }
    };
    const stopFish = every(12, 26, swim, 1.5);
    const stopJelly = every(50, 90, () => flyer(env, 'uw-jelly', JELLY, 26000, { '--left': `${rnd(8, 86)}vw` }), 22);
    return {
      tick(x, y) {
        for (let i = 0; i < 20; i++) fx.add({ x: x + rnd(-10, 10), y: y + rnd(-6, 6), vy: -rnd(60, 170), vx: rnd(-20, 20), wob: rnd(14, 34), wobF: rnd(2, 4), size: rnd(2, 6.5), life: rnd(1.6, 3), shape: 'bubble' });
      },
      cleanup: () => { stopFish(); stopJelly(); },
    };
  },

  stummfilm(fx, env) {
    // grain: a small noise tile, new every few frames
    const tile = document.createElement('canvas');
    tile.width = tile.height = 160;
    const tc = tile.getContext('2d')!;
    const img = tc.createImageData(160, 160);
    let frame = 0;
    fx.backdrop = (c, f) => {
      if (frame++ % 3 === 0) {
        for (let i = 0; i < img.data.length; i += 4) {
          const v = Math.random() * 255;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
          img.data[i + 3] = 30;
        }
        tc.putImageData(img, 0, 0);
      }
      const pat = c.createPattern(tile, 'repeat');
      if (pat) {
        c.save();
        c.globalAlpha = 0.55;
        c.fillStyle = pat;
        c.translate(rnd(0, 160), rnd(0, 160));
        c.fillRect(-160, -160, f.w + 320, f.h + 320);
        c.restore();
      }
      // scratches on the film
      if (Math.random() < 0.12) {
        c.save();
        c.strokeStyle = `rgba(${Math.random() < 0.5 ? '30,25,20' : '255,250,240'},${rnd(0.15, 0.4)})`;
        c.lineWidth = rnd(0.6, 1.6);
        const x = rnd(0, f.w);
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + rnd(-6, 6), f.h);
        c.stroke();
        c.restore();
      }
      if (Math.random() < 0.04) {
        c.save();
        c.fillStyle = 'rgba(30,25,20,0.35)';
        c.beginPath();
        c.arc(rnd(0, f.w), rnd(0, f.h), rnd(1, 3.5), 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    };
    let lastCard = 0;
    return {
      tick(x, y) {
        for (let i = 0; i < 10; i++) {
          const a = rnd(0, Math.PI * 2);
          fx.add({ x, y, vx: Math.cos(a) * rnd(40, 120), vy: Math.sin(a) * rnd(40, 120), drag: 2, size: rnd(1, 2.2), life: 0.7, color: '#f4efe4', shape: 'spark' });
        }
        if (Date.now() - lastCard < 20000) return;
        lastCard = Date.now();
        const el = document.createElement('div');
        el.className = 'sf-card';
        el.innerHTML = `<div class="sf-frame"><span class="sf-orn">❦</span><p></p><span class="sf-orn down">❦</span></div>`;
        el.querySelector('p')!.textContent = pick(INTERTITLES);
        env.layer.appendChild(el);
        setTimeout(() => el.remove(), 2100);
      },
    };
  },

  garten(fx, env) {
    const flies = Array.from({ length: 4 }, (_, i) => {
      const el = document.createElement('div');
      el.className = 'gd-butterfly';
      el.innerHTML = BUTTERFLY(['#e3a35a', '#9fb7e0', '#d98b9b', '#b8a0d8'][i]);
      env.layer.appendChild(el);
      return { el, a: rnd(0, 100), b: rnd(0, 100), s: rnd(0.05, 0.09) };
    });
    fx.ambient = (f, dt, t) => {
      for (const b of flies) {
        const x = f.w * (0.5 + 0.42 * Math.sin(t * b.s + b.a) * Math.cos(t * b.s * 0.7 + b.b));
        const y = f.h * (0.45 + 0.38 * Math.sin(t * b.s * 1.3 + b.b) + 0.04 * Math.sin(t * 2.1 + b.a));
        const dx = Math.cos(t * b.s + b.a);
        b.el.style.transform = `translate(${x}px, ${y}px) scaleX(${dx < 0 ? -1 : 1}) rotate(${Math.sin(t * 1.7 + b.a) * 12}deg)`;
      }
      if (Math.random() < dt / 1.6) f.add({ x: rnd(0, f.w), y: -10, vy: rnd(18, 40), vx: rnd(-10, 10), wob: rnd(20, 40), wobF: rnd(1, 2), vr: rnd(-2, 2), size: rnd(3, 5.5), life: 14, color: pick(['#f2c4cf', '#f7e3e8', '#f3d9a6', '#e6b3c8']), shape: 'petal' });
    };
    return {
      tick(x, y) {
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * Math.PI * 2;
          const v = rnd(60, 160);
          fx.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: 60, drag: 2.2, vr: rnd(-5, 5), size: rnd(3, 5.5), life: rnd(1, 1.8), color: pick(['#f2a7b8', '#f7c8a0', '#d6a5e0', '#f3dd7a']), shape: 'petal' });
        }
        fx.add({ x, y, size: 7, life: 1.1, color: '#e98aa2', shape: 'heart', vy: -40 });
      },
      cleanup: () => flies.forEach((b) => b.el.remove()),
    };
  },
};

const INTERTITLES = [
  'Und sie hakte ab!',
  'Erledigt! Das Publikum tobt.',
  'Später, am selben Tag …',
  'Ein Haken – wie gemalt.',
  'Die Liste erbebt.',
  'Wieder eins weniger. Applaus!',
  'Niemand hatte damit gerechnet.',
  'Und das Orchester spielt einen Tusch.',
];

// --- the arrival, once per device ---------------------------------------------------------

type IntroPlay = (fx: Fx, el: HTMLElement, reveal: () => void) => { ms: number; cleanup?: () => void };

function Intro(props: { kind: SpecialKey; gift: Gift; reveal: () => void; done: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [title, setTitle] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const finished = useRef(false);
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    props.reveal();
    setLeaving(true);
    setTimeout(props.done, 450);
  };
  useEffect(() => {
    const calm = lessMotion();
    const fx = new Fx(canvas.current!);
    let cleanup: (() => void) | undefined;
    let ms = 0;
    if (calm) {
      props.reveal();
    } else {
      fx.start();
      const r = INTROS[props.kind](fx, box.current!, props.reveal);
      ms = r.ms;
      cleanup = r.cleanup;
    }
    const t1 = setTimeout(() => setTitle(true), ms);
    const t2 = setTimeout(finish, ms + 3200);
    return () => { clearTimeout(t1); clearTimeout(t2); fx.stop(); cleanup?.(); props.reveal(); };
  }, []);
  return (
    <div class={`special-intro si-${props.kind} ${leaving ? 'leaving' : ''}`} ref={box} onClick={finish} role="status" aria-live="polite">
      <canvas class="special-canvas" ref={canvas} />
      {title && (
        <div class={`special-title st-${props.kind}`}>
          <span class="special-title-main">{TITLES[props.kind]}</span>
          <small>{until(props.gift)}</small>
        </div>
      )}
    </div>
  );
}

function stage(el: HTMLElement, html: string, cls: string): HTMLElement {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  el.appendChild(d);
  return d;
}

const deskClass = (cls: string, on: boolean) => document.querySelector('.desk')?.classList.toggle(cls, on);

const INTROS: Record<SpecialKey, IntroPlay> = {
  schneekugel(fx, el, reveal) {
    reveal();
    stage(el, '', 'sg-dome intro');
    stage(el, '', 'sg-shine intro');
    deskClass('sg-shake-long', true);
    for (let i = 0; i < 420; i++) {
      fx.add({ x: rnd(0, fx.w), y: fx.h + rnd(0, 80), vx: rnd(-200, 200), vy: rnd(-900, -300), ay: 260, drag: 0.8, wob: rnd(10, 40), wobF: rnd(0.5, 1.6), size: rnd(1.5, 4.5), life: rnd(5, 8), color: 'rgba(255,255,255,0.97)', shape: 'flake' });
    }
    const t = setTimeout(() => deskClass('sg-shake-long', false), 1600);
    return { ms: 1500, cleanup: () => { clearTimeout(t); deskClass('sg-shake-long', false); } };
  },

  weltraum(fx, el, reveal) {
    const warp = stage(el, '', 'sp-warp');
    let t = 0;
    fx.ambient = (f, dt) => {
      t += dt;
      if (t > 2.1) return;
      const n = Math.floor(dt * (80 + t * 260));
      for (let i = 0; i < n; i++) {
        const a = rnd(0, Math.PI * 2);
        const d = rnd(10, 80);
        const sp = rnd(60, 160);
        f.add({ x: f.w / 2 + Math.cos(a) * d, y: f.h / 2 + Math.sin(a) * d, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ax: Math.cos(a) * 2600, ay: Math.sin(a) * 2600, size: rnd(14, 40), life: rnd(0.7, 1.2), color: pick(['#ffffff', '#cfe7ff', '#7df9ff']), shape: 'streak', glow: true });
      }
    };
    const t1 = setTimeout(() => {
      reveal();
      warp.classList.add('out');
      stage(el, SHIP, 'sp-flyer sp-ship big');
    }, 2200);
    return { ms: 3000, cleanup: () => clearTimeout(t1) };
  },

  zeitreise(fx, el, reveal) {
    const hole = stage(el, '<div class="tr-disc"></div><div class="tr-core"></div>', 'tr-hole');
    deskClass('tr-swallow', true);
    let t = 0;
    fx.ambient = (f, dt) => {
      t += dt;
      if (t > 2.4) return;
      for (let i = 0; i < dt * 140; i++) {
        const a = rnd(0, Math.PI * 2);
        const d = Math.max(f.w, f.h) * rnd(0.45, 0.7);
        const x = f.w / 2 + Math.cos(a) * d;
        const y = f.h / 2 + Math.sin(a) * d;
        // pulled in, around and around
        const tx = -Math.sin(a) * 260;
        const ty = Math.cos(a) * 260;
        f.add({ x, y, vx: tx - Math.cos(a) * 120, vy: ty - Math.sin(a) * 120, ax: -Math.cos(a) * 520, ay: -Math.sin(a) * 520, size: rnd(1, 3), life: rnd(1.2, 1.8), color: pick(['#2b2b30', '#55555d', '#9b978d']), shape: 'dot' });
      }
    };
    const t1 = setTimeout(() => {
      reveal();
      deskClass('tr-swallow', false);
      deskClass('tr-spit', true);
      hole.classList.add('out');
      for (let i = 0; i < 60; i++) {
        const a = rnd(0, Math.PI * 2);
        const v = rnd(200, 700);
        fx.add({ x: fx.w / 2, y: fx.h / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.6, vr: rnd(-6, 6), size: rnd(8, 20), life: rnd(1.2, 2), color: pick(['#e0614a', '#2fa39a', '#d9a441']), shape: pick(['star8', 'star8', 'boomerang']) });
      }
    }, 2700);
    const t2 = setTimeout(() => deskClass('tr-spit', false), 4000);
    return { ms: 3300, cleanup: () => { clearTimeout(t1); clearTimeout(t2); deskClass('tr-swallow', false); deskClass('tr-spit', false); } };
  },

  regenbogen(fx, el, reveal) {
    reveal();
    stage(el, `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMax meet">${RAINBOW.map((c, i) => `<path d="M ${20 + i * 9} 214 A ${180 - i * 9} ${180 - i * 9} 0 0 1 ${380 - i * 9} 214" stroke="${c}" style="animation-delay:${i * 90}ms"/>`).join('')}</svg>`, 'rb-big');
    const t1 = setTimeout(() => {
      for (let i = 0; i < 260; i++) fx.add({ x: rnd(0, fx.w), y: rnd(-fx.h * 0.4, 0), vy: rnd(120, 260), wob: rnd(10, 40), wobF: rnd(1, 3), vr: rnd(-3, 3), size: rnd(1.6, 4.5), life: rnd(3, 5), color: pick(RAINBOW), shape: 'spark', twinkle: rnd(6, 12) });
    }, 900);
    return { ms: 1800, cleanup: () => clearTimeout(t1) };
  },

  unterwasser(fx, el, reveal) {
    const water = stage(el, `<svg class="uw-wave" viewBox="0 0 1200 60" preserveAspectRatio="none"><path d="M0 30 Q 75 0 150 30 T 300 30 T 450 30 T 600 30 T 750 30 T 900 30 T 1050 30 T 1200 30 L 1200 60 L 0 60 Z"/></svg><div class="uw-body"></div>`, 'uw-rise');
    const t1 = setTimeout(() => {
      reveal();
      for (let i = 0; i < 160; i++) fx.add({ x: rnd(0, fx.w), y: fx.h + rnd(0, 200), vy: -rnd(120, 340), wob: rnd(14, 40), wobF: rnd(2, 4), size: rnd(2, 9), life: rnd(2.5, 4.5), shape: 'bubble' });
    }, 1300);
    const t2 = setTimeout(() => water.classList.add('out'), 1900);
    return { ms: 2400, cleanup: () => { clearTimeout(t1); clearTimeout(t2); } };
  },

  stummfilm(_fx, el, reveal) {
    const leader = stage(el, '<div class="sf-ring"></div><div class="sf-cross"></div><span class="sf-num">3</span>', 'sf-leader');
    const num = leader.querySelector('.sf-num')!;
    const ts = [
      setTimeout(() => { num.textContent = '2'; }, 800),
      setTimeout(() => { num.textContent = '1'; }, 1600),
      setTimeout(() => { reveal(); leader.classList.add('out'); }, 2400),
    ];
    return { ms: 2500, cleanup: () => ts.forEach(clearTimeout) };
  },

  garten(fx, el, reveal) {
    reveal();
    stage(el, '', 'gd-intro-light');
    for (let i = 0; i < 260; i++) fx.add({ x: rnd(0, fx.w), y: rnd(-fx.h * 0.8, -10), vy: rnd(90, 180), vx: rnd(-20, 20), wob: rnd(20, 50), wobF: rnd(1, 2.4), vr: rnd(-3, 3), size: rnd(4.5, 9), life: 9, color: pick(['#f2c4cf', '#f7e3e8', '#f3d9a6', '#e6b3c8', '#d6a5e0']), shape: 'petal' });
    return { ms: 1700 };
  },
};
