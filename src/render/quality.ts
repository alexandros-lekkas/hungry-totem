/**
 * How much this computer gets to draw. Three levels, picked on the first visit from how fast the graphics card is, and steps down
 * from there. What a level cannot change while playing (simpler shaders, no passes over the whole picture) is settled when the page
 * loads. The Governor of three-speedrun decides when to take a step. The first step is worked out before the first match: from a
 * short try-out when the page opens, then from the menu's own picture, then from the match itself while the card with your role
 * still covers it.
 */
import { Governor, type QualityStep } from 'three-speedrun';

export type Level = 'low' | 'medium' | 'high' | 'ultra';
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
  /** Very few pixels: the last steps of the weakest machines. */
  few: boolean;
}

const LEVELS: Record<Level, Settings> = {
  high: { sharp: 1.5, size: 1, pixels: 9, samples: 4, fine: true, shadow: 2048, every: 2, grass: 1, reach: 1, few: false },
  medium: { sharp: 1.25, size: 1, pixels: 1.6, samples: 2, fine: false, shadow: 1536, every: 2, grass: 0.8, reach: 0.85, few: false },
  low: { sharp: 1, size: 1, pixels: 0.85, samples: 0, fine: false, shadow: 1024, every: 2, grass: 0.6, reach: 0.7, few: false },
  ultra: { sharp: 1.5, size: 1, pixels: 3.7, samples: 4, fine: true, shadow: 4096, every: 2, grass: 1, reach: 1, few: false },
};
/** Phones have small sharp screens, and always draw the simple version. */
const PHONES: Record<Level, Settings> = {
  high: { sharp: 1.5, size: 1, pixels: 1.2, samples: 0, fine: false, shadow: 1024, every: 2, grass: 1, reach: 1, few: false },
  medium: { sharp: 1.25, size: 1, pixels: 0.65, samples: 0, fine: false, shadow: 1024, every: 2, grass: 0.8, reach: 0.85, few: false },
  low: { sharp: 1, size: 1, pixels: 0.42, samples: 0, fine: false, shadow: 768, every: 3, grass: 0.6, reach: 0.7, few: false },
  ultra: { sharp: 1.5, size: 1, pixels: 1.2, samples: 0, fine: false, shadow: 1024, every: 2, grass: 1, reach: 1, few: false },
};
/** What goes, each on top of the one before: fewer pixels first, then what is missed least. */
const LESS: { size?: number; to?: Partial<Omit<Settings, 'size'>> }[] = [
  {}, { size: 0.87 }, { size: 0.76, to: { fine: false } }, { to: { shadow: 1024, every: 2, samples: 2 } }, { to: { grass: 0.6, reach: 0.8 } },
  { size: 0.67 }, { to: { every: 3, shadow: 768, grass: 0.4, reach: 0.62 } }, { size: 0.58, to: { samples: 0, few: true } }, { size: 0.5, to: { reach: 0.5, grass: 0.25 } },
];

/** Ultra has far more to give: pixels first, then its shadows and mirrors. */
const RICH: typeof LESS = [{}, { size: 0.92 }, { size: 0.84 }, { size: 0.77, to: { every: 3 } }, { size: 0.7, to: { shadow: 2048 } }, { to: { fine: false } }, { size: 0.6, to: { samples: 2, reach: 0.85 } }];
const listOf = (level: Level) => (level === 'ultra' ? RICH : LESS);

/** What the game chooses from by itself. Ultra is only ever chosen by hand. */
const ORDER: Level[] = ['low', 'medium', 'high'];
const page = typeof window !== 'undefined' && typeof document !== 'undefined';
const params = new URLSearchParams(page ? location.search : '');
export const PHONE = page && matchMedia('(hover: none) and (pointer: coarse)').matches;

/** One place on the way down: what has gone (`less`, up to there in LESS), and at every how many turns of the screen a picture comes. */
interface Rung extends QualityStep { less: number; turns: number; }
/** The last one that is still good to look at. What is left after it helps only a machine that cannot even do 30. */
const FAIR = 6;
/** What screens do, in turns a second. */
const SCREENS = [50, 60, 72, 75, 85, 90, 100, 120, 144, 165, 180, 240, 360];
/**
 * All places in the order they are tried, for a screen of `hz`. First about 60 pictures a second with less and less in them, and only
 * when that does not reach about 50, fewer pictures: every second or third turn of the screen, always the same, which looks calmer than
 * anything between 35 and 55. With more time for each they are sharp again. More than 60 only if nothing has to go for it.
 * `calm`: whether that is wanted. `whole`: somebody chose this quality, so nothing may go.
 */
