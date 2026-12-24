/**
 * How much this computer gets to draw. Three levels, picked from the graphics card on the first visit, and small steps
 * down from there while real frames come too slowly. What a level cannot change while playing (simpler shaders, no
 * passes over the whole picture) is settled when the page loads. governor.ts decides when to take a step, down or up.
 */
import { Governor } from './governor';

export type Level = 'low' | 'medium' | 'high';
export type Choice = Level | 'auto';

/** What may change at any moment. View, land and the rest read it every time they use it. */
export interface Settings {
  /** Pixels of the 3D picture for each pixel of the page, at most, and the share of them that is drawn. */
  sharp: number;
  size: number;
  /** Pixels of the 3D picture in all, in millions, at most. */
  pixels: number;
  /** Smoothing of edges, where the 3D picture goes through post.ts. */
  samples: number;
  /** Soft shade in corners, and twice the steps through the mist. */
  fine: boolean;
  /** Pixels along one side of the moon's shadow, and in how many frames it is drawn once. */
  shadow: number;
  every: number;
  /** Share of the grass. */
  grass: number;
  /** How far things are drawn, and how far in full detail, against the best. */
  reach: number;
}

const LEVELS: Record<Level, Settings> = {
  high: { sharp: 1.5, size: 1, pixels: 9, samples: 4, fine: true, shadow: 2048, every: 2, grass: 1, reach: 1 },
  medium: { sharp: 1.25, size: 1, pixels: 1.6, samples: 2, fine: false, shadow: 1536, every: 2, grass: 0.8, reach: 0.85 },
  low: { sharp: 1, size: 1, pixels: 0.85, samples: 0, fine: false, shadow: 1024, every: 2, grass: 0.6, reach: 0.7 },
};
/** Phones have small sharp screens, and always draw the simple version. */
const PHONES: Record<Level, Settings> = {
  high: { sharp: 1.5, size: 1, pixels: 1.2, samples: 0, fine: false, shadow: 1024, every: 1, grass: 1, reach: 1 },
  medium: { sharp: 1.25, size: 1, pixels: 0.65, samples: 0, fine: false, shadow: 1024, every: 2, grass: 0.8, reach: 0.85 },
  low: { sharp: 1, size: 1, pixels: 0.42, samples: 0, fine: false, shadow: 768, every: 3, grass: 0.6, reach: 0.7 },
};
/** The steps down, each on top of the one before: fewer pixels first, then what is missed least. */
const STEPS: { size?: number; to?: Partial<Omit<Settings, 'size'>> }[] = [
  {}, { size: 0.87 }, { size: 0.76, to: { fine: false } }, { to: { shadow: 1024, every: 2, samples: 2 } }, { to: { grass: 0.6, reach: 0.8 } },
  { size: 0.67 }, { to: { every: 3, shadow: 768, grass: 0.4, reach: 0.62 } }, { size: 0.58, to: { samples: 0 } }, { size: 0.5, to: { reach: 0.5, grass: 0.25 } },
];

const ORDER: Level[] = ['low', 'medium', 'high'];
const page = typeof window !== 'undefined' && typeof document !== 'undefined';
const params = new URLSearchParams(page ? location.search : '');
export const PHONE = page && matchMedia('(hover: none) and (pointer: coarse)').matches;

/** `best`: the highest level it may still try. `raised`: this one is such a try. */
interface Kept { choice: Choice; level?: Level; step?: number; card?: string; best?: Level; raised?: boolean }
function recall(): Kept {
  try {
    // What the first version saved could be far too low, so only the choice itself is taken from it.
    const saved = localStorage.getItem('quality2');
    return { choice: 'auto', ...(saved ? JSON.parse(saved) : { choice: JSON.parse(localStorage.getItem('quality') ?? '{}').choice ?? 'auto' }) };
  } catch { return { choice: 'auto' }; }
}
const kept = recall();
// Whatever was saved, by us or not: a level that does not exist would leave the picture without a size.
if (kept.choice !== 'auto' && !ORDER.includes(kept.choice)) kept.choice = 'auto';
if (!ORDER.includes(kept.level as Level)) kept.level = undefined;
if (!Number.isInteger(kept.step) || kept.step! < 0 || kept.step! >= STEPS.length) kept.step = 0;
const keep = () => { try { localStorage.setItem('quality2', JSON.stringify(kept)); } catch { /* A private window: it guesses again next time. */ } };

