/** All sound is made in code, so there are no files to load. This is the way in: the rest is in src/audio/. */
import { mouthing } from './render/lips';
import { Ambience, type Creature } from './audio/ambience';
import { RATE } from './audio/dsp';
import { Bored } from './audio/bored';
import { Foley } from './audio/foley';
import { hideKind } from './audio/ground';
import { Mixer, type Playing } from './audio/mixer';
import { Score } from './audio/score';
import { TWISTS } from './audio/nights';
import { isGadget } from './sim/gadgets';
import { say } from './audio/throats';
import { GESTURE } from './audio/foley';
import type { Made } from './audio/worker';
import { IN_BOAT, ON_GROUND, isPart, type GameEvent, type Player, type SoundName, type World } from './sim/game';
import { BOAT, CANNONS, LOCKS, clamp, dist, landHeight, type Vec2 } from './sim/island';
import { bellAt, worksAt, gateAt, inVain } from './sim/vaults';
import { BELLS } from './sim/vaulthouse';
import { PLAIN } from './render/quality';
import { CrackerSound } from './audio/crackers';
import { HiveSound } from './audio/hive';
import { GunSound } from './audio/musket';
import { KegSound } from './audio/powder';
import { SpringSound } from './audio/spring';

/** What the totem mutters when nobody is holding it. Only heard, never shown. */
const MUTTER = ['Hm hm hmm. Hmm hm.', 'Is it lunch?', 'One foot. Two foot. No. No feet.', 'Somebody? Anybody? Meat?', 'Left a bit. No. Forget it.', 'La la la. Bones.', 'My nose itches. I have no hands.', 'Nobody ever visits...', 'Seven. Eight. Lost count.', 'What a lovely night to be a rock.', 'Mmm. Hungry.', 'Hello?', 'So hungry...', 'Coconut. Coconut. Fish.', 'Who is there?', 'Bored. Bored. Bored.', 'I smell you...'];

/** What gets in from outside: all of it but the top through leaves, half through cloth, and only a boxy rest through tin or staves. */
const INSIDE = { bush: [4200, 20, 0.5], tent: [2100, 20, 0.5], locker: [950, 130, 3.2], barrel: [640, 20, 2.4] } as const;
/** And once the place has opened. */
const OPEN = [9000, 20, 0.5] as const;

/** Without the players' names, or somebody called 'back' would be good news. Whole words only: 'it' is not in 'fitted'. */
const unnamed = (said: string, names: string[]) => names.filter(Boolean).reduce(without, said);
/** One pattern for all names, used once right here: made for each name at the first news of a match, they held a picture up for 4 ms. */
const LETTER = /[\p{L}\p{N}]/u;
LETTER.test('a');
function without(said: string, name: string): string {
  let [out, from] = ['', 0];
  for (let at = said.indexOf(name); at >= 0; at = said.indexOf(name, at + 1)) {
    if (at < from) continue;
    const [before, after] = [[...said.slice(Math.max(0, at - 2), at)].pop(), [...said.slice(at + name.length, at + name.length + 2)][0]];
    if ((before && LETTER.test(before)) || (after && LETTER.test(after))) continue;
    out += said.slice(from, at);
    from = at + name.length;
  }
  return out + said.slice(from);
}

/** Good news rises, bad news sinks, and the rest is one low bell. */
export const tidings = (said: string, names: string[] = []) => {
  const text = unnamed(said, names);
  if (/dead are back/i.test(text)) return 'news';
  return /fitted|ready|back/i.test(text) ? 'news-good' : /is down|ghost|took|went home|caught/i.test(text) ? 'news-bad' : 'news';
};

/**
 * On a weak machine the sound runs at the speed all of it was made at, not at the card's: a third less work, and as loud in
 * every band that can be heard. It is asked for thirty thousandths of a second at a time, or one late moment would crackle.
 * Only Chrome and its kin are known to do the first part well.
 */
const speakers = (weak: boolean): AudioContext => {
  if (weak) try { return new AudioContext({ latencyHint: 0.03, ...('userAgentData' in navigator && { sampleRate: RATE }) }); } catch { /* As on any other machine, then. */ }
  return new AudioContext({ latencyHint: 'interactive' });
};
const throat = (look: number) => `throat${((look % 8) + 8) % 8}`;
/** What tonight needs beside the usual, in the order to make it: your own voice, his things and the night's, and then the others' voices. */
export const wanted = (world: World, me: Player): string[] => {
  const twist = tonightOf(world);
  return [throat(me.look), world.killerLook, ...('guise' in me ? ['gimmick'] : []), ...(twist?.name === 'chaos' ? ['chaos', 'airdrop', 'beast'] : twist ? [twist.name === 'drop' ? 'airdrop' : twist.name] : []), ...(world.kegs || CANNONS.length ? ['blast'] : []), ...world.items.filter(isGadget).map((i) => i.kind), 'musket', ...world.players.map((p) => throat(p.look))];
};
const offlineClock = (ctx?: BaseAudioContext) => ctx instanceof OfflineAudioContext;

/** What is different tonight, if anything is. */
const tonightOf = (world: World) => (world as { twist?: { name: string; says?: string } }).twist;

export class Sound {
  private ctx?: BaseAudioContext;
  private mix?: Mixer;
  private ambience!: Ambience;
  private foley!: Foley;
  private bored = new Bored();
  private score!: Score;
  private worker?: Worker;
  /** Speech has a worker of its own, or an early tip would wait behind the menu music. */
  private mouth?: Worker;
  private waiting: Extract<Made, { t: 'sound' }>[] = [];
  private asked = new Map<number, (m?: Extract<Made, { t: 'said' }>) => void>();
  private asks = 0;
  private world?: World;
  private me = 0;
  /** Turns of `idle` since the last picture of a match. A frozen page misses pictures but no turns. */
  private missed = 99;
  /** The clock was stopped, so what happened meanwhile is old news. */
  private stale = false;
  /** Seconds the match has stood still, and what its clock said: somebody alone paused it, or all wait for a friend. */
  private stood = 0;
  private stoodAt = -1;
  private stings: Playing[] = [];
  private jolted = -9;
  private lastHorn = false;
  /** Seconds until the gong of the blood moon. */
  private moonIn = 0;
  /** When the cord was last pulled, and how many times in a row. */
  private cranked = -9;
  private pulls = 0;
  /** Until when the engine is too loud for anybody to speak. */
  private roars = 0;
  private blows = 0;
  private clangAt = -99;
  private yelled = -99;
  /** The engine is turned down for a line of the totem until then. */
  private bowed = 0;
  private slow = 0;
  private running?: Playing;
  private fedAt = -99;
  private caught = false;
  /** Seconds until the boat went, a moment ago. */
  private left = 0;
  private speech?: Playing;
  private overAt = -1;
  private wasWaiting = true;
  private status: Player['status'] = 'up';
  private hp = 3;
  private aboard = 0;
  private mutterIn = 12;
  private told = -30;
  private tellings = 0;
  /** When a part was last taken out of the boat, and when you last came back from the dead. */
  private robbedAt = -9;
  private roseAt = -9;
  private late?: { how: 'win' | 'lose' | 'off'; at: number };
  /** Who carries what, and since when. */
  private carried: { what: number; at: number }[] = [];
  private hidden = -1;
  /** How far the place you hide in has opened (quiet.ts): the island is heard again. */
  airy = 0;
  private opened = false;
  private inside: (typeof INSIDE)[keyof typeof INSIDE] = INSIDE.bush;
  muted = false;
  /** A phone, or an old laptop: fewer voices, shorter echo, fewer takes of each sound. */
  private small: boolean;
  /** Making the sounds takes a phone half a minute of work, so it begins only after this. */
  static after?: Promise<unknown>;