export function ladder(hz: number, calm = true, whole = false): Rung[] {
  let full = 1;
  while (hz / full > 76) full++;
  if (hz / full < 49) full--;
  const rungs: Rung[] = [];
  const add = (turns: number, last: number) => {
    if (whole) last = 0;
    for (let less = 0; less <= last; less++) rungs.push({
      size: SIZES[less], gone: LESS.slice(0, less + 1).filter((l) => l.to).length, less, turns, even: turns > full,
      // The last one before pictures are left out may fall to about 50.
      slow: (turns / hz) * (turns === full && less === last ? Math.max(1.1, hz / turns / 49) : 1.1),
    });
  };
  for (let t = 1; t < full; t++) add(t, 0);
  add(full, calm ? FAIR : LESS.length - 1);
  if (!calm) return rungs;
  // 40 or 45 while little has to go for it, then about 30.
  let last = full + 1;
  while (hz / (last + 1) > 28) last++;
  for (let t = full + 1; t < last; t++) add(t, 3);
  add(last, LESS.length - 1);
  return rungs;
}
const sizesOf = (list: typeof LESS) => list.reduce<number[]>((all, { size }) => [...all, size ?? all.at(-1) ?? 1], []);
const SIZES = sizesOf(LESS), RICH_SIZES = sizesOf(RICH);
/** The same for Ultra. It never leaves out pictures: under 50 a second it gives something up, and what cannot do that is better off with high. */
function rich(hz: number): Rung[] {
  const plain = ladder(hz, true, true).filter((r) => !r.even);
  const { turns } = plain.pop()!;
  return [...plain, ...RICH.map((_, less) => ({
    size: RICH_SIZES[less], gone: RICH.slice(0, less + 1).filter((l) => l.to).length, less, turns, even: false,
    slow: less < RICH.length - 1 ? (turns / hz) * 1.1 : Math.max((turns / hz) * 1.1, 1 / 50),
  }))];
}

/** How steps are kept, so that one from an older version is not taken for another. */
const WAY = 2;
/** A step for the next visit, which may be on another screen: what had gone, and pictures a second. */
type Place = [less: number, rate: number];
/**
 * `step`: where the last visit settled, `loose`: the same without a plug. `speed`: the graphics card, against the one this was
 * measured on. `best`: the highest level it may still try. `raised`: this one is such a try.
 */
interface Kept { choice: Choice; way?: number; level?: Level; step?: Place; loose?: Place; speed?: number; /** Turned off: never fewer pictures on purpose. */ rough?: boolean; /** It has been needed here, so the switch is worth showing. */ calmed?: boolean; card?: string; best?: Level; raised?: boolean }
function recall(): Kept {
  try {
    // What the first version saved could be far too low, so only the choice itself is taken from it.
    const saved = localStorage.getItem('quality2');
    return { choice: 'auto', ...(saved ? JSON.parse(saved) : { choice: JSON.parse(localStorage.getItem('quality') ?? '{}').choice ?? 'auto' }) };
  } catch { return { choice: 'auto' }; }
}
const kept = recall();
// Whatever was saved, by us or not: a level that does not exist would leave the picture without a size.
if (kept.choice !== 'auto' && kept.choice !== 'ultra' && !ORDER.includes(kept.choice)) kept.choice = 'auto';
if (!ORDER.includes(kept.level as Level)) kept.level = undefined;
for (const k of ['step', 'loose'] as const) if (!Array.isArray(kept[k]) || kept[k]!.length !== 2 || !LESS[kept[k]![0]] || !(kept[k]![1] > 0)) kept[k] = undefined;
if (!Number.isFinite(kept.speed) || kept.speed! <= 0) kept.speed = undefined;
// Older versions guessed by the name alone and crept down step by step: guess again, once.
if (kept.way !== WAY) Object.assign(kept, { way: WAY, level: undefined, step: undefined, loose: undefined, speed: undefined, best: undefined, raised: undefined });
const keep = () => { try { localStorage.setItem('quality2', JSON.stringify(kept)); } catch { /* A private window: it guesses again next time. */ } };

