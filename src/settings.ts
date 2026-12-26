/**
 * What people choose for themselves. One place, remembered by the browser. The board they choose on is settings-board.ts.
 * Whatever is stored is checked value by value, so an old or broken one falls back to how the game comes.
 */
export interface Settings {
  /** How far the view turns for a move of the mouse or stick, and of a finger. */
  look: number;
  finger: number;
  /** Up is down. */
  flip: boolean;
  /** Up and down through your own eyes, in degrees. */
  fov: number;
  /** Through your own eyes instead of from behind. */
  first: boolean;
  /** Steps, landings and blows move the picture. Undecided, it is as the system asks. */
  sway?: boolean;
  /** Faces pop up at big moments. */
  faces: boolean;
  /** Loudness, from 0 to 1. */
  sounds: number;
  music: number;
  /** What the two above were before everything was turned off at once. */
  back: number[];
  voices: number;
  /** The microphone is open only while its key is down. */
  push: boolean;
  /** Which microphone. Nothing is the system's own. */
  mic: string;
  /** Friends may have this voice and name in their clips, unless somebody turned it off. */
  clips: boolean;
  /** From -1 to 1. */
  light: number;
  /** Keys that were moved: which one does the work of which. */
  keys: Record<string, string>;
}

const FRESH: Settings = { look: 1, finger: 1, flip: false, fov: 72, first: false, sway: undefined, faces: true, sounds: 1, music: 1, back: [1, 1], voices: 1, push: false, mic: '', clips: true, light: 0, keys: {} };

const within = (low: number, high: number) => (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : undefined);
const yes = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
export const RANGE = { look: [0.2, 3], finger: [0.3, 2.5], fov: [60, 85], light: [-1, 1], sounds: [0, 1], music: [0, 1], voices: [0, 1] } as const;
const CHECK: { [K in keyof Settings]-?: (v: unknown) => Settings[K] | undefined } = {
  look: within(...RANGE.look), finger: within(...RANGE.finger), flip: yes, fov: within(...RANGE.fov), first: yes, sway: yes, faces: yes,
  sounds: within(...RANGE.sounds), music: within(...RANGE.music), back: (v) => (Array.isArray(v) && v.length === 2 && v.every((n) => within(0, 1)(n) === n) && v.some((n) => n > 0) ? v : undefined), voices: within(...RANGE.voices), push: yes,
  clips: yes,
  mic: (v) => (typeof v === 'string' && v.length < 300 ? v : undefined), light: within(...RANGE.light),
  keys: (v) => sound(v),
};

// --- Keys -----------------------------------------------------------------------------------------------------

/** What can be moved, by the key it has when the game comes. Everything else in the game knows only these names. */
export const DEEDS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'Space', 'Click', 'Grab', 'KeyE', 'KeyF', 'KeyG', 'KeyL', 'Tab', 'KeyV', 'KeyB', 'KeyT', 'KeyQ', 'KeyR'] as const;
export type Deed = (typeof DEEDS)[number];
/** On a trackpad the right button is hard to hold, and a click while the finger turns the view easily becomes one: so these two have a key as well. */
export const SECOND: { readonly [D in Deed]?: Deed } = { Grab: 'KeyQ', Click: 'KeyR' };
const second = (d: string) => Object.values(SECOND).includes(d as Deed);
const deed = (v: string): v is Deed => (DEEDS as readonly string[]).includes(v);
const BUTTONS = ['Click', 'Mouse1', 'Grab', 'Mouse3', 'Mouse4'];
/** Not Control, Alt or Command: with W they close the window. Not Escape: that is always the way out. */
export const usable = (code: string) => /^(Key[A-Z]|Digit\d|Arrow(Up|Down|Left|Right)|Shift(Left|Right)|Space|Tab|Enter|Backspace|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|IntlBackslash|Semicolon|Quote|Comma|Period|Slash|Numpad\w{1,8}|Click|Grab|Mouse[134])$/.test(code);

/** Only whole sets make sense: no key may do two things, and no deed may be left without a key. A second key gives way when something else took it. */
function sound(v: unknown): Record<string, string> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const list = Object.entries(v).filter(([d, code]) => deed(d) && typeof code === 'string' && usable(code) && code !== d) as [string, string][];
  const moved = Object.fromEntries(list);
  const all = DEEDS.filter((d) => moved[d] || !second(d)).map((d) => moved[d] ?? d);
  return new Set(all).size === all.length ? moved : {};
}

/** The key that does this now. A second key may have none. */
export const keyOf = (d: Deed): string => settings.keys[d] ?? (second(d) && Object.values(settings.keys).includes(d) ? '' : d);
let meanings = new Map<string, string>();
/** What a key or a mouse button stands for in the game, or its own name. */
export function meant(e: Pick<KeyboardEvent, 'code'> | Pick<MouseEvent, 'button'>): string {
  const code = 'button' in e ? BUTTONS[e.button] ?? '' : e.code;
  return meanings.get(code) ?? code;
}
function learnKeys(): void {
  meanings = new Map();
  for (const [d, code] of Object.entries(settings.keys)) meanings.set(code, d);
  // A key that gave its work away does nothing.
  for (const d of Object.keys(settings.keys)) if (!meanings.has(d)) meanings.set(d, '');
}
/** Whoever had this key gets the old one in return. Only a second key goes without. */
export function moveKey(d: Deed, code: string): void {
  const other = DEEDS.find((o) => o !== d && keyOf(o) === code);
  const keys = { ...settings.keys, [d]: code };
  if (other && second(other) && SECOND[d] !== other) delete keys[other];
  else if (other) keys[other] = keyOf(d) || DEEDS.find((free) => !DEEDS.some((o) => keyOf(o) === free))!;
  choose('keys', sound(keys) ?? {});
}