// --- The first guess ------------------------------------------------------------------------------

/** Cards by name, first match wins. What is not here is judged by the timing alone. */
const CARDS: [RegExp, Level][] = [
  [/swiftshader|llvmpipe|softpipe|basic render|software/i, 'low'],
  // Firefox only names families: "Intel(R) HD Graphics, or similar".
  [/intel.*\barc\b/i, 'medium'], [/iris.*xe|iris.*plus|iris.*pro/i, 'medium'], [/intel/i, 'low'],
  [/geforce.*(rtx|gtx 1[0-9]|gtx 9[5-9]|gtx [2-9]0{2}\b)|quadro rtx|rtx a?\d/i, 'high'], [/nvidia|geforce|quadro/i, 'medium'],
  [/radeon.*(rx|pro [5w]|vii)|radeon r9/i, 'high'], [/radeon.*(vega (6|7|8|9|1\d)|[67][6-9]0m|8[4-9]0m)/i, 'medium'], [/radeon.*(r[2-7]|hd|vega 3)/i, 'low'], [/radeon|amd/i, 'medium'],
  [/apple/i, 'high'],
  [/adreno.*\b([2-5]\d\d|6[01]\d)\b/i, 'low'], [/adreno.*\b6[2-4]\d\b/i, 'medium'], [/adreno/i, 'high'],
  [/mali-(4|t|g3|g5|g61)/i, 'low'], [/mali-g(6|7[1-7])/i, 'medium'], [/mali|immortalis|xclipse/i, 'high'], [/powervr|videocore/i, 'low'],
];
export const levelOf = (card: string): Level | undefined => CARDS.find(([name]) => name.test(card))?.[1];

/** The card's name, and how many milliseconds it takes over a small heavy picture. */
function probe(): { card: string; ms: number } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return { card: '', ms: 0 };
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const card = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const program = gl.createProgram();
  for (const [kind, code] of [
    [gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }'],
    [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; out vec4 c; void main() { vec3 p = gl_FragCoord.xyx * 0.01; for (int i = 0; i < 48; i++) p = fract(p * 1.3 + dot(p, p.yzx + 19.2)); c = vec4(p, 1.0); }'],
  ] as const) {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, code);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  const pixel = new Uint8Array(4);
  const draw = (n: number) => {
    for (let i = 0; i < n; i++) gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Asking for a pixel waits until the card is done.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  };
  draw(1);
  const from = performance.now();
  draw(12);
  const ms = performance.now() - from;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { card, ms };
}

function guess(): Level {
  const { card, ms } = probe();
  kept.card = card;
  const nav = navigator as Navigator & { deviceMemory?: number };
  let at = ORDER.indexOf(levelOf(card) ?? (ms > 14 ? 'low' : ms > 5 ? 'medium' : 'high'));
  // A name can promise more than there is: a card shared with others, or an old family under a new name.
  if (ms > 30) at = 0;
  else if (ms > 14) at = Math.min(at, 1);
  if ((nav.deviceMemory ?? 8) <= 2 || (nav.hardwareConcurrency ?? 8) <= 2) at = 0;
  else if ((nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency ?? 8) <= 4) at = Math.min(at, 1);
  return ORDER[at];
}

/** Scripts get the same picture every time: the best, never changing, unless the address says otherwise (?quality=low, ?quality=auto). */
const asked = params.has('test') ? (params.get('quality') ?? 'high') : params.get('quality');
const fixed = ORDER.includes(asked as Level) ? (asked as Level) : undefined;
if (page && !fixed && kept.choice === 'auto' && !kept.level) {
  kept.level = guess();
  keep();
}
/** The level this page was loaded with. */
export const LEVEL: Level = fixed ?? (kept.choice === 'auto' ? kept.level ?? 'high' : kept.choice);
/** Simpler shaders, fewer lamps, and nothing drawn over the whole picture. */
export const PLAIN = PHONE || LEVEL === 'low';

// --- While playing ----------------------------------------------------------------------------------

/** Seconds a frame may take. */
const SLOW = PHONE ? 1 / 29 : 1 / 44;
/** The 3D picture never gets fewer pixels than this, in millions, or nobody could tell a friend from the killer. */
const LEAST = PHONE ? 0.24 : 0.4;