/** Seconds a frame may take where nothing else is said: a mixture of 60 and 30 is already too slow. */
const SLOW = 1 / 54;
/** The 3D picture never gets fewer pixels than this, in millions, or nobody could tell a friend from the killer. On the last steps fewer must do. */
const LEAST = PHONE ? 0.24 : 0.4;
const LEAST_FEW = PHONE ? 0.16 : 0.24;
const FEW = LESS.findIndex((l) => l.to?.few);
/** The page in millions of its own pixels, and the screen's pixels for each. */
const pageOf = (): [area: number, screen: number] => (page && typeof innerWidth === 'number' ? [Math.max(0.05, (innerWidth * innerHeight) / 1e6), devicePixelRatio] : [1.05, 1]);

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

/** What one picture of a match takes on the card all this was measured on (speed 1), in milliseconds: in any case, and for each million pixels. */
const COST: Record<Level, [always: number, pixels: number]> = { high: [0.45, 1], medium: [0.37, 0.73], low: [0.15, 0.4], ultra: [0.8, 1.35] };
/** The set behind the menu takes this many times as long, at the same size. */
const MENU = 1.33;
/** Fillings of the small picture below that card manages in a millisecond. */
const PROBE = 100;

/** The card's name, and its speed: a small heavy picture, over and over until it takes long enough to be timed. 0 if it cannot be told. */
function probe(): { card: string; speed: number } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return { card: '', speed: 0 };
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
    const from = performance.now();
    for (let i = 0; i < n; i++) gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Asking for a pixel waits until the card is done.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return performance.now() - from;
  };
  draw(1);
  let speed = 0;
  // Many cards sleep and need a few milliseconds to wake, and the page is busy opening: the best run counts, and one slow run is no proof.
  const until = performance.now() + 60;
  for (let n = 4, long = 0; n <= 2048 && long < 2 && performance.now() < until;) {
    const ms = draw(n);
    if (ms >= 2) speed = Math.max(speed, n / ms / PROBE);
    if (ms < 7) n *= 2;
    else long++;
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { card, speed };
}

/** Millions of pixels in the 3D picture for a page of this size. */
const pixelsOf = (level: Level, less: number, area: number, screen: number): number => {
  const { sharp, pixels } = (PHONE ? PHONES : LEVELS)[level];
  const few = level === 'low' && less >= FEW;
  return Math.max(Math.min(area * Math.min(screen, 1) ** 2, few ? LEAST_FEW : LEAST), (level === 'ultra' ? RICH_SIZES : SIZES)[less] ** 2 * Math.min(area * Math.min(screen, sharp) ** 2, pixels));
};
/** Milliseconds a picture takes at speed 1. */
const costOf = (level: Level, less: number, area: number, screen: number): number => {
  const [always, each] = COST[level];
  const gone = listOf(level).slice(0, less + 1).filter((l) => l.to).length;
  return (always + each * pixelsOf(level, less, area, screen)) * (1 - 0.04 * gone);
};
/** Where to begin on a card of this speed. A little lower than it should manage: up is easier than down. */
function begin(level: Level, speed: number, rungs: Rung[], [area, screen] = pageOf()): number {
  const at = rungs.findIndex(({ slow = SLOW, less }) => costOf(level, less, area, screen) / speed <= slow * 1000 * 0.68);
  return at < 0 ? rungs.length - 1 : at;
}
/** Whether this level runs at the full rate here without giving up much. Beyond that the one below looks better. */
const suits = (level: Level, speed: number): boolean => begin(level, speed, ladder(60)) <= 2;

/** Drawn by the processor: the browser has no graphics card, or may not use it. */
export const SOFT = /swiftshader|llvmpipe|softpipe|basic render|software/i;

function guess(): Level {
  const { card, speed } = probe();
  kept.card = card;
  kept.speed = speed || undefined;
  kept.step = kept.loose = undefined;
  const nav = navigator as Navigator & { deviceMemory?: number };
  let at = ORDER.indexOf(levelOf(card) ?? 'high');
  // A name can promise more than there is, or say nothing. The best level that runs at the full rate on this screen without giving up much.
  if (speed) while (at > 0 && !suits(ORDER[at], speed)) at--;
  if ((nav.deviceMemory ?? 8) <= 2 || (nav.hardwareConcurrency ?? 8) <= 2) at = 0;
  else if ((nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency ?? 8) <= 4) at = Math.min(at, 1);
  return ORDER[at];
}