  /** Every sound has been made. */
  readonly made: Promise<void>;

  /** The same sounds for a film: on a clock moved by `hand`, and nobody hears it. */
  copy(tape: OfflineAudioContext, hand: { now: number }): Sound {
    return new Sound(tape, this.small, this, hand);
  }

  /** A test may bring its own clock and speakers. So does a film, with the sounds of the game `from` which it is made (none is made again) and a clock moved by `hand`. */
  constructor(offline?: OfflineAudioContext, light = false, private from?: Sound, hand?: { now: number }) {
    let done!: () => void;
    this.made = new Promise((r) => (done = r));
    this.small = offline ? light : (matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4);
    if (offline && from) {
      done();
      this.small = from.small;
      this.open(offline, from.small, hand);
      if (from.mix) this.mix!.borrow(from.mix);
      for (const m of from.waiting) this.take(m);
      return;
    }
    try {
      // One that breaks is replaced, once.
      const hire = (job: '' | 'mouth', heard: (m: Made) => void, left: (next?: Worker) => void, again = true): Worker => {
        const w = new Worker(new URL('./audio/worker.ts', import.meta.url), { type: 'module', name: `${this.small ? 'small' : 'all'} ${job}`.trim() });
        w.onmessage = ({ data }: MessageEvent<Made>) => heard(data);
        w.onerror = () => { w.terminate(); left(again ? hire(job, heard, left, false) : undefined); };
        return w;
      };
      // Whoever begins now has not been told yet that a match goes on.
      const begin = () => void (this.worker = hire('', (m) => { if (m.t === 'done') { done(); this.worker?.terminate(); } else this.take(m); }, (next) => { this.worker = next; this.eased = false; if (!next) done(); }), this.eased = false);
      if (Sound.after) void Sound.after.then(begin);
      else begin();
      this.mouth = hire('mouth', (m) => {
        if (m.t === 'said') { this.asked.get(m.id)?.(m); this.asked.delete(m.id); }
        else if (m.t === 'got') this.needed.set(m.need, true);
        else this.take(m);
      }, (next) => {
        this.mouth = next;
        // Nobody may wait for a line that never comes.
        for (const answer of this.asked.values()) answer();
        this.asked.clear();
        for (const [need, got] of this.needed) if (!got) next?.postMessage({ need });
      });
    } catch { /* No workers here: the game is silent but still runs. */ }
    if (offline) {
      this.open(offline, light);
      return;
    }
    // Browsers only allow sound after a click or a key, and may take it away again.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, () => this.wake(), { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (this.ctx) document.hidden ? this.rest() : this.wake(); });
    document.addEventListener('click', (e) => { if ((e.target as Element).closest?.('button')) this.mix?.play('click', { bus: 'ui' }); }, { capture: true });
    document.addEventListener('pointerover', (e) => {
      const button = (e.target as Element).closest?.('button');
      if (e.pointerType === 'mouse' && button && !button.contains(e.relatedTarget as Node)) this.mix?.play('hover', { bus: 'ui' });
    });
    setInterval(() => this.idle(), 120);
  }

  /** On a weak machine the making of sounds took every second picture from the first match. It rests in between while one is played. */
  private ease(on: boolean): void {
    if (on === this.eased || !(this.small || PLAIN)) return;
    this.eased = on;
    this.worker?.postMessage({ ease: on });
  }
  private eased = false;

  private take(m: Made): void {
    if (m.t !== 'sound') return;
    if (this.mix) this.mix.add(m.name, m.take, m.wave, m.rate);
    else this.waiting.push(m);
  }

  /** Has sounds made that most nights can do without (nights.ts): 'musket', 'gimmick', 'airdrop', 'rowboat', 'beast', 'parrots'. Ask as soon as it is known that tonight has them. */
  need(...what: string[]): void {
    for (const w of what) if (!this.needed.has(w)) { this.needed.set(w, false); this.mouth?.postMessage({ need: w }); }
  }
  /** Somebody opens their mouth now: theirs before all others. */
  private rush(what: string): void {
    if (!this.needed.has(what)) this.needed.set(what, false);
    if (!this.needed.get(what)) this.mouth?.postMessage({ need: what, soon: true });
  }
  /** What was asked for, and whether it has come. */
  private needed = new Map<string, boolean>();

