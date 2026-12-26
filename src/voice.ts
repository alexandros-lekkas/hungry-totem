/**
 * Proximity voice chat. Sound goes straight from browser to browser: no server. What a clip may keep of it, for one match and
 * only of those who said yes, is in keep.ts.
 *
 * Whoever speaks decides who gets it. Nothing at all is sent to someone too far away to hear, and nothing
 * from the dead to the living, so a changed game cannot listen in. The listener checks the same rules again.
 */
import { Keep } from './keep';
import listener from './keep.worklet.js?url&no-inline';
import { hide, onPress } from './still';
import './voice.css';
import type { Room } from 'trystero';
import { capOf, choose, follow, meant, settings } from './settings';
import { toLearn } from './nights';
import type { Lobby } from './net/lobby';
import type { Session } from './net/session';
import type { Player, World } from './sim/game';
import { ears, Seat, type Ears } from './audio/ears';
import { asSeen } from './sim/gimmick';
import { act } from './acts';
import { LOCKS, clearLine, landHeight } from './sim/island';
import { outlet, type End } from './sim/walkie';
import { DIVIDE, inHouse, toHouse } from './sim/vaulthouse';
import { PLAIN as WEAK } from './render/quality';
import { cleanLook } from './safe';

// --- Who hears whom ----------------------------------------------------------------------------

/** Within this many metres a voice is as loud as it gets. */
export const NEAR = 4;
/** From here on there is silence. */
export const FAR = 25;
/** Sending starts a little before anyone could hear it and stops a little after, so no word loses its beginning. */
const START = FAR + 4;
const STOP = FAR + 7;
/** Until a match begins voices carry everywhere. Then they sink into the distance over this many seconds, so that one hears friends go. */
export const SETTLE = 6;
/** Whoever still loads hears that later, and gets everything so much longer. */
const LATE = 6;
/** In bits per second. Plenty for speech. */
const RATE = 24000;

/** Told to everyone in the room, so nobody sends to a person who is not listening. */
export interface Says { on: boolean; muted: boolean; /** Friends may keep my voice for their clips. Only `true` is a yes. */ clips?: boolean }
type Body = Pick<Player, 'x' | 'y' | 'z' | 'status'> & Partial<Pick<Player, 'gadget' | 'using'>>;
type Place = Pick<World, 'phase'> & { lesson?: unknown } & { players: readonly Body[]; items?: World['items'] };

/** Loudness from 0 to 1. It falls gently at first and arrives at nothing without a step. */
export function loudness(distance: number): number {
  const t = Math.min(1, Math.max(0, (distance - NEAR) / (FAR - NEAR)));
  return (1 - t) ** 1.8;
}
type Vec3 = Pick<Player, 'x' | 'y' | 'z'>;
/** Height counts for more, as with every other sound. */
const apart = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z, (a.y - b.y) * 1.5);
/** The lesson, and the picture that says who you are: nobody has gone anywhere yet. */
const early = (w: Place) => w.phase === 'reveal' || !!w.lesson;
const gone = (p: Body) => p.status === 'ghost' || p.status === 'escaped';

/**
 * 'plain' is equally loud everywhere, 'placed' comes from where the speaker stands.
 * A seat of -1 is someone in the waiting room. `world` is missing while I am there myself.
 */
export function hears(listener: number, speaker: number, world?: Place): 'no' | 'plain' | 'placed' {
  if (!world) return listener < 0 && speaker < 0 ? 'plain' : 'no';
  // Also a friend who came only now and never had a place in it.
  if (world.phase === 'over') return 'plain';
  const [to, from] = [world.players[listener], world.players[speaker]];
  if (!to || !from) return 'no';
  // Those who are out of the match talk among themselves. They may listen to the living, but not warn them.
  if (gone(from)) return gone(to) ? 'plain' : 'no';
  return early(world) ? 'plain' : 'placed';
}

/** How much distance counts, from 0 to 1, so many seconds into the match. */
export function settled(seconds: number): number {
  const t = Math.min(1, Math.max(0, seconds / SETTLE));
  return t * t * (3 - 2 * t);
}
/** On the way from loud everywhere to where they stand. First one hears which way they went, and then how far. */
export function sinking(to: { gain: number; pan: number; ahead: number; tune: number }, much: number): { gain: number; pan: number; ahead: number; tune: number } {
  return { gain: PLAIN + (to.gain - PLAIN) * much, pan: to.pan * Math.min(1, much * 3), ahead: 1 + (to.ahead - 1) * Math.min(1, much * 3), tune: 14000 * (to.tune / 14000) ** much };
}
/** How loud a voice is that comes from nowhere. */
const PLAIN = 0.9;

/** How far a voice out of a walkie-talkie carries from where that is: anybody near hears it as well. */
export const LEAK = 12;
/**
 * How loud a voice comes out of the other walkie-talkie, and where that is: full for whoever holds it, less for whoever stands
 * near. It only asks who carries what. Who anybody is plays no part.
 */
export function radioed(listener: number, speaker: number, world: Place | undefined): { gain: number; at?: End } {
  if (listener === speaker || hears(listener, speaker, world) !== 'placed') return { gain: 0 };
  const at = outlet(world, speaker);
  if (!at) return { gain: 0 };
  return { gain: at.who === listener ? 1 : 0.8 * Math.max(0, 1 - apart(world!.players[listener], at) / LEAK) ** 1.3, at };
}

/** The world as my voice goes by it: without my own key down I am not on the air, whatever the host or a picture that stands still says. */
export const byKey = <W extends Place>(world: W | undefined, me: number, calling: boolean): W | undefined =>
  (calling || !world?.players[me]?.using ? world : { ...world, players: world.players.map((p, i) => (i === me ? { ...p, using: 0 } : p)) });

/** Is it worth sending my voice there? `already` keeps it from switching back and forth on the edge. `wide`: the match has just begun, and voices still carry. */
export function shouldSend(listener: number, speaker: number, world: Place | undefined, already = false, wide = false): boolean {
  const how = hears(listener, speaker, world);
  if (how === 'placed' && wide) return true;
  if (how !== 'placed') return how === 'plain';
  const out = outlet(world, speaker);
  if (out && (out.who === listener || apart(world!.players[listener], out) < LEAK + (already ? 4 : 2))) return true;
  return apart(world!.players[listener], world!.players[speaker]) < (already ? STOP : START);
}

/** How loud the game stays while a friend is heard at `loudest`, 0 to 1. By 9 dB less up close, less the further off they are. A little always, while anybody could speak. */
export const aside = (loudest: number, company: boolean): number => (company ? 0.85 : 1) * (1 - 0.58 * Math.min(1, loudest * 3));

/** The way of all voices to the speakers. */
export function mouthpiece(ctx: BaseAudioContext, volume: number): { into: AudioNode; trim: GainNode } {
  // Five people shouting at once must not crackle.
  const limit = new DynamicsCompressorNode(ctx, { threshold: -12, knee: 8, ratio: 12, attack: 0.003, release: 0.2 });
  const trim = new GainNode(ctx, { gain: volume ** 1.7 });
  // Microphones are quiet next to a chase. The limiter above takes what this makes too loud.
  const into = new GainNode(ctx, { gain: 2 });
  into.connect(limit).connect(trim).connect(ctx.destination);
  return { into, trim };
}

/** Everything that has to be true before a single sound leaves for a friend. */
export function sends(me: Says & { mic: boolean; seat: number }, friend: { says: Says; known: boolean; seat: number }, world: Place | undefined, already = false, wide = false): boolean {
  return me.mic && me.on && !me.muted && friend.known && friend.says.on && shouldSend(friend.seat, me.seat, world, already, wide);
}