/** Scripts get the same picture every time: the best, never changing, unless the address says otherwise (?quality=low, ?quality=auto). */
const asked = params.has('test') ? (params.get('quality') ?? 'high') : params.get('quality');
const fixed = ORDER.includes(asked as Level) || asked === 'ultra' ? (asked as Level) : undefined;
if (page && !fixed && kept.choice === 'auto' && !kept.level) {
  kept.level = guess();
  keep();
}
const loaded: Level = fixed ?? (kept.choice === 'auto' ? kept.level ?? 'high' : kept.choice);
/** Does this page draw with ultra.ts? No phone does. */
export const ULTRA = !PHONE && loaded === 'ultra';
/** The level this page was loaded with. Ultra is high with more on top. */
export const LEVEL: Level = loaded === 'ultra' ? 'high' : loaded;
/** Simpler shaders, fewer lamps, and nothing drawn over the whole picture. */
export const PLAIN = PHONE || LEVEL === 'low';

// --- While playing ----------------------------------------------------------------------------------

class Quality {
  /** Read it fresh each time. The object stays, its numbers change. */
  readonly now: Settings = { ...LEVELS.high };
  /** Counts up whenever something in `now` changed. */
  version = 0;
  /** Counts up whenever somebody chose something here. */
  chosen = 0;
  private level: Level = ULTRA ? 'ultra' : LEVEL;
  /** What this page draws by: the choice, but for one that waits for the next page. */
  private drawn: Choice = kept.choice;
  /** The page has Ultra and the choice does not, or the other way round: load it again when nobody is playing. */
  swap = false;
  /** Without a plug. Only some browsers tell. */
  private loose = false;
  /** A match has been measured on this visit: from then on the menu has nothing to say. */
  private played = false;
  /** Turns of the screen a second. */
  private hz = 60;
  private rungs: Rung[] = this.steps();
  private governor = this.fresh(this.start());

  constructor() {
    this.apply();
    if (!page) return;
    document.addEventListener('visibilitychange', () => this.governor.calm(4));
    const nav = navigator as Navigator & { getBattery?: () => Promise<EventTarget & { charging: boolean }> };
    void nav.getBattery?.().then((battery) => {
      const look = () => {
        this.loose = !battery.charging;
        if (this.played) this.governor.renew();
        else this.restart();
      };
      battery.addEventListener('chargingchange', look);
      if (!battery.charging) look();
    }).catch(() => undefined);
  }

  private steps(): Rung[] {
    if (this.level === 'ultra') return rich(this.hz);
    return ladder(this.hz, !kept.rough || !!fixed, this.drawn === 'medium' || this.drawn === 'high');
  }
  /** Where this machine should begin: where it settled last time, or what its speed allows. */
  private start(): number {
    const { rungs } = this;
    // For pictures: ?test&quality=low&step=13.
    if (fixed) return Math.max(0, Math.min(rungs.length - 1, Math.floor(Number(params.get('step')) || 0)));
    const last = kept.choice === 'auto' ? (this.loose ? kept.loose : kept.step) : undefined;
    return last ? this.nearest(last) : kept.speed ? begin(this.level, kept.speed, rungs) : 0;
  }
  /** The same thing on this screen: as much gone, and about as many pictures. */
  private nearest([less, rate]: Place): number {
    const off = (r: Rung) => Math.abs(Math.log(this.hz / r.turns / rate)) * 10 + Math.abs(r.less - less);
    return this.rungs.reduce((best, r, i) => (off(r) < off(this.rungs[best]) ? i : best), 0);
  }
  private place(step: number): Place { return [this.rungs[step].less, Math.round(this.hz / this.rungs[step].turns)]; }
  /** Begins anew, as nothing has been measured yet, or `now` the rules are others. */
  private restart(step = this.start(), now = false): void {
    if (step === this.step && !now) return;
    const { unseen } = this.governor;
    this.governor = this.fresh(step);
    this.governor.unseen = unseen;
    this.apply();
  }
  private fresh(step: number): Governor {
    const { rungs } = this;
    const governor = new Governor(Math.min(step, rungs.length - 1), rungs, SLOW, (i) => costOf(this.level, rungs[i].less, ...pageOf()));
    // The menu has measured it, or an earlier visit.
    governor.trusted = this.asked || !!(kept.choice === 'auto' && (this.loose ? kept.loose : kept.step));
    return governor;
  }
  private get step(): number { return Math.min(this.governor.step, this.rungs.length - 1); }

  /** What somebody chose stays as it is: medium and high may only leave out pictures. The lowest may still give up pixels, or it would be no help. */
  private get free(): boolean { return !fixed; }