const NAMES: Record<string, string> = {
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse1: 'Wheel', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlBackslash: '<', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
};
let printed: { get(code: string): string | undefined } | undefined;
/** Firefox and Safari do not tell, so the letters that are pressed do. */
const learnt = new Map<string, string>();
function learn(e: KeyboardEvent): void {
  const letter = e.key?.toLowerCase();
  if ((printed && printed !== learnt) || e.ctrlKey || e.altKey || e.metaKey || !/^Key[A-Z]$/.test(e.code) || !/^[a-z]$/.test(letter)) return;
  const own = e.code[3].toLowerCase();
  if (letter === (learnt.get(e.code) ?? own)) return;
  learnt.set(e.code, letter);
  // French and German keyboards swap letters in pairs, so one press tells of both. The other's own press counts for more.
  const other = `Key${letter.toUpperCase()}`;
  if (!learnt.has(other)) learnt.set(other, own);
  printed = learnt;
  for (const f of told) f();
}
if (typeof addEventListener === 'function') addEventListener('keydown', learn, { capture: true });
/** What is printed on the key that does this, as markup, as far as the browser tells. `pic` draws the two buttons of the mouse. */
export function capOf(d: Deed, pic: (name: 'mouse-left' | 'mouse-right') => string): string {
  const code = keyOf(d);
  if (code === 'Click' || code === 'Grab') return pic(code === 'Click' ? 'mouse-left' : 'mouse-right');
  const letter = printed?.get(code)?.trim();
  // A capital ß is two letters.
  const name = letter ? (letter === 'ß' ? letter : letter.toUpperCase()) : NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
  return name.replace('&', '&amp;').replace('<', '&lt;');
}
/** Every key that does this, the one on the keyboard first, for signs that show them side by side. */
export const capsOf = (d: Deed, pic: Parameters<typeof capOf>[1]): string[] =>
  [d, ...(SECOND[d] ? [SECOND[d]] : [])].filter(keyOf).sort((a, b) => +/^(Click|Grab|Mouse)/.test(keyOf(a)) - +/^(Click|Grab|Mouse)/.test(keyOf(b))).map((k) => capOf(k, pic));

// --- Remembering ------------------------------------------------------------------------------------------------------

const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const parsed = (text: string | null): any => { try { return JSON.parse(text ?? ''); } catch { return undefined; } };

/** Goes up when everybody has to start with the usual view again. */
const SINCE = 3;

function recall(): Settings {
  const old = parsed(stored('settings'));
  const saved: Record<string, unknown> = old && typeof old === 'object' ? old : {};
  // Until 23 December 2026 everybody began in their own eyes. What was kept from then says nothing about today.
  if (saved.since !== SINCE) delete saved.first;
  if (!stored('settings')) {
    // From before there was a board.
    const sense = Number(stored('sense'));
    if (sense) saved.look = saved.finger = sense;
    if (stored('mute') === '1') saved.sounds = saved.music = 0;
  }
  const all = { ...FRESH, keys: {} } as Record<string, unknown>;
  for (const key of Object.keys(FRESH) as (keyof Settings)[]) all[key] = CHECK[key](saved[key]) ?? all[key];
  return all as unknown as Settings;
}

/** Read them wherever they matter, every time. They change only through `choose`. */
export const settings: Readonly<Settings> = recall();
learnKeys();

const told = new Set<() => void>();
/** Runs `then` now and after every change. */
export function follow(then: () => void): void {
  told.add(then);
  then();
}
let later: ReturnType<typeof setTimeout> | undefined;
const save = () => {
  clearTimeout(later);
  later = undefined;
  const mine = Object.fromEntries(Object.entries(settings).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(FRESH[k as keyof Settings])));
  try { localStorage.setItem('settings', JSON.stringify({ ...mine, since: SINCE })); } catch { /* A private window: they last as long as it does. */ }
};
function changed(): void {
  learnKeys();
  for (const f of told) f();
  // Dragging a slider changes it with every picture.
  later ??= setTimeout(save, 250);
}
export function choose<K extends keyof Settings>(key: K, value: Settings[K]): void {
  const safe = value === undefined ? FRESH[key] : CHECK[key](value);
  if (safe === undefined && key !== 'sway') return;
  (settings as Settings)[key] = safe as Settings[K];
  changed();
}
/** Everything as the game comes. */
/** Everything back, or only the keys, or all but them. */
export function reset(what?: 'keys' | 'rest'): void {
  Object.assign(settings, what === 'keys' ? {} : FRESH, { keys: what === 'rest' ? settings.keys : {} });
  changed();
}

const steady = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
/** Do steps, landings and blows move the picture? */
export const swaying = () => settings.sway ?? !steady?.matches;

// --- No sound at all --------------------------------------------------------------------------------------------------

export const silent = () => settings.sounds === 0 && settings.music === 0;
export function hush(on: boolean): void {
  if (on && !silent()) choose('back', [settings.sounds, settings.music]);
  choose('sounds', on ? 0 : settings.back[0]);
  choose('music', on ? 0 : settings.back[1]);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (later) save(); });
  if (typeof addEventListener === 'function') addEventListener('pagehide', () => { if (later) save(); });
}
/** Chrome knows what is printed on the keys, so a French keyboard shows Z where an English one has W. A Greek one alone gives Σ for both W and S, but has the English letters printed too. */
if (typeof navigator !== 'undefined') void (navigator as any).keyboard?.getLayoutMap?.().then((map: typeof printed) => { if (!/^[a-z]/i.test(map?.get('KeyA') ?? '')) return; printed = map; for (const f of told) f(); }, () => undefined);