  wake(): void {
    if (!this.ctx) {
      try { this.open(speakers(this.small || PLAIN), this.small); } catch { return; }
    }
    if (this.muted) return this.rest();
    // Without this an iPhone with its ringer off plays nothing. Voice chat asks for more, so leave that alone.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    try { if (session?.type === 'auto') session.type = 'playback'; } catch { /* Older Safari. */ }
    const ctx = this.ctx as AudioContext;
    if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined);
    this.mix!.loud(1, 0.3);
  }

  /** Somebody calls out in the waiting room or behind the results, `who` is their look, or the killer's name, `side` where they stand in the picture, from -1 to 1. */
  call(id: number, who: string, emote: number, side = 0): void {
    const [, what, wait = 0] = GESTURE[emote] ?? [];
    const now = performance.now() / 1000;
    if (!what || now - (this.called.get(id) ?? -99) < 2.2) return;
    this.called.set(id, now);
    this.rush(/^\d$/.test(who) ? `throat${who}` : who);
    // The first time their voice is still being made.
    const from = now;
    const speak = (): void => {
      const late = performance.now() / 1000 - from;
      if (this.mix?.has(say(what, who))) this.mix.play(say(what, who), { bus: 'body', gain: 0.8, pan: 0.7 * Math.max(-1, Math.min(1, side)), wait: Math.max(0, wait - late) });
      else if (late < 1) setTimeout(speak, 80);
    };
    speak();
  }
  private called = new Map<number, number>();

  /** The game's own sound for a film. Voice chat has its own way to the speakers and is never in it. */
  tap(): { stream: MediaStream; end(): void } | undefined {
    return this.ctx instanceof AudioContext ? this.mix?.tap() : undefined;
  }

  /** For the log: whether sound comes out at all, and how often and how long it had holes (only newer browsers count them). */
  get health(): { state: string; gaps?: number; lost?: number } | undefined {
    const stats = (this.ctx as { playbackStats?: { underrunEvents: number; underrunDuration: number } } | undefined)?.playbackStats;
    return this.ctx && { state: this.muted ? 'muted' : this.ctx.state, gaps: stats?.underrunEvents, lost: stats && Math.round(stats.underrunDuration * 1000) };
  }

  /** The way to the speakers for what friends said in the best moments. None while nothing can be heard. */
  speakers(): { ctx: BaseAudioContext; out: AudioNode } | undefined {
    return this.ctx && this.mix?.live && !this.muted ? { ctx: this.ctx, out: this.mix.beside } : undefined;
  }
  /** Steps back while somebody speaks in the film. */
  aside(to: number): void {
    if (to === this.film) return;
    this.film = to;
    this.under(Math.min(this.low, to));
  }
  private film = 1;

  /** Voice chat: steps back while a friend speaks. 1 is normal. */
  dip(to: number): void {
    this.low = to;
    this.under(Math.min(to, this.film));
    // Somebody is speaking, not only there.
    if (this.score) this.score.talk = to < 0.8;
  }
  private low = 1;
  /** Everything makes room, and what is always there makes a little more. */
  private under(to: number): void {
    this.mix?.beneath(to);
    this.mix?.lean(to < 0.8 ? 0.75 : 1);
  }

  private open(ctx: BaseAudioContext, light: boolean, hand?: { now: number }): void {
    this.ctx = ctx;
    this.mix = new Mixer(ctx, light, hand);
    this.ambience = new Ambience(this.mix);
    this.foley = new Foley(this.mix);
    this.score = new Score(this.mix);
    Object.assign(this.foley, this.heard);
    this.foley.tread = () => this.score.band.yield();
    // What was made before the first click is seventy megabytes by now. As much as eight thousandths of a second allow at a time, the most urgent first.
    const few = () => {
      const from = performance.now();
      for (let w; (offlineClock(ctx) || performance.now() - from < 8) && (w = this.waiting.shift()); ) this.mix!.add(w.name, w.take, w.wave, w.rate);
      if (this.waiting.length) setTimeout(few, 4);
    };
    few();
    this.under(this.low);
    this.mix.levels(...this.chosen);
    this.mix.loud(this.muted ? 0 : 1, 0.3);
    // A phone call or another app may stop the clock without telling anyone else.
    ctx.onstatechange = () => { if (ctx.state === 'suspended' && !this.muted && !offlineClock(ctx) && !document.hidden) void (ctx as AudioContext).resume().catch(() => undefined); };
  }

  /** Fades out and stops the clock, so a silent game costs nothing. */
  private rest(): void {
    this.mix?.loud(0, 0.1);
    setTimeout(() => { if (this.ctx && (document.hidden || this.muted)) void (this.ctx as AudioContext).suspend(); }, 250);
  }

  // Recorded voices use this clock too. Their own slider and the reel's microphone button
  // decide whether to play them, independently of the two game channels.
  private replaying = false;
  replay(on: boolean): void {
    this.replaying = on;
    this.levels(...this.chosen);
  }

  /** How loud people want it, each from 0 to 1. */
  levels(sounds: number, music: number): void {
    this.chosen = [sounds, music];
    this.mix?.levels(sounds, music);
    const silent = !this.replaying && sounds + music === 0;
    if (this.muted !== silent) this.mute(silent);
  }
  private chosen: [number, number] = [1, 1];

  mute(on: boolean): void {
    this.muted = on;
    if (!this.ctx) return;
    on ? this.rest() : this.wake();
  }

  /** What to do while no match is running: menu music, and tidying up after the last one. */
  idle(): void {
    const { mix } = this;
    if (!offlineClock(mix?.ctx) && document.hidden) return;
    this.missed++;
    if (!mix?.live) return;
    if (this.late) {
      // Long ago by now: straight on to what plays behind the results.
      if (performance.now() - this.late.at < 20000) this.play(this.late.how);
      else { this.late = undefined; this.overAt = mix.now - 2; this.score.stop(); }
    }
    const playing = this.missed < 9;
    // A long stop of the pictures is not the end of the match: five seconds without any is.
    this.ease(this.missed < 40);
    if (!playing && this.world) {
      this.world = undefined;
      this.ambience.stop();
      this.score.stop();
      this.stopBoat();
      mix.clear(0.5);
      this.speech?.stop(0.3);
      for (const v of this.stings.splice(0)) v.stop(0.5);
      mix.colour(15000, 20);
      mix.space(0, 1);
    }
    const over = this.overAt >= 0 && mix.now - this.overAt > 1;
    const { band } = this.score;
    if ((!playing || over) && !band.busy) {
      band.mood = { ...band.mood, place: 'menu' };
      band.loud(over && playing ? 0.6 : 0.85, 2);
    }
    this.night(!playing);
    // Also while the pictures stutter: the band must not trip over a slow one.
    band.update();
    if (!playing) mix.update();
  }

  /** Behind the menu: the same night, seen from a safe fire. */
  private evening: Playing[] = [];
  private night(on: boolean): void {
    if (!on) { for (const v of this.evening.splice(0)) v.stop(1.5); return; }
    if (this.evening.length || !this.mix!.has('fire') || !this.mix!.has('crickets')) return;
    for (const [name, gain, side] of [['crickets', 0.5, -0.35], ['fire', 0.3, 0.3]] as const) {
      const v = this.mix!.play(name, { gain, pan: side, fadeIn: 3 });
      if (v) this.evening.push(v);
    }
  }

  /** Somebody sails: the motor is not to stop with the match. */
  private get sails(): boolean { return this.world?.phase === 'over' && this.world.engine >= 1 && this.world.players.some((p) => p.status === 'escaped'); }
  private gone = -9;
  /** With every picture: seconds since the boat tore its ropes, below 0 before. The motor pulls, the rope snaps, and it grows quiet with the distance. */
  leaves(gone: number): void {
    const { mix, gone: was } = this;
    this.gone = gone;
    if (!mix?.live || !this.sails) return;
    if (gone >= 0 && was < 0 && gone < 1) {
      mix.play('crack', { at: BOAT, rate: 1.35 });
      mix.play('swing', { at: BOAT, rate: 1.2, wait: 0.03 });
      mix.play('splash', { at: BOAT, wait: 0.22 });
      this.running?.fade(1.5, 0.25);
    }
    if (gone >= 2 && was < 2) this.running?.fade(0.55, 1.6);
    if (gone >= 4 && was < 4) this.running?.stop(4);
  }

  private stopBoat(): void {
    this.running?.stop(0.8);
    this.running = undefined;
  }

  /** Call for every event of the match. */
  hear(e: GameEvent): void {
    if (e.type === 'sound') this.play(e.name, e);
    else if (e.type === 'blast') { if (this.mix?.live && this.world) this.kegs.bang(this.mix, this.world.players[this.me], e); }
    else if (e.type === 'tip') e.by ? this.mix?.play('note') : void (this.saying = this.speak(e.text, e.mood));
    else if (e.type === 'news') {
      const me = this.world?.players[this.me];
      // The moon has a gong of its own, and so has he when he is let loose.
      const names = this.world?.players.map((p) => p.name) ?? [];
      const said = unnamed(e.text, names);
      if (/moon|is awake/i.test(said)) return;
      // What happened to you has its own tune, and so has a part that goes in beside you.
      if (me && (e.text.startsWith(`${me.name} `) || /fitted|ready|took|caught/.test(said))) return;
      this.mix?.play(tidings(said), { bus: 'ui', gain: 0.6 });
    }
    else if (e.type === 'ping' && e.why === 'reveal') {
      // The first is a shock. While it goes on it is only a reminder.
      const now = this.mix?.now ?? 0;
      this.tellings = now - this.told < 20 ? this.tellings + 1 : 0;
      // Every six seconds to the tick would be a clock, so from the fourth on only now and then, and never quite on time.
      // In a duel they are few, and each is one both should notice.
      if (this.world?.duel || this.tellings < 3 || Math.random() < 0.4) {
        // The heart of whoever it is, from where they are.
        const wait = this.tellings ? Math.random() * 0.9 : 0;
        for (const n of [0, 1]) this.mix?.play('heart', { at: { x: e.x, z: e.z }, near: 30, far: 200, gain: (this.tellings ? 0.5 : 1.2) * (n ? 0.7 : 1), wait: wait + n * 1.15 });
      }
      this.told = now;
    }
  }

  private ask(text: string, mood: number): Promise<Extract<Made, { t: 'said' }> | undefined> {
    if (this.from) return this.from.ask(text, mood);
    if (!this.mouth) return Promise.resolve(undefined);
    const id = ++this.asks;
    return new Promise((done) => { this.asked.set(id, done); this.mouth!.postMessage({ id, text, mood }); });
  }
  /** A line on its way. A film stops its clock for it. */
  saying?: Promise<void>;
  /** The totem reads its line out loud, more or less. */
  async speak(text: string, mood = 1, gain = 1): Promise<void> {
    if (!(this.mouth || this.from) || !this.mix?.live || this.overAt >= 0 || (text === text.toUpperCase() && /FEED/.test(text))) return;
    const asked = performance.now();
    const said = await this.ask(text, mood);
    if (!said || this.overAt >= 0) return;
    const { mix, world } = this;
    const totem = world?.items.find((i) => i.kind === 'totem');
    if (!world || !totem || !mix.live) return;
    // A busy phone may take its time. By then the bubble has gone.
    if (!offlineClock(mix.ctx) && performance.now() - asked > 1500) return;
    const buffer = new AudioBuffer({ length: said.wave.length, sampleRate: RATE, numberOfChannels: 1 });
    buffer.copyToChannel(said.wave as Float32Array<ArrayBuffer>, 0);
    this.speech?.stop(0.2);
    const mine = totem.holder === this.me;
    // Held against your chest it is in both ears. A whisper meant for you arrives from nowhere.
    const away = mine ? 0 : dist(totem, world.players[this.me]);
    if (world.sailing > 0) gain *= 1.25;
    // First the tune about what happened to you, then the comment.
    const busy = this.stings.some((s) => !s.over) || this.score.band.telling > 0;
    const wait = Math.max(this.stings.some((s) => !s.over) ? 0.8 : 0, Math.min(1.5, this.score.band.telling), Math.min(2, this.roars - mix.now));
    // In a chase it has to be heard over his boots.
    if (mine && this.score.hot > 0.3) { gain *= 1.35; mix.hush(/^(boot-|shoe-|bone-)/, 0.75); }
    // Farther off it carries by some magic, or it would be gone at forty metres and in your head at forty-one.
    this.speech = mix.start('speech', buffer, -22, mine || away > 40 ? { bus: 'body', gain: mine ? gain : gain * 0.5, wait } : { at: totem, near: 5 + 20 * clamp((away - 8) / 32, 0, 1), far: 90, gain, wait });
    if (!this.speech) return;
    const { speech } = this;
    const from = mix.now + wait;
    if (!this.from) mouthing(said.open, () => mix.now - from, () => speech.over || this.speech !== speech);
    // While it talks the engine and his steps make room for it.
    if (away < 12) this.foley.tame = mix.now + wait + buffer.duration;
    if (this.running && world.sailing > 0) { this.running.fade(0.6, 0.15); this.bowed = mix.now + wait + buffer.duration; }
    // A long gong or tune that is not over yet goes on underneath.
    mix.duck(busy ? 0.25 : world.sailing > 0 || this.score.hot > 0.3 ? 0.35 : 0.6, buffer.duration - 0.3, wait);
  }

  /** For the tests: everything asked for has arrived. */
  get settled(): boolean {
    return this.asked.size === 0 && (!this.mouth || [...this.needed.values()].every(Boolean));
  }

  get stats(): { voices: number; most: number; stolen: number; played: number; danger: number; omen: number; around: string } | undefined {
    return this.mix && { voices: this.mix.count, ...this.mix.tally, danger: this.score.danger, omen: this.score.omen, around: this.ambience.now };
  }

  /** The two answers to a press: done, or not now. The same everywhere. Before either, your hand goes out. */
  sign(what: 'yes' | 'no' | 'press' | 'flowers' | 'crown'): void {
    // The flowers lie on somebody's head: two bright answers, one over the other.
    if (what === 'crown') {
      this.mix?.play('yes', { bus: 'ui' });
      return void this.mix?.play('yes', { bus: 'ui', rate: 1.335, wait: 0.17 });
    }
    this.mix?.play(what === 'press' ? 'reach' : what === 'flowers' ? 'rustle' : what, what === 'press' ? {} : { bus: 'ui' });
  }

  /** What passes between you and the totem, and nobody else hears: it asks, you answered (never which way), it wants its due. `collected` is for everybody. */
  moment(what: 'offer' | 'sworn' | 'debt' | 'collected'): void {
    const { mix } = this;
    if (!mix?.live) return;
    this.speech?.stop(0.2);
    mix.duck(what === 'collected' ? 0.2 : 0.45, what === 'offer' ? 3 : 1.4);
    // Not with the band, which has just been told to step back.
    this.sting(what, 0, 'ui');
  }

  /** 'off': it was called off. The match falls silent like any other, but there is no tune to tell how it went. */
  play(name: SoundName | 'win' | 'lose' | 'off', e?: Vec2): void {
    const { mix, world } = this;
    // It ended while the sound was off: its last tune is still owed.
    if (!mix?.live) { if (name === 'win' || name === 'lose' || name === 'off') this.late = { how: name, at: performance.now() }; return; }
    if (name === 'win' || name === 'lose' || name === 'off') {
      this.late = undefined;
      this.overAt = mix.now;
      this.score.stop();
      if (!this.sails) this.stopBoat();
      this.speech?.stop(0.2);
      for (const v of this.stings.splice(0)) v.stop(0.15);
      const role = world?.players[this.me].role;
      this.score.band.loud(1, 0.1);
      if (name !== 'off') this.score.band.end(name === 'lose' ? 'killed' : role === 'killer' ? 'hunter' : role === 'traitor' ? 'traitor' : 'escaped');
      return;
    }
    if (!e || !world) return;
    const me = world.players[this.me];
    const who = world.players.reduce((a, b) => (dist(b, e) < dist(a, e) ? b : a));
    // A guest is a few steps ahead of what the host says he did.
    const lead = Math.min(2.2, me.speed * 0.28);
    const mine = who === me && dist(me, e) < 1.2 + lead;
    const killer = world.players.find((p) => p.role === 'killer');
    const at = { x: e.x, z: e.z, y: dist(who, e) < 1.5 ? who.y + 1 : undefined };
    // The same act a hundred times a night, and never at quite the same pitch.
    const rate = 0.95 + Math.random() * 0.1;
    const spot = mine ? { bus: 'body' as const, rate } : { at, rate };
    // Foley heard whoever goes into the water, and how hard. Here it is only for things.
    if (name === 'splash') { if (dist(who, e) > 1.2) mix.play('dip', { at }); return; }
    // What only some nights have (sim/twists). A parrot tells what it heard, in its own way.
    const rare = name as string;
    const twist = tonightOf(world);
    if (rare === 'mimic') { if (twist?.says) mix.play(`parrots-${twist.says}`, { at, rate }); return; }
    // Birds go up where he runs (sim/flock.ts). Night air would swallow it long before anybody could use it, so here only the side and a little less with every metre tell where.
    if (rare === 'flock') {
      const { ear } = mix;
      const [dx, dz] = [e.x - ear.x, e.z - ear.z];
      const d = Math.hypot(dx, dz);
      const [side, ahead] = [(-dx * Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / (d || 1), (dx * Math.sin(ear.yaw) + dz * Math.cos(ear.yaw)) / (d || 1)];
      if (d > 170) return;
      mix.play('flock', { pan: side * 0.85 * Math.min(1, d / 6), gain: (1 - 0.62 * Math.min(1, d / 170)) * (ahead < 0 ? 0.75 : 1), rate: rate * (ahead < 0 ? 0.94 : 1) });
      // The ones that flee come over you.
      if (d > 30 && d < 150) for (let i = 0; i < 4; i++) mix.play('flap', { wait: d / 17 - 0.5 + i * 0.35, pan: side * (0.7 - i * 0.45), gain: 0.8 });
      return;
    }
    // Something stuck gives a groan (sim/toll.ts): iron, low, over half the island. Again only the side and the loudness tell where.
    if (rare === 'groan') {
      const { ear } = mix;
      const [dx, dz] = [e.x - ear.x, e.z - ear.z];
      const d = Math.hypot(dx, dz);
      if (d > 170) return;
      const pan = ((-dx * Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / (d || 1)) * 0.85 * Math.min(1, d / 6), gain = 1.25 * (1 - 0.72 * (d / 170));
      mix.play('creak', { pan, gain, rate: 0.42 });
      mix.play('pull', { pan, gain, rate: 0.5, wait: 0.25 });
      return;
    }
    if (rare === 'feast') { mix.play('eat', { at, rate }); this.score.band.sting('fed'); return; }
    // He puts on somebody's face, or he is himself again. Whoever was fooled gets the laugh as well.
    switch (rare) {
      case 'poof':
        if (!mix.play('gimmick-balloon', { at, rate })) { mix.play('bounce', { at, rate: 0.7 }); mix.play('squeak', { at, wait: 0.08 }); }
        if (!killer) mix.play('gimmick-laugh', { at, wait: 0.25 });
        return;
    }
    // It comes from everywhere: nobody learns where the totem lies.
    if (rare === 'laugh') { mix.play('chaos-laugh', {}); return; }
    // One jump of the whole island, although word of it comes once for everybody on it.
    if (rare === 'jolt') {
      if (mix.now - this.jolted > 1) { this.jolted = mix.now; mix.play('chaos-jolt', {}); }
      return;
    }
    if (TWISTS[rare]) { mix.play(TWISTS[rare], { at, rate: rare === 'plane' ? 1 : rate }); return; }
    // Big moments get a hole cut for them.
    const big = { hit: 0.35, bite: 0.6, yell: 0.9, honk: 0.35, down: 0.6 }[name as string];
    if (big && dist(me, e) < 22) mix.duck(mine ? 0.2 : 0.35, mine && name === 'hit' ? 0.6 : big);
    if (name === 'hit' && dist(me, e) < 8 && this.foley.blow) mix.duck(0.2, 0.6);
    switch (name) {
      case 'hit':
        // Nobody was in its way, and nobody struck it: the boar has run into something that does not give.
        if ((twist?.name === 'beast' || twist?.name === 'chaos') && dist(who, e) > 1.2 && !(killer && this.foley.blow && dist(killer, e) < 4.5) && mix.play('beast-crash', { at, rate })) break;
        this.foley.landed();
        // When he is the one who is hit, it was not his own weapon.
        if (killer && who !== killer && dist(killer, e) < 4.5 && this.foley.blow) {
          // His own boots make room for the blow.
          mix.hush(/^(boot-|shoe-|bone-)/, 0.4);
          // His own sounds are made as the match begins. Before that any blow is better than none.
          if (!mix.play(`hit-${world.killerLook}`, { ...spot, gain: killer === me || mine ? 0.8 : 1 })) mix.play('thwack', spot);
          // Who is bowled over by the one he hit was not hit by him.
          this.foley.spent();
        }
        else { mix.duck(0.5, 0.2); mix.play(world.items.some((i) => i.holder === -1 && dist(i, e) < 1.3) ? 'bonk' : 'thwack', spot); }
        break;
      case 'swing':
        if (who.role === 'killer' && who.windup > 0.35) break;
        // His arm goes back first. The air moves just before it arrives.
        if (who.role === 'killer') mix.play('swing', { ...spot, wait: 0.12 });
        else mix.play('swish', spot);
        break;
      // Its jaws are shut or opened by hand. Whoever steps into it is seen to be caught, and that is heard in foley.ts.
      case 'snap': mix.play('sprung', spot); break;
      case 'whip': mix.play('whip', { at }); break;
      // He settles among the leaves, or steps out of them. Nothing is searched and nothing torn.
      case 'rustle': mix.play('hide-bush', mine ? { ...spot, gain: 0.6 } : { at }); break;
      case 'thud': {
        const o = world.props.reduce((a, b) => (dist(b, e) < dist(a, e) ? b : a), world.props[0]);
        mix.play(o?.kind === 'powderkeg' ? 'keg' : o?.kind ?? 'crate', { at, rate });
        break;
      }
      case 'pickup': {
        const held = world.items[who.carry];
        mix.play('pickup', spot);
        // A bite to eat with your arms full is not a find.
        const since = this.carried[who.id];
        if (held && isPart(held) && (since?.what !== who.carry || mix.now - since.at < 0.4)) mix.play('found', mine ? { bus: 'music', gain: 0.8 } : { at });
        break;
      }
      case 'rattle': this.foley.rattle(who === me && dist(me, e) < 1.5 + lead && (me.role === 'killer' || (me.carry >= 0 && me.speed > 3)), at, me.role === 'killer', !world.players.some((p) => p.carry >= 0 && dist(p, e) < 2.5)); break;
      case 'hide':
        // The same word for looking into a hiding place and for laying a trap: that is him bending down.
        if (who.role === 'killer' && who.hiding < 0 && world.killerLook !== 'fisherman' && world.items.some((i) => i.holder === ON_GROUND && i.hot > 0 && (i.kind === 'snare' || world.killerLook === 'clown') && dist(i, e) < 2)) {
          mix.play('cloth', { ...spot, gain: 1.5 });
          mix.play('drop-earth', { ...spot, gain: 0.7, wait: 0.12 });
        } else this.foley.hide(e, who.role === 'killer');
        break;
      case 'engine':
        // It has just blown twice as the engine caught. After that every other call, further back.
        if (world.sailing > 0) { if ((this.lastHorn = !this.lastHorn)) mix.play('horn', { at: BOAT, gain: 0.45 }); break; }
        // A thief at the boat stops the engine. That is no turn of the crank.
        // A guest may see the part gone before he hears of it.
        if (mix.now - this.robbedAt < 0.5 || world.items.filter((i) => i.holder === IN_BOAT).length < this.aboard) break;
        // Word comes twice a second, for eighteen seconds and more. One pull a second is work, two are a hammer.
        if (mix.now - this.cranked < 0.8) break;
        this.pulls = mix.now - this.cranked < 3 ? this.pulls + 1 : 0;
        this.cranked = mix.now;
        // The gong of the moon and the band make room for the first.
        if (!this.pulls) { mix.hush(/^moon/, 0.6); mix.duck(0.6, 0.5); }
        // After a few you know. It stays under whoever speaks.
        mix.play('crank', { at: BOAT, take: Math.min(3, Math.floor(world.engine * 4)), gain: (this.pulls % 2 ? 0.6 : 0.85) * (1 - 0.35 * clamp((this.pulls - 3) / 4, 0, 1)) * (this.speech && !this.speech.over ? 0.6 : 1), rate: (0.85 + world.engine * 0.35) * (0.97 + Math.random() * 0.06) }); break;
      case 'bars': {
        const i = LOCKS.findIndex((l) => dist(l, e) < 9);
        const v = world.vaults?.[i];
        if (!v || !inVain(v) || dist(gateAt(LOCKS[i]), e) > 0.5) { mix.play('bars', { at }); break; }
        // It does not give at all: short and dull, and a moment later the drums rattle.
        mix.play('bars', { at, gain: 0.5, rate: 0.6 });
        mix.play('drum', { at: worksAt(LOCKS[i]), gain: 1.4, wait: 0.13 });
        break;
      }
      case 'chime': case 'bell': {
        // Each bell has its own note, the big one the lowest: the box and the bell agree.
        const l = LOCKS.find((o) => o.kind === 'bells' && dist(o, e) < 9);
        const far = l ? BELLS.map((_, k) => dist(bellAt(l, k), e)) : [0];
        mix.play(name, { at, rate: [1, 1.125, 1.335, 1.5][far.indexOf(Math.min(...far))] }); break;
      }
      case 'clang':
        // Blow after blow the lock gives a little: higher each time, every other one lighter, and the chain begins to move.
        this.blows = mix.now - this.clangAt < 1.2 ? this.blows + 1 : 0;
        this.clangAt = mix.now;
        mix.play('clang', { at, gain: this.blows % 2 ? 0.65 : 1, rate: 0.94 + 0.012 * Math.min(18, this.blows) });
        if (this.blows > 8 && this.blows % 3 === 0) mix.play('chain', { at, wait: 0.05 });
        break;
      // The fuse, the bang and the rod follow what is seen (audio/musket.ts).
      case 'fuse': case 'ram': case 'crackers': break;
      case 'cannon': this.kegs.bang(mix, me, { type: 'blast', x: e.x, y: landHeight(e.x, e.z) + 2, z: e.z }); break;
      case 'empty': case 'loaded': mix.play('musket-click', spot); break;
      case 'install': mix.play('install', { at: BOAT }); break;
      case 'down': mix.play('wail', { ...spot, rate: 0.9 + (who.look % 8) * 0.03 }); break;
      case 'yell':
        this.speech?.stop(0.05);
        mix.play('growl', { at, gain: 0.8, wait: 1.7 });
        // While it starves in your arms it goes on and on, a little less each time.
        mix.play('yell', { at, gain: mix.now - this.yelled < 20 ? 0.75 : 1 });
        this.yelled = mix.now;
        break;
      // Back from the dead has a sound of its own.
      case 'revive': if (who === me && (this.status === 'ghost' || mix.now - this.roseAt < 1)) break; dist(me, e) < 6 && me.role !== 'killer' ? this.score.band.sting('saved') : mix.play('revive', { at }); break;
      case 'eat':
        mix.play('eat', { at, rate });
        // Only when it was you, and nobody is after you.
        if (mine && this.score.danger < 0.4 && mix.now - this.fedAt > 25) { this.fedAt = mix.now; this.score.band.sting('fed'); }
        break;
      case 'moon': this.moonIn = 0.12; this.score.band.sting('moon', 2.3); break;
      // Whoever comes back from the dead has just been told to stand up as well.
      case 'rise': mix.hush(/^revive$/, 0); mix.play('rise', mine ? { bus: 'music' } : { at }); break;
      // One can still hope that nobody heard.
      case 'cough':
        // At the boat it is the motor that coughs: the totem has stopped it.
        if (dist(BOAT, e) < 0.5) { this.running?.fade(0.1, 0.1); mix.duck(0.3, 1.6); mix.play('stall', { at: BOAT }); break; }
        mix.play('cough', { ...spot, gain: 0.55 }); break;
      default: mix.play(name, ['punch', 'grab', 'throw', 'fit', 'boo'].includes(name) ? spot : { at });
    }
  }

  /** Once per picture, while playing. */
  tick(dt: number, world: World, index: number): void {
    const { mix } = this;
    if (!mix?.live) { this.stale = true; return; }
    const me = world.players[index];
    // A new match, whatever the last one left behind.
    const old = this.world;
    // The line was mended, or a friend runs the match now. It is still the same match.
    if (old && old !== world && Math.abs(world.time - old.time) >= 1.5 && old.map === world.map && old.phase !== 'over' && world.time > Math.max(20, old.time - 30)) { this.world = world; this.stale = true; }
    // While he wears a borrowed face every picture brings a copy of the world. The clock tells that it is still this match.
    const same = !!old && old.map === world.map && old.players.length === world.players.length && Math.abs(world.time - old.time) < 1.5 && (old.phase !== 'over' || world.phase === 'over');
    if (this.world !== world && !same) {
      if (this.world) { mix.clear(0.3); this.stopBoat(); }
      this.ambience.begin();
      this.foley.begin();
      this.score.begin();
      this.overAt = -1;
      // Heard for the first time when it is over: the last tune is still owed.
      if (world.phase !== 'over') this.late = undefined;
      this.carried = [];
      this.wasWaiting = world.phase === 'reveal' || world.killerWait > 0;
      this.status = me.status;
      this.hp = me.hp;
      this.aboard = this.moonIn = 0;
      this.caught = false;
      this.score.band.loud(1, 0.5);
      this.lastHorn = true;
      for (const v of this.stings.splice(0)) v.stop(0.4);
      this.mutterIn = 12;
      // Came late: parts are fitted, and the engine may be going.
      if (world.phase !== 'reveal') this.stale = true;
      if (world.phase === 'reveal') this.sting(me.role === 'killer' ? 'role-killer' : 'role-survivor', 0.4);
    }
    this.world = world;
    // A film of the match was on. Behind the results plays their own music, not whatever the film ended with.
    if (world.phase === 'over' && !world.lesson && this.overAt < 0) { this.score.stop(); this.overAt = mix.now - 2; }
    this.need(...wanted(world, me));
    if (world.out) this.need('balloon');
    if (this.stale) this.catchUp(world, me);
    this.me = index;
    this.missed = 0;
    Object.assign(mix.ear, { x: me.x, y: me.y + 1.3, z: me.z, yaw: me.aim });
    this.stood = world.phase === 'play' && world.time === this.stoodAt ? this.stood + dt : 0;
    this.stoodAt = world.time;
    // Then only the island goes on: nobody pants, hums or runs from anybody until it moves again.
    if (this.stood > 1) {
      this.score.rest();
      this.ambience.update(dt, { x: me.x, y: me.y, z: me.z, yaw: me.aim }, { danger: 0, blood: world.bloodMoon, gone: me.status === 'ghost', hushed: me.hiding >= 0 || me.status === 'down', busy: true });
      this.slow -= dt;
      if (this.slow <= 0) { this.slow = 0.05; mix.update(); }
      return;
    }
    // The night steps back while the killer listens, so that feet stand out.
    this.foley.listening = this.listening && me.role === 'killer';
    if (this.foley.listening && (this.hushIn -= dt) <= 0) { this.hushIn = 0.25; mix.duck(0.35, 0.45); }
    this.foley.hot = me.role === 'killer' ? 0 : this.score.hot;
    this.foley.update(dt, world, index);
    this.bored.update(mix, world.phase === 'play' ? world.players.find((p) => p.role === 'killer') : undefined, me.role === 'killer', dt);
    if (world.phase !== 'over') this.score.update(dt, world, me);
    else this.score.settle(dt);
    this.ambience.update(dt, { x: me.x, y: me.y, z: me.z, yaw: me.aim }, { danger: this.score.danger, omen: this.score.omen, hot: me.role === 'killer' ? 0 : this.score.hot, blood: world.bloodMoon && world.phase !== 'over', over: world.phase === 'over', gone: me.status === 'ghost', hushed: (me.hiding >= 0 && this.airy < 0.5) || me.status === 'down', busy: world.engine > 0 || this.stings.some((s) => !s.over) });
    this.moments(dt, world, me);
    world.players.forEach((p, i) => { if (this.carried[i]?.what !== p.carry) this.carried[i] = { what: p.carry, at: mix.now }; });
    this.slow -= dt;
    if (this.slow <= 0) { this.slow = 0.05; mix.update(); }
  }

  /** The animals in the scene and how the swimmers are drawn, once per picture. */
  wild(all: Creature[], arms?: readonly { cycle: number; steps: number }[]): void {
    this.foley && (this.foley.arms = arms);
    if (this.world && this.mix?.live) this.ambience.wild(all);
  }

  /** The totem turns in somebody's arms. Only whoever stands near hears it. */
  stone(at: { x: number; y: number; z: number }): void {
    this.mix?.play('drum', { at: { x: at.x, y: at.y + 0.5, z: at.z }, gain: 0.6, rate: 0.72 });
  }

  /** After a silence: note how things are now without playing how they got there. */
  private catchUp(world: World, me: Player): void {
    this.stale = false;
    this.left = world.sailing;
    this.foley.begin();
    this.wasWaiting &&= world.phase === 'reveal' || world.killerWait > 0;
    this.hp = me.hp;
    this.status = me.status;
    this.aboard = world.items.filter((i) => i.holder === IN_BOAT).length;
    this.caught = world.players.some((p) => p.caught);
    if (world.sailing > 0 && world.phase === 'play') this.running ??= this.mix!.play('running', { at: BOAT, fadeIn: 1 });
  }

  /** A short tune for something that just happened to you. */
  private sting(name: string, wait = 0, bus: 'music' | 'ui' = 'music'): void {
    // Fifteen decibels over the night made people reach for the volume.
    const v = this.mix!.play(name, { bus, wait, gain: bus === 'music' ? 0.7 : 1 });
    this.stings = this.stings.filter((s) => !s.over);
    if (v) this.stings.push(v);
  }

  /** Whether the killer stands and listens, and what he hears then (render/hunter.ts). */
  listening = false;
  private hushIn = 0;
  ears(trod: (i: number, run: number) => void): void {
    this.heard = { trod };
    if (this.foley) Object.assign(this.foley, this.heard);
  }
  private heard?: { trod: (i: number, run: number) => void };
  /** Whether anything can be heard at all. */
  get live(): boolean {
    return !!this.mix?.live;
  }

  private gun = new GunSound();
  private hives = new HiveSound();
  private crackers = new CrackerSound();
  private kegs = new KegSound();
  private spring = new SpringSound();

  /** Things that happen once. */
  private moments(dt: number, world: World, me: Player): void {
    const mix = this.mix!;
    this.gun.update(mix, world, me);
    this.hives.update(mix, world, me, dt);
    this.crackers.update(mix, world, me, dt);
    if (world.kegs) this.kegs.update(mix, world, dt);
    this.kegs.cannon(mix, world, dt);
    if (world.vaults && world.phase === 'play') this.spring.update(mix, world, me);
    if (this.wasWaiting && world.phase === 'play' && world.killerWait <= 0) { this.wasWaiting = false; this.sting('loosed'); }
    if (me.hp < this.hp && me.status === 'up' && this.status === 'up') this.sting('hurt', 0.6); // After the hole that the blow cuts, or nobody hears it.
    this.hp = me.hp;
    if (me.status !== this.status) {
      if (this.status === 'ghost') this.roseAt = mix.now;
      // When that ended the match, the last tune says it all.
      if (world.phase !== 'over' && me.status === 'down') this.score.band.sting('caught', 0.75);
      if (world.phase !== 'over' && me.status === 'ghost') this.sting('ghost');
      this.status = me.status;
    }
    if (me.hiding !== this.hidden) { this.hidden = me.hiding; this.inside = INSIDE[hideKind(me)]; }
    // Leaves, cloth, tin or wood give way, once, in your ears only.
    if (this.airy > 0 && !this.opened) mix.play(`stir-${hideKind(me)}`, { gain: 2.2 });
    this.opened = this.airy > 0;
    const apart = Math.round(this.airy * 8) / 8;
    const within = this.inside.map((v, i) => v * ([OPEN[0] / this.inside[0], OPEN[1] / this.inside[1], OPEN[2] / this.inside[2]][i]) ** apart);
    const [low, high, ring = 0.5] = this.foley.under ? [420, 20, 1.4] : world.phase === 'over' ? [15000, 20] : me.status === 'down' ? [1400, 20] : me.status === 'ghost' ? [3200, 280] : me.hiding >= 0 ? within : [15000, 20];
    mix.colour(low, high, this.foley.under ? 0.05 : 0.35, ring);

    const aboard = world.items.filter((i) => i.holder === IN_BOAT).length;
    // Everyone learns at once that one of them is not a friend: a part is gone from the boat, or a thief was caught.
    const caught = world.players.some((p) => p.caught);
    const parts = world.items.filter(isPart).length;
    this.score.fitted = aboard / Math.max(1, parts);
    // First the clunk, then one piece more of the tune, for everybody wherever they are.
    if (aboard > this.aboard && world.phase === 'play') this.score.band.sting('fitted', 1.1, this.score.fitted);
    // The last part wakes the moon in the same breath: let it ring first.
    if (aboard > this.aboard && this.moonIn > 0) this.moonIn = 1.7;
    if (this.moonIn > 0 && (this.moonIn -= dt) <= 0 && world.phase === 'play') this.sting('moon');
    if (aboard < this.aboard) { this.robbedAt = mix.now; mix.play('ripped', { at: BOAT }); }
    if ((aboard < this.aboard || (caught && !this.caught)) && world.phase === 'play') this.score.band.sting('betrayed');
    this.aboard = aboard;
    this.caught = caught;

    const leaving = world.sailing > 0 && world.phase === 'play';
    if (leaving && !this.running) {
      // A quarter of a second of nothing, and then it goes.
      mix.duck(0.12, 0.3);
      mix.hush(/^crank/, 0.3);
      mix.play('catch', { at: BOAT, wait: 0.22 });
      // It barks and blows its horn for two seconds. Nobody can say anything into that.
      this.roars = dist(BOAT, me) < 60 ? mix.now + 2.2 : 0;
      this.running = mix.play('running', { at: BOAT, fadeIn: 2.5, wait: 0.22 });
    }
    // Everyone is aboard: one long call, and away.
    if (leaving && this.left - world.sailing > 1 && world.sailing > 0.3 && world.sailing < 3.5) mix.play('horn', { at: BOAT, rate: 0.9 });
    this.left = world.sailing;
    if (this.bowed && mix.now > this.bowed) { this.bowed = 0; this.running?.fade(1, 0.4); }
    if (!leaving && this.running && !this.sails) {
      this.stopBoat();
      // It was to leave, and one of them did not want it to. First the motor dies; a part taken out has had its tune already.
      if (world.phase === 'play' && !world.lesson && world.items.every((i) => !isPart(i) || i.holder === IN_BOAT)) this.score.band.sting('betrayed', 1.2);
    }

    // Left alone, the totem talks to itself, which is also how you find it.
    this.mutterIn -= dt;
    if (this.mutterIn <= 0) {
      this.mutterIn = 11 + Math.random() * 14;
      const totem = world.items.find((i) => i.kind === 'totem');
      if (world.phase === 'play' && totem?.holder === -1 && totem.lost <= 0 && dist(totem, me) < 38) {
        if (world.bloodMoon || Math.random() < 0.2) mix.play('growl', { at: totem });
        else if (Math.random() < 0.3) mix.play('snore', { at: totem });
        else if (!this.speech || this.speech.over) this.saying = this.speak(MUTTER[Math.floor(Math.random() * MUTTER.length)], 1, 0.8);
      }
    }
  }
}