  private apply(): void {
    const s = { ...(PHONE ? PHONES : LEVELS)[this.level] };
    for (const { size: k, to } of listOf(this.level).slice(0, this.rungs[this.step].less + 1)) {
      s.size = k ?? s.size;
      if (!to) continue;
      for (const key of ['samples', 'shadow', 'grass', 'reach'] as const) if (to[key] !== undefined) s[key] = Math.min(s[key], to[key]);
      if (to.every) s.every = Math.max(s.every, to.every);
      if (to.fine === false) s.fine = false;
      if (to.few && this.level === 'low' && PLAIN) s.few = true;
    }
    Object.assign(this.now, s);
    this.version++;
  }

  /** How many pixels to draw for each pixel of a page of this size. */
  ratio(width: number, height: number, screen = devicePixelRatio): number {
    const { sharp, pixels, size, few } = this.now;
    const area = Math.max(1, width * height) / 1e6;
    return Math.max(Math.min(screen, 1, Math.sqrt((few ? LEAST_FEW : LEAST) / area)), size * Math.min(screen, sharp, Math.sqrt(pixels / area)));
  }

  /** Call once for each frame of a match: seconds since the last one, and how many of them the page itself was busy with it. */
  frame(dt: number, busy = 0): void {
    if (!this.free || (page && document.hidden)) return;
    const { governor } = this;
    this.played = true;
    this.gap = Math.max(dt, 0.004);
    if (governor.frame(dt, Math.max(busy, this.worked))) this.apply();
    this.remember(dt);
  }
  /** Seconds the page worked for the last picture in all: the match, the signs and the sounds too. */
  worked = 0;
  /** The card with your role covers the match: the time to find out what it takes. */
  set unseen(on: boolean) { this.governor.unseen = on; }
  /** Nothing is known of matches on this machine yet: worth a moment before the first one. */
  get unsure(): boolean { return !fixed && !this.governor.sure && !(kept.choice === 'auto' && (this.loose ? kept.loose : kept.step)); }
  /** Measured in a match, or not to be changed. */
  get known(): boolean { return !!fixed || this.governor.sure; }
  /** Look at the card more often than usual. */
  get curious(): boolean { return this.free && this.governor.unseen; }

  private beats: number[] = [];
  private before = 0;
  private drew = 0;
  private other = 0;
  /** Another turn of the screen, also in the menu: how many there are in a second. `now` in milliseconds. */
  turn(now: number): void {
    if (fixed) return;
    const gap = now - this.before;
    this.before = now;
    if (gap > 2 && gap < 30) this.beats.push(gap);
    if (this.beats.length < 40) return;
    // Only what the screen itself does counts, not the late ones.
    const found = 1000 / this.beats.sort((a, b) => a - b)[12];
    this.beats = [];
    const hz = SCREENS.reduce((best, s) => (Math.abs(Math.log(s / found)) < Math.abs(Math.log(best / found)) ? s : best));
    // A window may move to another screen, but one odd second is no proof.
    if (hz === this.hz) this.other = 0;
    else if (++this.other > (this.played ? 2 : 0)) {
      const was = this.place(this.step);
      this.hz = hz;
      this.other = 0;
      this.rungs = this.steps();
      this.restart(this.played ? this.nearest(was) : this.start(), true);
    }
  }
  /** Whether this turn of the screen goes by without a picture, so that the others come evenly. Whoever draws reads mouse and match only then. */
  skips(now: number): boolean {
    if (this.free && now - this.drew < ((this.rungs[this.step].turns - 0.5) * 1000) / this.hz) return true;
    this.drew = now;
    return false;
  }

  /** Seconds the card worked on a frame. fit.ts measures it now and then. */
  card(seconds: number, exact = true): void {
    // Without a stopwatch a picture also counts those it waits for, but it never takes longer than the time between two.
    if (!exact) seconds = Math.min(seconds, this.gap);
    this.governor.card(seconds);
    if (this.free && seconds > 0) this.seen.push(costOf(this.level, this.rungs[this.step].less, ...pageOf()) / (seconds * 1000));
    if (this.seen.length < 15) return;
    kept.speed = +this.seen.sort((a, b) => a - b)[7].toPrecision(3);
    this.seen = [];
  }
  private seen: number[] = [];
  private gap = 1;
  /** The same for the set behind the menu, with the millions of pixels it had. What it says is known before the first match. */
  get asks(): boolean { return this.free && !this.asked; }
  private asked = false;
  menu(seconds: number, pixels: number): void {
    if (!this.free || this.played || (kept.choice === 'auto' && (this.loose ? kept.loose : kept.step)) || seconds <= 0) return;
    const [always, each] = COST[this.level];
    this.seen.push((MENU * (always + each * pixels)) / (seconds * 1000));
    if (this.seen.length < 5) return;
    kept.speed = +this.seen.sort((a, b) => a - b)[2].toPrecision(3);
    this.seen = [];
    this.asked = true;
    keep();
    this.restart();
    this.governor.trusted = true;
  }
  /** Another island: the first moments after loading say nothing. */
  between(): void {
    this.worked = 0;
    this.seen = [];
    this.governor.calm(0.4, true);
  }