class Quality {
  /** Read it fresh each time. The object stays, its numbers change. */
  readonly now: Settings = { ...LEVELS.high };
  /** Counts up whenever something in `now` changed. */
  version = 0;
  private level = LEVEL;
  // Each visit tries one step better than the last one ended with.
  private governor = this.fresh(!fixed && kept.choice === 'auto' ? Math.max(0, (kept.step ?? 0) - 1) : 0);

  constructor() {
    this.apply();
    if (page) document.addEventListener('visibilitychange', () => this.governor.calm(4));
  }

  private fresh(step: number): Governor {
    let size = 1;
    return new Governor(Math.min(step, STEPS.length - 1), STEPS.map((s) => ({ size: (size = s.size ?? size), more: !!s.to })), SLOW);
  }
  private get step(): number { return this.governor.step; }

  /** Medium and high stay as chosen. The lowest may still give up pixels, or it would be no help. */
  private get free(): boolean { return !fixed && (kept.choice === 'auto' || kept.choice === 'low'); }

  private apply(): void {
    const s = { ...(PHONE ? PHONES : LEVELS)[this.level] };
    for (const { size: k, to } of STEPS.slice(0, this.step + 1)) {
      s.size = k ?? s.size;
      if (!to) continue;
      for (const key of ['samples', 'shadow', 'grass', 'reach'] as const) if (to[key] !== undefined) s[key] = Math.min(s[key], to[key]);
      if (to.every) s.every = Math.max(s.every, to.every);
      if (to.fine === false) s.fine = false;
    }
    Object.assign(this.now, s);
    this.version++;
  }

  /** How many pixels to draw for each pixel of a page of this size. */
  ratio(width: number, height: number, screen = devicePixelRatio): number {
    const { sharp, pixels, size } = this.now;
    const area = Math.max(1, width * height) / 1e6;
    return Math.max(Math.min(screen, 1, Math.sqrt(LEAST / area)), size * Math.min(screen, sharp, Math.sqrt(pixels / area)));
  }

  /** Call once for each frame of a match: seconds since the last one, and how many of them the page itself was busy. */
  frame(dt: number, busy = 0): void {
    if (!this.free || (page && document.hidden)) return;
    const { governor } = this;
    if (governor.frame(dt, busy)) this.apply();
    this.remember();
  }
  /** Seconds the card worked on a frame. fit.ts measures it now and then. */
  card(seconds: number): void {
    this.governor.card(seconds);
  }
  /** Another island: the first seconds after loading say nothing. */
  between(): void {
    this.governor.calm(5);
  }

  /** For the next visit. */
  private remember(): void {
    if (kept.choice !== 'auto' || !kept.level) return;
    const { settled, hopeless, idle } = this.governor;
    const at = ORDER.indexOf(this.level);
    let next = { level: this.level, step: settled };
    if (hopeless > 60 && at > 0) next = { level: ORDER[at - 1], step: 0 };
    // Doing very well for two minutes: start a level higher next time, a few steps down.
    else if (idle > 120 && at < ORDER.length - 1 && (kept.best === undefined || at < ORDER.indexOf(kept.best))) next = { level: ORDER[at + 1], step: 4 };
    if (next.level === kept.level && next.step === (kept.step ?? 0)) return;
    // What came back down is not tried again before a new first guess.
    if (ORDER.indexOf(next.level) < at) kept.best = kept.raised ? next.level : undefined;
    kept.raised = ORDER.indexOf(next.level) > at || (kept.raised && next.level === this.level);
    Object.assign(kept, next);
    keep();
  }

  /** For the menu. A choice counts at once as far as it can, and fully after the page is loaded again (see `pending`). */
  get choice(): Choice { return kept.choice; }
  choose(choice: Choice): void {
    if (choice === 'auto') Object.assign(kept, { level: guess(), step: 0, best: undefined, raised: false });
    kept.choice = choice;
    keep();
    this.level = choice === 'auto' ? kept.level! : choice;
    this.governor = this.fresh(0);
    this.apply();
  }
  /** The choice also needs other shaders than this page has. Load it again when nobody is playing. */
  get pending(): boolean { return !PHONE && PLAIN !== (this.level === 'low'); }
  get about() { return { level: this.level, step: this.step, plain: PLAIN, card: kept.card, ...this.now }; }
}
export const quality = new Quality();
