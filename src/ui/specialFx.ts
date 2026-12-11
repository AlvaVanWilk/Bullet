// A small particle canvas for the specials of a surprise package (Specials.tsx).
// Over the whole window, nothing to tap (pointer-events: none), stops with its scene.

export type Shape = 'flake' | 'dot' | 'spark' | 'bubble' | 'petal' | 'streak' | 'ring' | 'star8' | 'boomerang' | 'heart';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  life: number;
  age: number;
  size: number;
  color: string;
  shape: Shape;
  rot: number;
  vr: number;
  /** sideways wobble (px/s) and how fast */
  wob: number;
  wobF: number;
  phase: number;
  /** drag (per second, 0: none) */
  drag: number;
  /** glow (draws additively) */
  glow: boolean;
  /** twinkles (alpha flickers) */
  twinkle: number;
}

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

export class Fx {
  ps: Particle[] = [];
  w = 0;
  h = 0;
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private last = 0;
  private dpr = Math.min(2, window.devicePixelRatio || 1);
  /** called each frame (seconds since the last), to let things come by themselves */
  ambient: ((fx: Fx, dt: number, t: number) => void) | null = null;
  /** drawn under the particles each frame */
  backdrop: ((ctx: CanvasRenderingContext2D, fx: Fx, t: number) => void) | null = null;
  limit = 900;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    window.addEventListener('resize', this.resize);
  }

  resize = () => {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
  };

  start() {
    const frame = (ms: number) => {
      const dt = Math.min(0.05, this.last ? (ms - this.last) / 1000 : 0.016);
      this.last = ms;
      // a hidden page: nothing to draw
      if (document.visibilityState === 'visible') this.step(dt, ms / 1000);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
  }

  add(p: Partial<Particle> & { x: number; y: number }) {
    if (this.ps.length >= this.limit) this.ps.shift();
    this.ps.push({
      vx: 0, vy: 0, ax: 0, ay: 0, life: 2, age: 0, size: 3, color: '#fff', shape: 'dot', rot: rnd(0, Math.PI * 2), vr: 0,
      wob: 0, wobF: 1, phase: rnd(0, 6.28), drag: 0, glow: false, twinkle: 0, ...p,
    });
  }

  private step(dt: number, t: number) {
    this.ambient?.(this, dt, t);
    const c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    this.backdrop?.(c, this, t);
    const keep: Particle[] = [];
    for (const p of this.ps) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vx += p.ax * dt;
      p.vy += p.ay * dt;
      if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; }
      p.x += p.vx * dt + (p.wob ? Math.sin(p.age * p.wobF + p.phase) * p.wob * dt : 0);
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.y > this.h + 60 || p.y < -200 || p.x < -200 || p.x > this.w + 200) continue;
      keep.push(p);
      this.draw(c, p);
    }
    this.ps = keep;
  }

  private draw(c: CanvasRenderingContext2D, p: Particle) {
    const k = p.age / p.life;
    let a = k < 0.12 ? k / 0.12 : k > 0.7 ? (1 - k) / 0.3 : 1;
    if (p.twinkle) a *= 0.55 + 0.45 * Math.sin(p.age * p.twinkle + p.phase);
    if (a <= 0.01) return;
    c.save();
    c.globalAlpha = Math.min(1, a);
    c.globalCompositeOperation = p.glow ? 'lighter' : 'source-over';
    c.translate(p.x, p.y);
    c.rotate(p.rot);
    c.fillStyle = p.color;
    c.strokeStyle = p.color;
    const s = p.size;
    switch (p.shape) {
      case 'flake': {
        // white, with a faint bluish shade around it (snow has to show on white paper too)
        const g = c.createRadialGradient(0, 0, 0, 0, 0, s * 1.6);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.45, p.color);
        g.addColorStop(0.62, 'rgba(110,138,185,0.42)');
        g.addColorStop(1, 'rgba(120,145,190,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, s * 1.6, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'dot':
        c.beginPath();
        c.arc(0, 0, s, 0, Math.PI * 2);
        c.fill();
        break;
      case 'spark': {
        // a four-pointed glint
        c.beginPath();
        c.moveTo(0, -s * 2.2);
        c.quadraticCurveTo(s * 0.18, -s * 0.18, s * 2.2, 0);
        c.quadraticCurveTo(s * 0.18, s * 0.18, 0, s * 2.2);
        c.quadraticCurveTo(-s * 0.18, s * 0.18, -s * 2.2, 0);
        c.quadraticCurveTo(-s * 0.18, -s * 0.18, 0, -s * 2.2);
        c.fill();
        break;
      }
      case 'star8': {
        // an atomic starburst: long and short rays
        c.lineWidth = Math.max(1, s * 0.16);
        c.lineCap = 'round';
        c.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (i * Math.PI) / 4;
          const r = i % 2 ? s * 0.55 : s;
          c.moveTo(Math.cos(ang) * s * 0.15, Math.sin(ang) * s * 0.15);
          c.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        c.stroke();
        c.beginPath();
        c.arc(0, 0, s * 0.14, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'boomerang':
        c.lineWidth = Math.max(2, s * 0.32);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(-s, s * 0.3);
        c.quadraticCurveTo(0, -s * 0.9, s, s * 0.3);
        c.stroke();
        break;
      case 'bubble':
        c.lineWidth = Math.max(0.8, s * 0.12);
        c.strokeStyle = 'rgba(255,255,255,0.85)';
        c.fillStyle = 'rgba(200,240,255,0.12)';
        c.beginPath();
        c.arc(0, 0, s, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.beginPath();
        c.arc(-s * 0.35, -s * 0.35, s * 0.28, Math.PI, Math.PI * 1.6);
        c.stroke();
        break;
      case 'petal':
        c.beginPath();
        c.ellipse(0, 0, s, s * 0.48, 0, 0, Math.PI * 2);
        c.fill();
        break;
      case 'heart':
        c.beginPath();
        c.moveTo(0, s * 0.9);
        c.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.6, -s * 1.1, 0, -s * 0.35);
        c.bezierCurveTo(s * 0.6, -s * 1.1, s * 1.4, -s * 0.1, 0, s * 0.9);
        c.fill();
        break;
      case 'streak': {
        c.rotate(-p.rot);
        const sp = Math.hypot(p.vx, p.vy) || 1;
        const len = s * (1 + sp / 300);
        c.lineWidth = Math.max(1, s * 0.08);
        c.lineCap = 'round';
        const g = c.createLinearGradient(0, 0, (-p.vx / sp) * len, (-p.vy / sp) * len);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.strokeStyle = g;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo((-p.vx / sp) * len, (-p.vy / sp) * len);
        c.stroke();
        break;
      }
      case 'ring':
        c.lineWidth = Math.max(1, s * 0.06 * (1 - k));
        c.beginPath();
        c.arc(0, 0, s * (0.2 + k), 0, Math.PI * 2);
        c.stroke();
        break;
    }
    c.restore();
  }
}

/** Where the last tap or click was (a box just ticked is under it). */
export const lastPointer = { x: 0, y: 0, at: 0 };
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => { lastPointer.x = e.clientX; lastPointer.y = e.clientY; lastPointer.at = Date.now(); }, true);
}

export const lessMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