  /** Seconds with pictures left out on a level that could be simpler. */
  private tired = 0;
  /** For the next visit. */
  private remember(dt: number): void {
    if (this.rungs[this.step].even && !kept.calmed) { kept.calmed = true; keep(); }
    if (this.level === 'ultra' && !this.swap) {
      // Everything given up for a minute: high looks better then, from the next page on.
      this.tired = this.step === this.rungs.length - 1 ? this.tired + dt : 0;
      if (this.tired > 60 && kept.choice === 'ultra') { kept.choice = 'high'; keep(); this.swap = true; }
    }
    if (this.swap || kept.choice !== 'auto' || !kept.level) return;
    const { settled, idle, step } = this.governor;
    const at = ORDER.indexOf(this.level);
    const place = this.loose ? 'loose' : 'step';
    const { even, less } = this.rungs[step];
    this.tired = even || less > FAIR ? this.tired + dt : 0;
    let next: { level: Level; step?: Place } = { level: this.level, step: this.place(settled) };
    if (this.tired > 60 && at > 0) next = { level: ORDER[at - 1] };
    // Doing very well for two minutes: start a level higher next time, where its speed says.
    else if (idle > 120 && at < ORDER.length - 1 && (kept.best === undefined || at < ORDER.indexOf(kept.best)) && kept.speed && suits(ORDER[at + 1], kept.speed)) next = { level: ORDER[at + 1] };
    if (next.level === kept.level && next.step?.join() === kept[place]?.join()) return;
    // What came back down is not tried again before a new first guess.
    if (ORDER.indexOf(next.level) < at) kept.best = kept.raised ? next.level : undefined;
    kept.raised = ORDER.indexOf(next.level) > at || (kept.raised && next.level === this.level);
    // Steps of one level say nothing about another.
    if (next.level !== kept.level) kept.step = kept.loose = undefined;
    kept.level = next.level;
    kept[place] = next.step;
    keep();
  }

  /** For the menu. A choice counts at once as far as it can, and fully after the page is loaded again (see `pending`). */
  get choice(): Choice { return kept.choice; }
  choose(choice: Choice | 'calm' | 'rough'): void {
    this.chosen++;
    if (choice === 'calm' || choice === 'rough') return this.calming(choice === 'calm');
    if (choice === 'auto') Object.assign(kept, { level: guess(), best: undefined, raised: false });
    kept.choice = choice;
    keep();
    const to = choice === 'auto' ? kept.level! : choice;
    // Ultra comes and goes with the page. Until it is loaded again, everything stays as this page began.
    this.swap = !PHONE && ULTRA !== (to === 'ultra');
    if (this.swap) return;
    this.drawn = choice;
    this.level = to;
    this.tired = 0;
    this.rungs = this.steps();
    this.restart(this.start(), true);
  }
  /** An even rate where the full one is out of reach. Undefined where that never came up: nobody needs a switch for it. */
  get calm(): boolean | undefined { return kept.calmed ? !kept.rough : undefined; }
  private calming(on: boolean): void {
    Object.assign(kept, { rough: !on, step: undefined, loose: undefined });
    keep();
    this.rungs = this.steps();
    this.restart(this.start(), true);
  }
  /** The choice also needs other shaders than this page has. Load it again when nobody is playing. */
  get pending(): boolean { return !PHONE && (PLAIN !== (this.level === 'low') || this.swap); }
  /** Straight to the screen, without post.ts. View.redress makes it so while the page runs. */
  get bare(): boolean { return PHONE || this.level === 'low'; }
  get about() { return { level: this.level, step: this.step, less: this.rungs[this.step].less, even: !!this.rungs[this.step].even, rate: Math.round(this.hz / this.rungs[this.step].turns), plain: PLAIN, card: kept.card, speed: kept.speed, ...this.now }; }
}
export const quality = new Quality();