/** Boards with a pane in them: a voice loses its shine, and every word is still understood. */
const BOARDS = 0.7;
/** How much wall is between two people, 0 to 1. The rooms of a locked house are made for talking from one to the other. */
export function wallBetween(ear: Body, from: Body): number {
  const l = LOCKS.find((o) => [ear, from].every((p) => Math.abs(p.y - o.y) < 1.5 && inHouse(o, p)));
  // Its thin wall slips between the steps of clearLine, so the sides count: the same wherever they stand.
  if (l?.dressed && l.kind === 'slides') return toHouse(l, ear).x > DIVIDE.x !== toHouse(l, from).x > DIVIDE.x ? BOARDS : 0;
  return clearLine({ x: ear.x, z: ear.z, y: Math.max(ear.y, landHeight(ear.x, ear.z)) }, from) ? 0 : l ? BOARDS : 1;
}

const WIDE = 0.85;

/** What distance and direction make of a voice. `wall` goes from 0 to 1. The same sums as the game's other sounds. */
export function placed(ear: Body & { aim: number }, from: Body, wall = 0): { gain: number; pan: number; ahead: number; tune: number } {
  const dx = from.x - ear.x;
  const dz = from.z - ear.z;
  const flat = Math.hypot(dx, dz);
  const side = flat ? (-dx * Math.cos(ear.aim) + dz * Math.sin(ear.aim)) / flat : 0;
  const ahead = flat ? (dx * Math.sin(ear.aim) + dz * Math.cos(ear.aim)) / flat : 1;
  const behind = Math.max(0, -ahead) * Math.min(1, flat / 3);
  const d = apart(ear, from);
  const tune = 14000 / (1 + (d / 18) ** 1.6) * (1 - 0.55 * behind);
  return {
    gain: loudness(d) * (1 - 0.45 * wall) * (1 - 0.15 * behind),
    pan: side * WIDE * Math.min(1, flat / 2),
    ahead: 1 + (ahead - 1) * Math.min(1, flat / 2),
    tune: Math.min(tune, 14000 * (1 - wall) + 900 * wall),
  };
}

// --- Talking ------------------------------------------------------------------------------------------

/** On the same grid and as fat as the pictures in ui.ts. */
const svg = (d: string) => `<svg class="ui-icon" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const MIC = '<path d="M24 6.5c4 0 6.3 2.6 6.3 6.3v9c0 3.8-2.3 6.4-6.3 6.4s-6.3-2.6-6.3-6.4v-9c0-3.7 2.3-6.3 6.3-6.3z" fill="currentColor" stroke-width="3"/><path d="M10.5 22.5c.3 8.3 5.3 13 13.5 13s13.2-4.7 13.5-13M24 36v6"/>';
const ICON = {
  mic: svg(MIC),
  off: svg(`${MIC}<path d="M8 7l32 34" stroke="var(--ui-edge, #24161a)" stroke-width="11"/><path d="M8 7l32 34" stroke="var(--cross, #dc5444)" stroke-width="5.8"/>`),
  /** Blocked, or there is none. */
  no: svg(`${MIC}<path d="M8 7l32 34" stroke="var(--ui-edge, #24161a)" stroke-width="11"/><path d="M8 7l32 34" stroke="var(--cross, #dc5444)" stroke-width="5.8"/><path d="M39.5 4.5v11M39.5 23.5v.2" stroke="var(--ui-edge, #24161a)" stroke-width="13"/><path d="M39.5 4.5v11M39.5 23.5v.2" stroke="#ffd772" stroke-width="6.5"/>`),
};

interface Heard {
  stream: MediaStream;
  audio: HTMLAudioElement;
  source: MediaStreamAudioSourceNode;
  tap: AnalyserNode;
  tune: BiquadFilterNode;
  gain: GainNode;
  seat: Seat;
  wall: number;
  wallAt: number;
  /** How loud it is here now, before the voice itself. */
  loud: number;
  /** What it was last told, and when. */
  told: { at: number; gain: number; pan: number; ahead: number; tune: number };
  /** Whether it goes through the filter at all. */
  on: boolean;
  /** When it was last to be heard. */
  heardAt: number;
  /** The same voice out of a walkie-talkie: thin and hard, from wherever that is. Made when it is first needed. */
  radio?: { all: AudioNode[]; gain: GainNode; pan: StereoPannerNode; told: number };
  /** Where it goes to be kept, while it may be. */
  ear?: AudioWorkletNode;
}

/** As loud as a good microphone hears somebody who talks. */
const SPOKEN = 10 ** (-24 / 20);

/** Brings a quiet microphone up and a loud one down, by what is heard while its owner speaks. Slowly, so nobody hears it at work, and at once for the first words. */
export class Leveller {
  /** What to multiply their voice by. */
  gain = 1;
  /** Until we know better they sound as they should: worth the first seven tenths of a second. */
  private mean = SPOKEN ** 2;
  private heard = 0.7;
  /** `rms` of a piece of real speech, and the seconds it stands for. */
  hear(rms: number, seconds: number): void {
    this.heard += seconds;
    this.mean += (rms * rms - this.mean) * Math.min(1, seconds / Math.min(6, this.heard));
    this.gain = Math.min(4, Math.max(0.5, SPOKEN / Math.sqrt(this.mean + 1e-9)));
  }
}
/** Between two sentences the game stays where it is, or it would go up and down with every breath they take. */
export class Pause {
  at = 1;
  private until = 0;
  next(want: number, now: number): number {
    if (want < this.at + 0.04) this.until = now + 900;
    return (this.at = now < this.until ? Math.min(want, this.at) : want);
  }
}

/** Tells speech from a quiet room, and from one with a fan in it. */
export class Mouth {
  level = 0;
  talking = false;
  private until = 0;
  /** What never stops in their room. */
  private floor = 0;
  private last = 0;
  readonly leveller = new Leveller();
  private wave = new Float32Array(1024);
  listen(tap: AnalyserNode | undefined, now: number): void {
    let rms = 0;
    if (tap) {
      tap.getFloatTimeDomainData(this.wave);
      for (const v of this.wave) rms += v * v;
      rms = Math.sqrt(rms / this.wave.length);
    }
    // 0 at a whisper, 1 at a shout.
    const level = Math.min(1, Math.max(0, (20 * Math.log10(rms + 1e-6) + 46) / 34));
    this.level += (level - this.level) * (level > this.level ? 0.6 : 0.2);
    const seconds = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    // Down at once, up by two decibels a second: any pause for breath brings it down again.
    this.floor = Math.max(0.002, Math.min(rms, this.floor * 1.26 ** seconds));
    const speaks = rms > Math.max(this.talking ? 0.005 : 0.008, this.floor * 3);
    if (speaks) { this.until = now + 350; this.leveller.hear(rms, seconds); }
    this.talking = now < this.until;
  }
}

class Friend {
  says: Says = { on: false, muted: false };
  /** They told us. Before that nothing is known, and it is a no. */
  told = false;
  /** Silenced by me. They are not told. */
  silenced = false;
  name = '';
  look = 0;
  seat = -1;
  /** The match in which they had that place. */
  sat?: Session;
  /** In the host's list. Anyone else is only passing by. */
  known = false;
  line: 'none' | 'opening' | 'open' = 'none';
  sender?: RTCRtpSender;
  sending = false;
  /** After a failure, not before this moment. */
  again = 0;
  stream?: MediaStream;
  heard?: Heard;
  mouth = new Mouth();
  constructor(readonly id: string) {}
}

export interface Around {
  lobby?: Lobby;
  session?: Session;
  /** In a match and looking at it, with no results on screen. */
  playing: boolean;
  /** The loading picture is still up. */
  loading?: boolean;
  /** My own key of the walkie-talkie is down, here and now. */
  calling?: boolean;
}
export interface Parts {
  around(): Around;
  /** Turns the game down while someone speaks. 1 is normal. */
  dip(to: number): void;
  /** Where a point in the world is on screen. */
  see(x: number, y: number, z: number): { x: number; y: number; behind: boolean };
  /** Seats of everyone speaking, for their bodies. */
  talkers: Set<number>;
  /** How loud each of them is by seat, 0 to 1, for their mouths. Only seats in `talkers` count. */
  levels?: number[];
}

const byId = (id: string) => document.getElementById(id);
const saved = () => { try { return localStorage.getItem('voice') ?? ''; } catch { return ''; } };
/** My own voice among the kept ones. No peer is called that. */
const ME = 'me';
/** Anybody may be called this, so silencing one of them says nothing about the next. */
const NOBODY = 'Tourist';
/** Those I silenced, by name: a page knows nobody any better. */
const quieted = (): string[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem('silenced') ?? '[]');
    return Array.isArray(list) ? list.filter((n) => typeof n === 'string' && n.length < 40).slice(-20) : [];
  } catch { return []; }
};

/** Seconds of the match that are worth keeping: not the lesson, not the cards, and not the talk about it afterwards, when all hear all. */
export const keeps = (world: (Place & { lesson?: unknown }) | undefined): boolean => !!world && world.phase === 'play' && !world.lesson;
/** May this friend's voice be kept? */
export const agreed = (f: { says: Says; known: boolean }): boolean => f.known && f.says.on && f.says.clips === true;

export class Voice {
  /** The voices of this match, for clips. */
  readonly keep = new Keep();
  on = saved() !== '';
  muted = saved() === 'muted';
  /** Why there is no microphone. Listening still works. */
  problem: '' | 'refused' | 'missing' = '';
  readonly friends = new Map<string, Friend>();
  private room?: Room;
  private leaveRoom: (() => void)[] = [];
  private tellAll: (peer?: string) => void = () => undefined;
  private self = '';
  /** Silenced people who left. A new page is a new peer, so they are known by name when they return. */
  private silencedNames = new Set<string>(quieted());
  /** When somebody first touched this page. Before that no microphone opens, whatever was chosen last time. */
  private wokeAt = 0;
  /** The touch that opened the microphone does not also close it. */
  private get waking(): boolean { return performance.now() - this.wokeAt < 700; }
  private ctx?: AudioContext;
  private ears?: Ears;
  private out?: AudioNode;
  private trim?: GainNode;
  private mic?: MediaStreamTrack;
  /** What the line is opened with. It stays the same when the microphone changes. */
  private stream?: MediaStream;
  private tap?: AnalyserNode;
  private tapped?: MediaStreamAudioSourceNode;
  private asking = 0;
  private mouth = new Mouth();
  private dipped = 1;
  private pause = new Pause();
  private slow = 0;
  private drawn = '';
  private switches: HTMLButtonElement[] = [];
  private badge = Object.assign(document.createElement('button'), { id: 'mic', type: 'button', hidden: true });
  /** The sign that voices are kept was pressed: from there one may change one's mind. */
  private asked = false;
  /** Asked once. Until there is an answer it is a no. */
  private ask = Object.assign(document.createElement('div'), { id: 'askclips', hidden: true, innerHTML: '<p>May friends save and share clips with your voice and name?</p>' });
  private list = Object.assign(document.createElement('ul'), { id: 'voices', hidden: true });
  private signs = Object.assign(document.createElement('div'), { id: 'speaking' });
  private signOf = new Map<Friend, HTMLElement>();

  constructor(private parts: Parts) {
    const add = (kind: string) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: `btn voice ${kind}`, onclick: () => { if (!this.on || !this.room || !this.waking) this.turn(!this.on); } });
      this.switches.push(b);
      return b;
    };
    byId('leave')?.before(add(''));
    byId('sound')?.after(add('round'));
    byId('quit')?.before(this.list);
    byId('hud')?.append(this.signs);
    document.body.append(this.badge);
    document.body.append(this.ask);
    // Equally big, and none of them chosen beforehand.
    for (const yes of [true, false]) this.ask.append(Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: yes ? 'Yes' : 'No', onclick: () => { this.asked = false; choose('clips', yes); this.show(); } }));
    // The sign on the microphone is a button of its own: nobody mutes themselves or talks by it.
    for (const type of ['pointerdown', 'pointerup', 'click'] as const) this.badge.addEventListener(type, (e) => {
      if (!(e.target as Element).closest('.tape')) return;
      e.stopImmediatePropagation();
      // By touch the microphone makes no click (still.ts).
      if (type === 'click' || (type === 'pointerup' && (e as PointerEvent).pointerType === 'touch')) { this.asked = !this.asked; this.show(); }
    }, { capture: true });
    onPress(this.badge, () => { if (this.waking) return; if (!this.on) this.turn(true); else if (!this.mic) void this.take(); else if (!settings.push) this.mute(!this.muted); });
    // Phones have no key to hold down, so they hold the picture.
    this.badge.onpointerdown = (e) => { if (settings.push) { this.badge.setPointerCapture(e.pointerId); this.talk(true); } };
    this.badge.onpointerup = this.badge.onpointercancel = this.badge.onlostpointercapture = () => this.talk(false);
    addEventListener('keydown', (e) => {
      // A Mac never says which keys came up while Command was down.
      if (e.key === 'Meta') this.talk(false);
      if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target as Element | null)?.closest?.('input, textarea')) this.key(e, true);
    });
    addEventListener('keyup', (e) => this.key(e, false));
    addEventListener('mousedown', (e) => this.key(e, true));
    addEventListener('mouseup', (e) => this.key(e, false));
    addEventListener('blur', () => this.talk(false));
    let [mic, push, clips] = [settings.mic, settings.push, settings.clips];
    follow(() => {
      if (clips !== settings.clips) {
        clips = settings.clips;
        if (!clips) this.unkeep(ME);
        this.tell();
      }
      if (this.trim) this.trim.gain.value = settings.voices ** 1.7;
      if (push !== settings.push) { this.pressing = false; this.mute(false); }
      if (mic !== settings.mic && this.mic) void this.take();
      [mic, push] = [settings.mic, settings.push];
      this.drawn = '';
    });
    // Browsers, phones most of all, start sound only after a touch or a key, and may stop it again.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, () => {
      if (!this.wokeAt) {
        this.wokeAt = performance.now();
        // Only a touch that something was waiting for counts as that touch.
        if (this.on && this.room) void this.begin();
        else this.wokeAt = -1e4;
      }
      this.wake();
    }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.aired();
        this.send();
        return this.talk(false);
      }
      this.wake();
      // A call or another program had the microphone, and may be done with it.
      if (this.problem === 'missing') void this.begin();
    });
    let soon = 0;
    navigator.mediaDevices?.addEventListener?.('devicechange', () => {
      clearTimeout(soon);
      soon = window.setTimeout(() => void this.devices(), 500);
    });
    const frame = () => { requestAnimationFrame(frame); this.step(); };
    requestAnimationFrame(frame);
    // Hidden pages get no frames, but friends go on talking.
    setInterval(() => { if (document.hidden) this.step(); }, 200);
    this.show();
  }

  // --- On, off, muted -------------------------------------------------------------------

  turn(on: boolean): void {
    this.wokeAt ||= -1e4;
    this.on = on;
    if (on) this.muted = false;
    this.save();
    if (on) void this.begin();
    else this.end();
    this.tell();
    this.show();
  }

  mute(on: boolean): void {
    this.muted = on && !settings.push;
    this.save();
    this.tellAll();
    this.open();
  }

  private pressing = false;
  private closing = 0;
  /** Nothing leaves this browser: muted, or the key to talk is not down. */
  private get shut(): boolean { return settings.push ? !this.pressing && !this.onAir : this.muted; }
  /** The key of the walkie-talkie is a key to talk as well. Nobody but me can press it, and it closes without waiting for the host. */
  private onAir = false;
  private aired(): void {
    const { session, calling } = this.parts.around();
    const on = !!calling && !!session && !!outlet(session.world, session.me);
    if (on === this.onAir) return;
    this.onAir = on;
    if (settings.push) this.open();
  }
  /** My voice comes out of the other one right now. */
  get calls(): boolean { return this.onAir && this.on && !!this.mic && !this.shut; }
  private key(e: KeyboardEvent | MouseEvent, down: boolean): void {
    if (meant(e) !== 'KeyT') {
      // M is the map. In the film there is none, and it mutes. It never opens anything.
      if (down && 'code' in e && e.code === 'KeyM' && this.told && this.room && this.on && !settings.push && !this.muted) this.mute(true);
      return;
    }
    // Letting go always counts, or the microphone would be open when the room or the headphones are back.
    if (!down) this.talk(false);
    if (!this.room) return;
    if (!this.on || this.problem) {
      // Off or blocked: the same key asks for the microphone, wherever its picture says so.
      if (down && !this.badge.hidden && this.parts.around().session) this.on ? void this.take() : this.turn(true);
      return;
    }
    if (settings.push) this.talk(down);
    else if (down && !this.waking) this.mute(!this.muted);
  }
  /** Opens at once and closes a moment late, so no word loses its end. */
  private talk(on: boolean): void {
    clearTimeout(this.closing);
    if (on === this.pressing) return;
    const now = () => { this.pressing = on; this.open(); };
    if (on) now();
    else this.closing = window.setTimeout(now, 250);
  }
  private open(): void {
    if (this.mic) this.mic.enabled = !this.shut;
    this.send();
    this.show();
  }

  silence(friend: Friend, on: boolean): void {
    friend.silenced = on;
    if (on && friend.name) {
      this.silencedNames.delete(friend.name);
      this.silencedNames.add(friend.name);
    } else this.silencedNames.delete(friend.name);
    try { localStorage.setItem('silenced', JSON.stringify([...this.silencedNames].filter((n) => n !== NOBODY).slice(-20))); } catch { /* It is only not remembered. */ }
    this.drawn = '';
  }

  private save(): void {
    try { localStorage.setItem('voice', this.on && this.problem !== 'refused' ? (this.muted ? 'muted' : 'on') : ''); } catch { /* It is only not remembered. */ }
  }

  /** Needs a room: nobody is asked for a microphone in the menu. */
  private async begin(): Promise<void> {
    if (!this.on || !this.room || !this.wokeAt) return;
    this.wake();
    // Changing rooms is not another invitation to ask for a refused microphone.
    if (this.problem === 'refused') this.session('playback');
    else if (this.mic?.readyState !== 'live') await this.take();
  }

  private end(): void {
    this.asking++;
    this.drop();
    this.send();
    for (const f of this.friends.values()) this.unhear(f);
    if (!this.on || this.problem !== 'refused') this.problem = '';
    void this.ctx?.close().catch(() => undefined);
    this.ctx = this.out = this.ears = undefined;
    this.listens = undefined;
    this.wipe();
    this.session('auto');
    this.dip(1);
    this.parts.talkers.clear();
  }

  /** iPhones play everything through the wrong speaker unless told what is going on. */
  private session(type: string): void {
    const s = (navigator as { audioSession?: { type: string } }).audioSession;
    try { if (s) s.type = type; } catch { /* Older Safari. */ }
  }

  private wake(): void {
    if (!this.on || !this.room) return;
    if (!this.ctx) {
      this.session('play-and-record');
      // On a weak machine thirty thousandths of a second at a time, or one late moment would crackle.
      const ctx = (this.ctx = new AudioContext({ latencyHint: WEAK ? 0.03 : 'interactive' }));
      ({ into: this.out, trim: this.trim } = mouthpiece(ctx, settings.voices));
      this.tapMic();
    }
    if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => undefined);
    for (const f of this.friends.values()) if (f.heard?.audio.paused) void f.heard.audio.play().catch(() => undefined);
  }

  // --- The microphone ----------------------------------------------------------------------

  private async take(): Promise<void> {
    const ask = ++this.asking;
    // Safari gives no microphone while the page only plays.
    this.session('play-and-record');
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, ...(settings.mic && { deviceId: { ideal: settings.mic } }) } });
      const track = got.getAudioTracks()[0];
      // Turned off again while the browser was asking.
      if (ask !== this.asking || !this.on || !this.room) return got.getTracks().forEach((t) => t.stop());
      this.drop();
      this.mic = track;
      track.contentHint = 'speech';
      track.enabled = !this.shut;
      track.onended = () => { if (this.mic === track) void this.take(); };
      this.stream ??= new MediaStream();
      this.stream.addTrack(track);
      this.problem = '';
      this.tapMic();
      for (const f of this.friends.values()) f.sending = false;
      this.send();
    } catch (e) {
      if (ask !== this.asking) return;
      this.drop();
      // Who only listens hears it all as music again. As a call, Bluetooth headphones on an iPhone sound like a telephone.
      this.session('playback');
      const name = (e as DOMException)?.name;
      this.problem = name === 'NotAllowedError' || name === 'SecurityError' ? 'refused' : 'missing';
    }
    this.save();
    this.tellAll();
    this.show();
  }

  /** Lets the microphone go, so the browser's recording light goes out. */
  private drop(): void {
    const { mic } = this;
    if (!mic) return;
    this.mic = undefined;
    mic.onended = null;
    mic.stop();
    this.stream?.removeTrack(mic);
    this.deafen();
    this.tapped?.disconnect();
    this.tapped = this.tap = undefined;
  }

  private tapMic(): void {
    if (!this.ctx || !this.mic) return;
    this.deafen();
    this.tapped?.disconnect();
    this.tap = new AnalyserNode(this.ctx, { fftSize: 1024 });
    this.tapped = new MediaStreamAudioSourceNode(this.ctx, { mediaStream: new MediaStream([this.mic]) });
    this.tapped.connect(this.tap);
  }

  /** Headphones went in or out. */
  private async devices(): Promise<void> {
    if (!this.on || !this.room || !this.wokeAt || this.problem === 'refused') return;
    if (this.mic?.readyState === 'live') {
      // Some browsers would ask again, in the middle of a match. Those keep the microphone they have.
      const state = await navigator.permissions?.query({ name: 'microphone' as PermissionName }).then((p) => p.state, () => 'prompt');
      if (state !== 'granted') return;
    }
    await this.take();
  }

  // --- The room --------------------------------------------------------------------------------

  private enter(room: Room | undefined): void {
    for (const stop of this.leaveRoom.splice(0)) stop();
    for (const f of [...this.friends.values()]) this.forget(f);
    this.wipe();
    this.saying = undefined;
    this.asked = false;
    this.silencedNames.delete(NOBODY);
    this.self = '';
    this.tellAll = () => undefined;
    this.room = room;
    if (!room) {
      if (this.on) this.end();
      return this.show();
    }
    void room.getSelf().then((s) => { if (this.room === room) this.self = s.peerId; }, () => undefined);
    const action = room.makeAction<any>('voice');
    const friend = (id: string) => {
      let f = this.friends.get(id);
      if (!f) this.friends.set(id, (f = new Friend(id)));
      return f;
    };
    const saying = (this.saying = async (peer?: string) => {
      const says: Says = { on: this.on, muted: this.muted || !this.mic, ...(settings.clips === true && { clips: true }) };
      await action.send(says as any, peer ? { target: peer } : undefined);
    });
    this.tellAll = (peer) => void saying(peer).catch(() => undefined);
    this.gathered = -Infinity;
    this.sawStart = false;
    this.leaveRoom = [
      action.onMessage((m: unknown, { peerId }: { peerId: string }) => {
        const says = (m && typeof m === 'object' ? m : {}) as Partial<Says>;
        const f = friend(peerId);
        const was = agreed(f);
        f.says = { on: says.on === true, muted: says.muted === true, clips: says.clips === true };
        f.told = true;
        // Taken back: what I have of it goes at once.
        if (!f.says.on || !f.says.clips) this.unkeep(f);
        // Their name may stand in a film even if I kept no word of theirs.
        if (was && !agreed(f)) this.keep.tell();
      }) as () => void,
      room.onPeerJoin(({ peerId }) => { friend(peerId); this.tellAll(peerId); }, { replay: true }),
      room.onPeerLeave(({ peerId }) => { const f = this.friends.get(peerId); if (f) this.forget(f); }),
      room.onPeerStream((stream, { peerId }) => {
        const f = friend(peerId);
        this.unhear(f);
        f.stream = stream;
      }, { replay: true }),
    ];
    if (this.on) void this.begin();
    this.show();
  }

  private forget(f: Friend): void {
    const was = agreed(f);
    if (f.silenced && f.name) this.silencedNames.add(f.name);
    // The connection may live on for a moment. My voice does not.
    if (f.sender) void f.sender.replaceTrack(null).catch(() => undefined);
    f.sending = false;
    // Whoever is gone cannot say no any more.
    this.unkeep(f);
    this.unhear(f);
    this.friends.delete(f.id);
    if (was) this.keep.tell();
    this.signOf.get(f)?.remove();
    this.signOf.delete(f);
  }

  // --- Sending -----------------------------------------------------------------------------------

  private get seat(): number {
    return this.readers ? -1 : this.parts.around().session?.me ?? -1;
  }
  /** I read the results, and others still play that match: then I am with those who read them too, and with nobody else. */
  private get readers(): ReadonlySet<number> | undefined {
    return this.parts.around().lobby?.readers;
  }
  /** Where I am with my voice. Nowhere, unless I am in a match. */
  private get ground(): World | undefined {
    return this.readers ? undefined : this.parts.around().session?.world;
  }

  /** The last moment all of us sat in the room, with no match on. */
  private gathered = -Infinity;
  /** The match has places for us, and I have not seen it yet. Until then we go on talking as in the room. */
  private get between(): boolean {
    return !this.parts.around().session && performance.now() - this.gathered < 15000;
  }
  private seatOf(f: Friend): number {
    const { readers } = this;
    if (readers) return readers.has(f.seat) ? -1 : 0;
    return this.between ? -1 : f.seat;
  }

  /** I saw this match before it began. Whoever comes back in the middle of one hears everybody where they are. */
  private sawStart = false;
  /** When it began, and when I first saw it. */
  private startAt = 0;
  private seenAt = 0;
  private watchStart(world: World | undefined, loading: boolean, now: number): void {
    if (!world || world.phase === 'over') this.sawStart = false;
    else if (early(world)) {
      this.sawStart = true;
      this.startAt = this.seenAt = 0;
    } else if (this.sawStart) {
      this.startAt ||= now;
      if (!loading) this.seenAt ||= now;
    }
  }
  /** How much distance counts by now. */
  private distance(now: number): number {
    return !this.sawStart ? 1 : this.seenAt ? settled((now - this.seenAt) / 1000) : 0;
  }

  /** Opens and closes the line to each friend. Once open it stays, and is only filled or left empty: that is instant. */
  private send(): void {
    const world = byKey(this.ground, this.seat, !!this.parts.around().calling);
    const me = { mic: !!this.mic, on: this.on, muted: this.shut, seat: this.seat };
    const wide = this.sawStart && (!this.startAt || performance.now() - this.startAt < (SETTLE + LATE) * 1000);
    for (const f of this.friends.values()) {
      const want = sends(me, { says: f.says, known: f.known, seat: this.seatOf(f) }, world, f.sending, wide);
      if (want === f.sending) continue;
      f.sending = want;
      if (f.line === 'open') void f.sender!.replaceTrack(want ? this.mic! : null).catch(() => undefined);
      else if (want && f.line === 'none') {
        if (performance.now() < f.again) f.sending = false;
        else void this.line(f);
      }
    }
  }

  private async line(f: Friend): Promise<void> {
    const { room, stream } = this;
    f.line = 'opening';
    try {
      await room!.addStream(stream!, { target: f.id });
      const senders = room!.getPeers()[f.id]?.connection?.getSenders() ?? [];
      const sender = senders.find((s) => s.track?.kind === 'audio');
      if (!sender) throw new Error('no line');
      f.sender = sender;
      f.line = 'open';
      // Things may have changed while it opened.
      const now = this.friends.get(f.id) === f && f.sending ? this.mic ?? null : null;
      if (sender.track !== now) await sender.replaceTrack(now);
      const how = sender.getParameters();
      for (const e of how.encodings) e.maxBitrate = RATE;
      if (how.encodings.length) await sender.setParameters(how).catch(() => undefined);
    } catch {
      if (f.line === 'opening') { f.line = 'none'; f.sending = false; f.again = performance.now() + 2000; }
    }
  }

  // --- Hearing -------------------------------------------------------------------------------------

  private hear(f: Friend): Heard | undefined {
    const { ctx, out } = this;
    if (f.heard || !f.stream || !ctx || !out || !f.stream.getAudioTracks().length) return f.heard;
    // Chrome gives Web Audio nothing from a friend unless a player holds the stream too. It stays silent.
    const audio = new Audio();
    audio.muted = true;
    audio.srcObject = f.stream;
    void audio.play().catch(() => undefined);
    const source = new MediaStreamAudioSourceNode(ctx, { mediaStream: f.stream });
    const tap = new AnalyserNode(ctx, { fftSize: 1024 });
    const tune = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 14000, Q: 0.4 });
    const gain = new GainNode(ctx, { gain: 0 });
    const seat = new Seat(ctx, (this.ears ??= ears(ctx, out)));
    // Worked out 375 times a second, not for every sample: nobody hears the difference, and eight friends cost a quarter less.
    try { tune.frequency.automationRate = 'k-rate'; } catch { /* It only costs more. */ }
    source.connect(tap);
    tune.connect(gain).connect(seat.into);
    return (f.heard = { stream: f.stream, audio, source, tap, tune, gain, seat, wall: 0, wallAt: -1, loud: 0, told: { at: -1, gain: 0, pan: 0, ahead: 1, tune: 14000 }, on: false, heardAt: 0 });
  }

  private unhear(f: Friend): void {
    const h = f.heard;
    if (!h) return;
    this.cut(h);
    f.heard = undefined;
    for (const n of [h.source, h.tap, h.tune, h.gain]) n.disconnect();
    h.seat.end();
    for (const n of h.radio?.all ?? []) n.disconnect();
    h.audio.srcObject = null;
  }

  /** No bass, no top, and driven too hard. */
  private radio(h: Heard, gain: number, at: End | undefined, world: World | undefined, me: number): void {
    if (gain <= 0 && !h.radio?.told) return;
    const ctx = this.ctx!;
    if (!h.radio) {
      const low = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 480, Q: 0.9 });
      const top = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2700, Q: 1.1 });
      const hard = new WaveShaperNode(ctx, { curve: Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 6) * 0.42) });
      const loud = new GainNode(ctx, { gain: 0 });
      const pan = new StereoPannerNode(ctx);
      h.source.connect(low).connect(top).connect(hard).connect(loud).connect(pan).connect(this.out!);
      h.radio = { all: [low, top, hard, loud, pan], gain: loud, pan, told: 0 };
    }
    const { radio } = h;
    const side = at && at.who !== me ? placed(world!.players[me], { ...at, status: 'up' }).pan : 0.12;
    if (at) radio.pan.pan.setTargetAtTime(side, ctx.currentTime, 0.05);
    if (Math.abs(gain - radio.told) > 0.004 || (gain <= 0 && radio.told > 0)) radio.gain.gain.setTargetAtTime((radio.told = Math.max(0, gain)), ctx.currentTime, 0.03);
  }

  private place(f: Friend, h: Heard, world: World | undefined, me: number, now: number): void {
    const how = f.known && !f.silenced && f.says.on ? hears(me, this.seatOf(f), world) : 'no';
    let [gain, pan, ahead, tune] = [how === 'plain' ? PLAIN : 0, 0, 1, 14000];
    if (how === 'placed') {
      const [ear, from] = [world!.players[me], world!.players[f.seat]];
      const d = apart(ear, from);
      if (d > 2 && d < FAR && now - h.wallAt > 250) {
        const blocked = wallBetween(ear, from);
        h.wall = h.wallAt < 0 ? blocked : h.wall + (blocked - h.wall) * 0.6;
        h.wallAt = now;
      } else if (d <= 2) h.wall *= 0.9;
      ({ gain, pan, ahead, tune } = sinking(placed(ear, from, h.wall), this.distance(now)));
    }
    const air = how === 'placed' ? radioed(me, this.seatOf(f), world) : { gain: 0 };
    // Next to each other the voice itself is louder.
    this.radio(h, air.gain * (1 - 0.8 * gain) * f.mouth.leveller.gain, air.at, world, me);
    h.loud = Math.max(gain, air.gain);
    // Somebody out of earshot goes through nothing at all, once the last of them has faded.
    if (gain > 0) h.heardAt = now;
    const on = gain > 0 || now - h.heardAt < 600;
    if (on !== h.on) { h.on = on; on ? h.source.connect(h.tune) : h.source.disconnect(h.tune); }
    // Each step takes fifty thousandths of a second to arrive, so more than twenty a second are for nothing. Silence does not wait.
    const { told } = h;
    if (now - told.at < 45 && !(gain === 0 && told.gain > 0)) return;
    const t = this.ctx!.currentTime;
    const loud = gain * f.mouth.leveller.gain;
    if (Math.abs(loud - told.gain) > told.gain * 0.004 || (loud === 0 && told.gain > 0)) h.gain.gain.setTargetAtTime((told.gain = loud), t, 0.05);
    if (Math.abs(pan - told.pan) > 0.004 || Math.abs(ahead - told.ahead) > 0.01) h.seat.to(-(told.pan = pan) / WIDE, (told.ahead = ahead), t, 0.05);
    if (Math.abs(tune - told.tune) > told.tune * 0.004) h.tune.frequency.setTargetAtTime((told.tune = tune), t, 0.06);
    told.at = now;
  }

  // --- Keeping, for clips ----------------------------------------------------------------------------------

  private listens?: Promise<unknown>;
  private ready = false;
  private myEar?: AudioWorkletNode;
  private myGain?: GainNode;
  /** What to add to the clock of the sound to get the clock of the match. */
  private ahead = NaN;
  private kept?: { map: unknown; time: number };
  /** How everybody was a moment ago. */
  private stood: string[] = [];

  /** True for me only after my own yes. A name stands on a film only over somebody who agrees. */
  agrees(seat: number): boolean {
    if (seat === this.seat) return settings.clips === true;
    return [...this.friends.values()].some((f) => f.seat === seat && agreed(f));
  }
  private unkeep(whose: Friend | typeof ME): void {
    if (whose === ME) this.deafen();
    else this.cut(whose.heard);
    this.keep.drop(whose === ME ? ME : whose.id);
  }
  /** Nobody listens there any more, and what is still on its way arrives nowhere. */
  private cut(h: { ear?: AudioWorkletNode; gain?: GainNode } | undefined): void {
    if (!h?.ear) return;
    h.gain?.disconnect(h.ear);
    h.ear.port.onmessage = null;
    // It ends itself, or one more would stay each time somebody walks out of earshot.
    h.ear.port.postMessage('done');
    h.ear.disconnect();
    h.ear = undefined;
  }
  private near(world: World, seat: number): boolean {
    const [me, p] = [world.players[this.seat], world.players[seat]];
    const how = hears(this.seat, seat, world);
    return how === 'plain' || (how === 'placed' && (apart(me, p) < FAR || radioed(this.seat, seat, world).gain > 0));
  }
  /** Everything goes, of everybody. */
  private wipe(): void {
    this.deafen();
    for (const f of this.friends.values()) this.cut(f.heard);
    this.keep.clear();
    this.kept = undefined;
    this.stood = [];
    this.ahead = NaN;
  }
  private saying?: (peer?: string) => Promise<unknown>;
  /** A no has to arrive, and voice off is one: whoever is not reached is told again. */
  private tell(): void {
    if (this.on && settings.clips) return this.tellAll();
    const { saying } = this;
    for (const id of this.friends.keys()) {
      const again = () => {
        if (saying && this.saying === saying && this.friends.has(id) && !(this.on && settings.clips)) void saying(id).catch(() => setTimeout(again, 500));
      };
      again();
    }
  }
  /** My own microphone is not listened to for clips any more. */
  private deafen(): void {
    this.cut({ ear: this.myEar });
    this.myGain?.disconnect();
    this.myEar = this.myGain = undefined;
  }
  /** One voice by itself. `may` is asked again for every piece that arrives: it was on its way when things changed. */
  private listen(peer: string, from: AudioNode, may: () => boolean, seat: () => number, pan: () => number): AudioWorkletNode {
    const ctx = this.ctx!;
    const ear = new AudioWorkletNode(ctx, 'listen', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' });
    ear.port.onmessage = ({ data }: MessageEvent<{ at: number; wave: Int16Array }>) => {
      if (may() && ctx === this.ctx && Number.isFinite(this.ahead)) this.keep.put(peer, seat(), data.at + this.ahead, pan(), data.wave);
    };
    from.connect(ear);
    // It gives out nothing but silence. Some browsers run only what leads to the speakers.
    ear.connect(ctx.destination);
    return ear;
  }
  private keeping(world: World | undefined): void {
    const { keep, ctx } = this;
    // Another match, or none: nothing of the last one stays.
    if (this.kept && (!world || world.map !== this.kept.map || early(world) || world.time < this.kept.time - 10)) this.wipe();
    if (!world || early(world)) return;
    this.kept = { map: world.map, time: world.time };
    keep.open = world.phase === 'over';
    const on = this.on && keeps(world) && !!ctx;
    const mine = on && settings.clips === true && !!this.mic && !this.shut;
    const some = mine || (on && [...this.friends.values()].some(agreed));
    if (some && !this.listens) {
      this.ready = false;
      // Without it there are no voices in clips, and nothing else is missing.
      this.listens = ctx!.audioWorklet?.addModule(listener).then(() => { if (this.ctx === ctx) this.ready = true; }, () => undefined);
    }
    if (on) {
      // Somebody falls where I can hear it: what was said on the way there is the story.
      const me = world.players[this.seat];
      world.players.forEach((p, i) => {
        if (me && p.status === 'down' && this.stood[i] === 'up' && apart(me, p) < FAR) keep.mark(world.time, 1 / (4 + apart(me, p)));
        this.stood[i] = p.status;
      });
      keep.tick(world.time);
      keep.rate = ctx!.sampleRate / 2;
      const ahead = world.time - ctx!.currentTime;
      this.ahead = Math.abs(ahead - this.ahead) < 0.3 ? this.ahead + (ahead - this.ahead) * 0.05 : ahead;
    }
    const able = this.ready && !!ctx;
    if (able && mine && !this.myEar && this.tapped) {
      this.myGain = new GainNode(ctx, { gain: PLAIN });
      this.tapped.connect(this.myGain);
      this.myEar = this.listen(ME, this.myGain, () => settings.clips === true && !this.shut && keeps(this.parts.around().session?.world), () => this.seat, () => 0);
    } else if (!mine && this.myEar) this.deafen();
    if (this.myGain) this.myGain.gain.value = PLAIN * this.mouth.leveller.gain;
    for (const f of this.friends.values()) {
      const h = f.heard;
      // Back under a new name, with a no: what is left of the old one goes too.
      if (f.known && f.told && f.seat >= 0 && !agreed(f)) keep.drop(f.id, f.seat);
      // They said no, and may be in the microphone of somebody who said yes. Whom I silenced I do not listen to: near me they count as talking.
      if (on && f.known && f.says.on && !agreed(f) && (f.silenced ? !f.says.muted && this.near(world, f.seat) : f.mouth.talking && !!h && h.loud > 0)) keep.hush(world.time);
      // Out of a walkie-talkie anybody's voice gets into the microphone of whoever holds it, and leaves no piece of its own: near one nothing is kept.
      const air = on && f.known && f.says.on ? outlet(world, f.seat) : undefined;
      if (air && world.players[this.seat] && apart(world.players[this.seat], air) < FAR) keep.hush(world.time);
      if (!h) continue;
      const may = able && on && agreed(f) && !f.silenced && h.on;
      // Behind the loudness: distance, walls and the peace I want from somebody are all in it.
      if (may && !h.ear) h.ear = this.listen(f.id, h.gain, () => this.friends.get(f.id) === f && agreed(f) && !f.silenced && keeps(this.parts.around().session?.world), () => f.seat, () => h.told.pan);
      else if (!may && h.ear) this.cut(h);
    }
  }

  // --- All the time -----------------------------------------------------------------------------------

  private step(): void {
    const { lobby, session, playing, loading } = this.parts.around();
    if (lobby?.room !== this.room) this.enter(lobby?.room);
    if (!this.room) return;
    const now = performance.now();
    const slow = now - this.slow > 200;
    if (slow) {
      this.slow = now;
      this.meet(lobby!, session);
      if (session) this.gathered = -Infinity;
      else if (lobby!.who.length > 1 && lobby!.who.every((w) => w.seat < 0)) this.gathered = now;
    }
    this.watchStart(session?.world, !!loading, now);
    this.aired();
    this.send();
    const { talkers, levels = [] } = this.parts;
    talkers.clear();
    let loudest = 0;
    if (this.on) {
      const me = this.seat;
      const { ground } = this;
      this.mouth.listen(this.shut ? undefined : this.tap, now);
      if (this.mouth.talking) {
        talkers.add(session?.me ?? -1);
        if (session) levels[session.me] = this.mouth.level;
      }
      this.badge.style.setProperty('--level', this.mouth.talking ? this.mouth.level.toFixed(2) : '0');
      // Everybody close by hears it, whoever they are.
      this.badge.classList.toggle('heard', this.mouth.talking && session?.world.phase === 'play' && session.world.players[me]?.status !== 'ghost');
      for (const f of this.friends.values()) {
        // Nothing is unpacked for somebody who is not in the host's list.
        const h = f.known ? this.hear(f) : f.heard;
        if (h) this.place(f, h, ground, me, now);
        f.mouth.listen(h && h.loud > 0 ? h.tap : undefined, now);
        if (!f.mouth.talking) continue;
        talkers.add(f.seat);
        if (f.seat >= 0) levels[f.seat] = f.mouth.level;
        loudest = Math.max(loudest, h!.loud);
      }
    }
    const company = this.on && [...this.friends.values()].some((f) => f.known && f.says.on && !f.silenced);
    this.keeping(session?.world);
    this.dip(aside(loudest, company));
    this.sign(playing ? session : undefined);
    this.stayOut(talkers.size > 0, now);
    if (slow) this.show();
  }

  private spoke = -Infinity;
  /** The end of the match is being told, in the show or in the film. */
  private get told(): boolean { return ['reeling', 'showing'].some((c) => document.body.classList.contains(c)); }
  /** There the badge is small and out of the way (voice.css) until somebody speaks, and a breath longer: it does not blink between two words. Whoever has to hold it to talk keeps it as it is. */
  private stayOut(speaks: boolean, now: number): void {
    if (speaks) this.spoke = now;
    const there = String(now - this.spoke < 1500 || (settings.push && document.body.classList.contains('fingers')));
    if (this.badge.dataset.there !== there) this.badge.dataset.there = there;
  }

  private dip(want: number): void {
    const to = this.on ? this.pause.next(want, performance.now()) : (this.pause.at = 1);
    if (Math.abs(to - this.dipped) < 0.04 && !(to === 1 && this.dipped !== 1)) return;
    this.dipped = to;
    this.parts.dip(to);
  }

  /** Who sits where. The host says so, so nobody can pass for someone else. */
  private meet(lobby: Lobby, session?: Session): void {
    for (const f of this.friends.values()) {
      const row = lobby.who.find((w) => w.peer === f.id);
      f.known = !!row;
      if (!row) continue;
      // While the host is away the list gives nobody a place. In the match that stands still they are where they were.
      if (row.seat >= 0) f.sat = session;
      if (row.seat >= 0 || !session || f.sat !== session) f.seat = row.seat;
      f.look = cleanLook(row.look);
      // Of two with one name only the first who comes is the one I meant.
      if (!f.name && this.silencedNames.has(row.name) && ![...this.friends.values()].some((o) => o !== f && o.silenced && o.name === row.name)) f.silenced = true;
      f.name = row.name;
    }
  }

  // --- On screen ----------------------------------------------------------------------------------------

  /** Waves over a friend you both hear and see. Never over someone hiding or behind a wall, nor over a killer who cannot be seen. */
  private sign(session: Session | undefined): void {
    const world = session && asSeen(session.world, session.me).ears;
    for (const f of this.friends.values()) {
      const p = world?.players[f.seat];
      const me = session && world?.players[session.me];
      let sign = this.signOf.get(f);
      const show = !!p && !!me && this.on && f.mouth.talking && !!f.heard && f.heard.wall < 0.5 && p.hiding < 0 && apart(me, p) < 20
        && (p.status !== 'ghost' || me.status === 'ghost') && p.status !== 'escaped';
      const at = show ? this.parts.see(p.x, p.y + (p.role === 'killer' ? 2.9 : p.limp > 0 || p.status === 'down' ? 1.5 : 2.28), p.z) : undefined;
      if (!at || at.behind) {
        if (sign) hide(sign, true);
        continue;
      }
      if (!sign) {
        sign = Object.assign(document.createElement('i'), { innerHTML: '<b></b><b></b><b></b>' });
        this.signs.append(sign);
        this.signOf.set(f, sign);
      }
      hide(sign, false);
      sign.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      sign.style.setProperty('--level', f.mouth.level.toFixed(2));
    }
  }

  private show(): void {
    const { lobby, session, playing } = this.parts.around();
    document.body.classList.toggle('playing', playing);
    this.faces(lobby, session);
    const state = !this.on ? 'off' : this.problem ? 'no' : this.mic ? 'mic' : 'ask';
    // It was on last time. It opens with the first touch.
    const waits = state === 'ask' && !!this.room && !this.wokeAt;
    const others = [...this.friends.values()].some((f) => f.known && f.says.on);
    // With voice off it shows while a match gathers, and whenever a friend could be heard.
    const offered = this.on || others || (!!session && this.friends.size > 0 && (early(session.world) || this.distance(performance.now()) < 1));
    const people = [...this.friends.values()].filter((f) => f.known);
    // Everybody sees when anybody's voice may be kept, whatever they themselves answered.
    const tape = !!session && !early(session.world) && ((this.on && settings.clips === true && people.some((f) => f.says.on)) || people.some(agreed));
    // Not in the middle of a match and not in somebody's first one, but in the room, at a pause or after the end.
    const busy = document.body.classList;
    const quiet = !session || byId('pause')?.hidden === false || (session.world.phase === 'over' && !busy.contains('showing') && !busy.contains('reeling'));
    this.ask.hidden = !(this.asked && tape) && !(quiet && this.on && !!this.mic && settings.clips === undefined && others && toLearn() === 0);
    const key = [state, this.problem, waits, this.shut, !!this.mic, !!this.room, !!session, others, offered, tape].join();
    if (key === this.drawn) return;
    this.drawn = key;
    const label = { off: 'Voice off', mic: 'Voice on', ask: waits ? 'Touch to talk' : 'Allow the microphone', no: this.problem === 'refused' ? 'Microphone blocked' : 'No microphone' }[state];
    const picture = { off: ICON.off, mic: ICON.mic, ask: ICON.mic, no: ICON.no }[state];
    for (const b of this.switches) {
      const round = b.classList.contains('round');
      b.innerHTML = round ? picture : `${picture}<span>${label}</span>`;
      b.dataset.mic = waits ? 'waits' : state;
      // A friend is talking to somebody who cannot hear it.
      b.classList.toggle('calls', others && state === 'off');
      if (round) b.title = label;
      if (round) b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', String(this.on && !waits));
      b.style.opacity = waits ? '0.6' : '';
      if (b === this.switches[0]) b.dispatchEvent?.(new Event('change'));
    }
    // Alone there is nobody to talk to.
    if (this.switches[1]) this.switches[1].hidden = !this.room;
    this.badge.hidden = !offered || !this.room;
    this.badge.className = state === 'off' ? 'muted off' : state === 'no' ? 'muted deaf' : waits ? 'waits' : state === 'ask' ? 'asks' : settings.push ? (this.shut ? 'waits' : '') : this.muted ? 'muted' : '';
    this.badge.disabled = state === 'ask' && !waits;
    this.badge.innerHTML = `${state !== 'mic' ? picture : this.muted ? ICON.off : ICON.mic}<u>${act('noise')}</u><kbd>${capOf('KeyT', () => 'Mouse')}</kbd>`;
    if (tape) this.badge.append(Object.assign(document.createElement('i'), { className: 'tape', innerHTML: '<b></b><b></b>' }));
    this.badge.title = tape ? 'Voices are kept for clips' : '';
    this.badge.setAttribute('aria-label', (state !== 'mic' ? label : settings.push ? 'Talk' : this.muted ? 'Unmute' : 'Mute') + (tape ? '. Voices are kept for clips' : ''));
  }

  /** The little microphones on faces, in the waiting room and on the pause screen. */
  private faces(lobby: Lobby | undefined, session: Session | undefined): void {
    const rows = document.querySelectorAll<HTMLElement>('#members > li:not(.empty)');
    // As soon as one of us talks here, everybody's sign says who does and who cannot.
    const some = this.on || [...this.friends.values()].some((f) => f.known && f.says.on);
    if (!session) rows.forEach((row, i) => {
      const who = lobby?.who[i];
      const f = who && this.friends.get(who.peer);
      const self = !!who && (who.peer === this.self || (!who.peer && lobby!.hosting));
      row.classList.toggle('speaks', self ? this.mouth.talking : !!f?.mouth.talking);
      let b = row.querySelector<HTMLButtonElement>('.hush');
      if (!some) return b?.remove();
      if (!b) (row.querySelector('.sign') ?? row).append((b = Object.assign(document.createElement('button'), { type: 'button', className: 'hush' })));
      this.paint(b, f, self);
    });
    const talking = [...this.friends.values()].filter((f) => f.known && this.on);
    this.list.hidden = !talking.length || !session;
    if (this.list.hidden) return;
    for (const old of [...this.list.children]) if (!talking.some((f) => f.id === (old as HTMLElement).dataset.peer)) old.remove();
    for (const f of talking) {
      let row = [...this.list.children].find((r) => (r as HTMLElement).dataset.peer === f.id) as HTMLElement | undefined;
      if (!row) {
        row = document.createElement('li');
        row.dataset.peer = f.id;
        const mug = Object.assign(document.createElement('button'), { type: 'button', onclick: () => this.silence(f, !f.silenced) });
        mug.append(Object.assign(document.createElement('img'), { src: `/art/face-${f.look}.webp`, alt: '', width: 144, height: 144 }));
        row.append(mug, Object.assign(document.createElement('span'), { className: 'hush' }), Object.assign(document.createElement('b'), { textContent: f.name }));
        this.list.append(row);
      }
      row.classList.toggle('off', f.silenced);
      row.classList.toggle('speaks', f.mouth.talking);
      const called = row.querySelector('b')!;
      if (called.textContent !== f.name) called.textContent = f.name;
      const mug = row.querySelector('button')!;
      mug.setAttribute('aria-label', `${f.silenced ? 'Unmute' : 'Mute'} ${f.name}`);
      this.paint(row.querySelector<HTMLElement>('.hush')!, f, false);
    }
  }

  private paint(b: HTMLElement, f: Friend | undefined, self: boolean): void {
    const crossed = self ? this.muted || !this.on || !!this.problem : !!f?.silenced;
    const quiet = self ? !this.mic : !f?.says.on || f.says.muted;
    const key = `${crossed}${quiet}`;
    if (b.dataset.is === key) return;
    b.dataset.is = key;
    b.classList.toggle('off', crossed);
    b.innerHTML = crossed || quiet ? ICON.off : ICON.mic;
    if (!(b instanceof HTMLButtonElement)) return;
    b.setAttribute('aria-label', self ? (crossed ? 'Unmute' : 'Mute') : `${crossed ? 'Unmute' : 'Mute'} ${f?.name ?? ''}`);
    b.onclick = () => { self ? this.badge.click() : f && this.silence(f, !f.silenced); this.show(); };
  }

  /** For the tests: the level heard from each friend in each ear is measured on `out`. */
  get insides() {
    return { ctx: this.ctx, out: this.out, mic: this.mic, dipped: this.dipped };
  }
}
