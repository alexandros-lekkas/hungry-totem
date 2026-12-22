/** All sound is made in code, so there are no files to load. This is the way in: the rest is in src/audio/. */
import { Ambience, type Creature } from './audio/ambience';
import { RATE } from './audio/dsp';
import { HOLD_OUT } from './audio/bank';
import { Foley } from './audio/foley';
import { Mixer, type Playing } from './audio/mixer';
import { Score } from './audio/score';
import type { Made } from './audio/worker';
import { IN_BOAT, isPart, type GameEvent, type Player, type SoundName, type World } from './sim/game';
import { BOAT, dist, type Vec2 } from './sim/island';

/** What the totem mutters when nobody is holding it. Only heard, never shown. */
const MUTTER = ['Hm hm hmm. Hmm hm.', 'Is it lunch?', 'One foot. Two foot. No. No feet.', 'Somebody? Anybody? Meat?', 'Left a bit. No. Forget it.', 'La la la. Bones.', 'My nose itches. I have no hands.', 'Nobody ever visits...', 'Seven. Eight. Lost count.', 'What a lovely night to be a rock.', 'Mmm. Hungry.', 'Hello?', 'So hungry...', 'Coconut. Coconut. Fish.', 'Who is there?', 'Bored. Bored. Bored.', 'I smell you...'];

/** Good news rises, bad news sinks, and the rest is one low bell. */
export const tidings = (said: string, names: string[] = []) => {
  const text = names.reduce((t, n) => t.replaceAll(n, ''), said);
  if (/dead are back/i.test(text)) return 'news';
  return /fitted|ready|back/i.test(text) ? 'news-good' : /is down|ghost|took|went home|caught/i.test(text) ? 'news-bad' : 'news';
};

const offlineClock = (ctx?: BaseAudioContext) => ctx instanceof OfflineAudioContext;

export class Sound {
  private ctx?: BaseAudioContext;
  private mix?: Mixer;
  private ambience!: Ambience;
  private foley!: Foley;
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
  private stings: Playing[] = [];
  private escapeAt = 0;
  private lastHorn = false;
  private crank = false;
  private blows = 0;
  private clangAt = -99;
  private left = 0;
  private watch = 0;
  private farewell = false;
  private round = false;
  private yelled = -99;
  private slow = 0;
  private menu?: Playing;
  private running?: Playing;
  private escape?: Playing;
  private speech?: Playing;
  private overAt = -1;
  private wasWaiting = true;
  private status: Player['status'] = 'up';
  private hp = 3;
  private aboard = 0;
  private mutterIn = 12;
  muted = false;
  /** A phone, or an old laptop: fewer voices, shorter echo, fewer takes of each sound. */
  private small: boolean;
  /** Every sound has been made. */
  readonly made: Promise<void>;

  /** A test may bring its own clock and speakers. */
  constructor(offline?: OfflineAudioContext) {
    let done!: () => void;
    this.made = new Promise((r) => (done = r));
    this.small = !offline && (matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4);
    try {
      this.worker = new Worker(new URL('./audio/worker.ts', import.meta.url), { type: 'module', name: this.small ? 'small' : 'all' });
      this.worker.onerror = () => done();
      this.mouth = new Worker(new URL('./audio/worker.ts', import.meta.url), { type: 'module', name: 'mouth' });
      this.mouth.onmessage = ({ data }: MessageEvent<Made>) => { if (data.t === 'said') { this.asked.get(data.id)?.(data); this.asked.delete(data.id); } };
      // Nobody may wait for a line that never comes.
      this.mouth.onerror = () => { this.mouth = undefined; for (const answer of this.asked.values()) answer(); this.asked.clear(); };
      this.worker.onmessage = ({ data }: MessageEvent<Made>) => {
        if (data.t === 'done') { done(); this.worker?.terminate(); }
        else if (data.t === 'said') return;
        else if (this.mix) this.mix.add(data.name, data.take, data.wave, data.rate);
        else this.waiting.push(data);
      };
    } catch { /* No workers here: the game is silent but still runs. */ }
    if (offline) {
      this.open(offline, false);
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

  wake(): void {
    if (!this.ctx) {
      try { this.open(new AudioContext({ latencyHint: 'interactive' }), this.small); } catch { return; }
    }
    if (this.muted) return this.rest();
    // Without this an iPhone with its ringer off plays nothing. Voice chat asks for more, so leave that alone.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    try { if (session?.type === 'auto') session.type = 'playback'; } catch { /* Older Safari. */ }
    const ctx = this.ctx as AudioContext;
    if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined);
    this.mix!.loud(1, 0.3);
  }

  /** Voice chat: steps back a little while a friend speaks. 1 is normal. */
  dip(to: number): void {
    this.low = to;
    this.mix?.lean(to);
  }
  private low = 1;

  private open(ctx: BaseAudioContext, light: boolean): void {
    this.ctx = ctx;
    this.mix = new Mixer(ctx, light);
    this.ambience = new Ambience(this.mix);
    this.foley = new Foley(this.mix);
    this.score = new Score(this.mix);
    for (const w of this.waiting.splice(0)) this.mix.add(w.name, w.take, w.wave, w.rate);
    this.mix.lean(this.low);
    this.mix.loud(this.muted ? 0 : 1, 0.3);
    // A phone call or another app may stop the clock without telling anyone else.
    ctx.onstatechange = () => { if (ctx.state === 'suspended' && !this.muted && !offlineClock(ctx) && !document.hidden) void (ctx as AudioContext).resume().catch(() => undefined); };
  }

  /** Fades out and stops the clock, so a silent game costs nothing. */
  private rest(): void {
    this.mix?.loud(0, 0.1);
    setTimeout(() => { if (this.ctx && (document.hidden || this.muted)) void (this.ctx as AudioContext).suspend(); }, 250);
  }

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
    const playing = this.missed < 9;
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
    const over = this.overAt >= 0 && mix.now - this.overAt > 8;
    if (!playing || over) {
      if (!this.menu) this.menu = mix.play('menu', { bus: 'music', fadeIn: 2, gain: 1 });
      this.menu?.fade(over && playing ? 0.5 : 1, 2);
    } else if (this.menu) { this.menu.stop(1.6); this.menu = undefined; }
    if (!playing) mix.update();
  }

  private stopBoat(): void {
    this.running?.stop(0.8);
    this.escape?.stop(0.3);
    this.running = this.escape = undefined;
  }

  /** Call for every event of the match. */
  hear(e: GameEvent): void {
    if (e.type === 'sound') this.play(e.name, e);
    else if (e.type === 'tip') e.by ? this.mix?.play('note') : void this.speak(e.text, e.mood);
    else if (e.type === 'news') {
      const me = this.world?.players[this.me];
      // What happened to you has its own tune, and so has a part that goes in beside you.
      if (me && (e.text.startsWith(`${me.name} `) || (/fitted/.test(e.text) && dist(me, BOAT) < 40))) return;
      this.mix?.play(tidings(e.text, this.world?.players.map((p) => p.name)), { bus: 'ui', gain: 0.6, wait: /ready/.test(e.text) ? 1.2 : 0 });
    }
    else if (e.type === 'ping' && e.why === 'reveal') this.mix?.play('whisper', { at: { x: e.x, z: e.z } });
  }

  /** The totem reads its line out loud, more or less. */
  async speak(text: string, mood = 1, gain = 1): Promise<void> {
    if (!this.mouth || !this.mix?.live || this.overAt >= 0 || (text === text.toUpperCase() && /FEED/.test(text))) return;
    const id = ++this.asks;
    const asked = performance.now();
    const said = await new Promise<Extract<Made, { t: 'said' }> | undefined>((done) => { this.asked.set(id, done); this.mouth!.postMessage({ id, text, mood }); });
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
    // First the tune about what happened to you, then the comment.
    const wait = this.stings.some((s) => !s.over) ? 0.8 : 0;
    this.speech = mix.start('speech', buffer, -22, mine || away > 40 ? { bus: 'body', gain, wait } : { at: totem, near: 5, far: 40, gain, wait });
    if (this.speech && (away < 12 || away > 40)) mix.duck(world.sailing > 0 ? 0.4 : 0.6, wait + buffer.duration);
  }

  /** For the tests: everything asked for has arrived. */
  get settled(): boolean {
    return this.asked.size === 0;
  }

  get stats(): { voices: number; most: number; stolen: number; played: number; danger: number; around: string } | undefined {
    return this.mix && { voices: this.mix.count, ...this.mix.tally, danger: this.score.danger, around: this.ambience.now };
  }

  /** The two answers to a press: done, or not now. The same everywhere. */
  sign(what: 'yes' | 'no'): void {
    this.mix?.play(what === 'yes' ? 'heal' : 'knock', { bus: 'ui', gain: 0.5 });
  }

  play(name: SoundName | 'win' | 'lose', e?: Vec2): void {
    const { mix, world } = this;
    if (!mix?.live) return;
    if (name === 'win' || name === 'lose') {
      this.overAt = mix.now;
      this.score.stop();
      this.stopBoat();
      this.speech?.stop(0.2);
      for (const v of this.stings.splice(0)) v.stop(0.15);
      this.sting(name);
      return;
    }
    if (!e || !world) return;
    const me = world.players[this.me];
    const who = world.players.reduce((a, b) => (dist(b, e) < dist(a, e) ? b : a));
    const mine = who === me && dist(me, e) < 1.2;
    const killer = world.players.find((p) => p.role === 'killer');
    const at = { x: e.x, z: e.z, y: dist(who, e) < 1.5 ? who.y + 1 : undefined };
    const spot = mine ? { bus: 'body' as const } : { at };
    // Big moments get a hole cut for them.
    const big = { hit: 0.35, bite: 0.6, yell: 0.9, honk: 0.35, snap: 0.3, down: 0.6 }[name as string];
    if (big && dist(me, e) < 22) mix.duck(mine ? 0.2 : 0.35, mine && name === 'hit' ? 0.6 : big);
    if (name === 'hit' && dist(me, e) < 8 && this.foley.blow) mix.duck(0.2, 0.6);
    switch (name) {
      case 'hit':
        if (killer && dist(killer, e) < 4.5 && this.foley.blow) {
          // His own boots make room for the blow.
          mix.hush(/^(boot-|shoe-|bone-)/, 0.4);
          mix.play(`hit-${world.killerLook}`, spot);
        }
        else { mix.duck(0.5, 0.2); mix.play(world.items.some((i) => i.holder === -1 && dist(i, e) < 1.3) ? 'bonk' : 'thwack', spot); }
        break;
      case 'swing':
        if (who.role === 'killer' && who.windup > 0.35) break;
        if (who.role === 'killer') mix.play('swing', { ...spot, wait: 0.1 });
        else mix.play('swish', spot);
        break;
      case 'thud': {
        const o = world.props.reduce((a, b) => (dist(b, e) < dist(a, e) ? b : a), world.props[0]);
        mix.play(o?.kind ?? 'crate', { at });
        break;
      }
      case 'pickup': {
        const held = world.items[who.carry];
        mix.play('pickup', spot);
        if (held && isPart(held)) mix.play('found', mine ? { bus: 'music', gain: 0.8 } : { at });
        break;
      }
      case 'rattle': this.foley.rattle(who === me && dist(me, e) < 1.5, at); break;
      case 'hide': this.foley.hide(e, who.role === 'killer'); break;
      case 'engine':
        // It has just blown twice as the engine caught. After that every other call, further back.
        if (world.sailing > 0) { if ((this.lastHorn = !this.lastHorn)) mix.play('horn', { at: BOAT, gain: 0.45 }); break; }
        mix.play('crank', { at: BOAT, take: Math.min(3, Math.floor(world.engine * 4)), gain: (this.crank = !this.crank) ? 1 : 0.6, rate: (0.85 + world.engine * 0.35) * (0.97 + Math.random() * 0.06) }); break;
      case 'clang':
        // Blow after blow the lock gives a little: higher each time, every other one lighter, and the chain begins to move.
        this.blows = mix.now - this.clangAt < 1.2 ? this.blows + 1 : 0;
        this.clangAt = mix.now;
        mix.play('clang', { at, gain: this.blows % 2 ? 0.65 : 1, rate: 0.94 + 0.012 * Math.min(18, this.blows) });
        if (this.blows > 8 && this.blows % 3 === 0) mix.play('chain', { at, wait: 0.05 });
        break;
      case 'install': mix.play('install', { at: BOAT }); break;
      case 'down': mix.play('wail', { ...spot, rate: 0.9 + who.look * 0.03 }); break;
      case 'yell':
        this.speech?.stop(0.05);
        mix.play('growl', { at, gain: 0.8, wait: 1.7 });
        // While it starves in your arms it goes on and on, a little less each time.
        mix.play('yell', { at, gain: mix.now - this.yelled < 20 ? 0.75 : 1 });
        this.yelled = mix.now;
        break;
      case 'moon': this.sting('moon'); break;
      case 'rise': mix.play('rise', mine ? { bus: 'music' } : { at }); break;
      default: mix.play(name, ['punch', 'grab', 'throw', 'cough', 'boo'].includes(name) ? spot : { at });
    }
  }

  /** The tune ends when the boat goes, even when that suddenly gets nearer, or it has to wait for someone. */
  private hurry(left: number, dt: number): void {
    const mix = this.mix!;
    if (left > HOLD_OUT) return;
    if (this.escape) {
      if ((this.watch += dt) < 0.25) return;
      // Somebody at the helm makes the time run. The tune waits until that is over, then jumps once.
      const rush = (this.left - left) / this.watch > 2;
      this.left = left;
      this.watch = 0;
      if (rush) return;
    } else this.left = left;
    // Nobody aboard yet: a stretch without the last bars, round and round, so it never pretends to end.
    const late = left < 0.3;
    const due = late ? HOLD_OUT - 16 : HOLD_OUT - left;
    const at = mix.now - this.escapeAt;
    if (this.escape && !this.escape.over && (late ? at < HOLD_OUT - (this.round ? 4 : 1.2) : Math.abs(at - due) <= 1)) return;
    this.round = late;
    // Everyone is aboard: one long call, and away.
    if (this.escape && !late && left < 3.5 && !this.farewell) { this.farewell = true; mix.play('horn', { at: BOAT, rate: 0.9 }); }
    this.escape?.stop(0.25);
    this.escape = mix.play('escape', { bus: 'music', from: due, fadeIn: 0.12 });
    this.escapeAt = mix.now - due;
  }

  /** Once per picture, while playing. */
  tick(dt: number, world: World, index: number): void {
    const { mix } = this;
    if (!mix?.live) { this.stale = true; return; }
    const me = world.players[index];
    // A new match, whatever the last one left behind.
    const old = this.world;
    // The line was mended, or a friend runs the match now. It is still the same match.
    if (old && old !== world && old.map === world.map && old.phase !== 'over' && world.time > Math.max(20, old.time - 30)) { this.world = world; this.stale = true; }
    if (this.world !== world) {
      if (this.world) { mix.clear(0.3); this.stopBoat(); }
      this.ambience.begin();
      this.foley.begin();
      this.score.begin();
      this.overAt = -1;
      this.wasWaiting = world.phase === 'reveal' || world.killerWait > 0;
      this.status = me.status;
      this.hp = me.hp;
      this.aboard = 0;
      this.lastHorn = true;
      for (const v of this.stings.splice(0)) v.stop(0.4);
      this.mutterIn = 12;
      // Came late, and the engine is already going.
      if (world.sailing > 0) this.stale = true;
      if (world.phase === 'reveal') this.sting(me.role === 'killer' ? 'role-killer' : 'role-survivor', 0.4);
    }
    this.world = world;
    if (this.stale) this.catchUp(world, me);
    this.me = index;
    this.missed = 0;
    Object.assign(mix.ear, { x: me.x, y: me.y + 1.3, z: me.z, yaw: me.aim });
    this.foley.hot = me.role === 'killer' ? 0 : this.score.hot;
    this.foley.update(dt, world, index);
    if (world.phase !== 'over') this.score.update(dt, world, me);
    else this.score.settle(dt);
    this.ambience.update(dt, { x: me.x, y: me.y, z: me.z, yaw: me.aim }, { danger: this.score.danger, blood: world.bloodMoon, hushed: me.hiding >= 0 || me.status === 'down' });
    this.moments(dt, world, me);
    this.slow -= dt;
    if (this.slow <= 0) { this.slow = 0.05; mix.update(); }
  }

  /** The animals in the scene, once per picture. */
  wild(all: Creature[]): void {
    if (this.world && this.mix?.live) this.ambience.wild(all);
  }

  /** After a silence: note how things are now without playing how they got there. */
  private catchUp(world: World, me: Player): void {
    this.stale = false;
    this.foley.begin();
    this.wasWaiting &&= world.phase === 'reveal' || world.killerWait > 0;
    this.hp = me.hp;
    this.status = me.status;
    this.aboard = world.items.filter((i) => i.holder === IN_BOAT).length;
    if (world.sailing > 0 && world.phase === 'play') this.running ??= this.mix!.play('running', { at: BOAT, fadeIn: 1 });
  }

  /** A short tune for something that just happened to you. */
  private sting(name: string, wait = 0): void {
    const v = this.mix!.play(name, { bus: 'music', wait });
    this.stings = this.stings.filter((s) => !s.over);
    if (v) this.stings.push(v);
  }

  /** Things that happen once. */
  private moments(dt: number, world: World, me: Player): void {
    const mix = this.mix!;
    if (this.wasWaiting && world.phase === 'play' && world.killerWait <= 0) { this.wasWaiting = false; this.sting('loosed'); }
    if (me.hp < this.hp && me.status === 'up' && this.status === 'up') this.sting('hurt', 0.6); // After the hole that the blow cuts, or nobody hears it.
    this.hp = me.hp;
    if (me.status !== this.status) {
      // When that ended the match, the last tune says it all.
      if (world.phase !== 'over' && me.status === 'down') this.sting('down', 0.75);
      if (world.phase !== 'over' && me.status === 'ghost') this.sting('ghost');
      this.status = me.status;
    }
    const [low, high] = world.phase === 'over' ? [15000, 20] : me.status === 'down' ? [1400, 20] : me.status === 'ghost' ? [3200, 280] : me.hiding >= 0 ? [1100, 20] : [15000, 20];
    mix.colour(low, high);

    const aboard = world.items.filter((i) => i.holder === IN_BOAT).length;
    if (aboard < this.aboard) mix.play('ripped', { at: BOAT });
    this.aboard = aboard;

    const leaving = world.sailing > 0 && world.phase === 'play';
    if (leaving && !this.running) {
      mix.play('catch', { at: BOAT });
      this.farewell = this.round = false;
      this.running = mix.play('running', { at: BOAT, fadeIn: 2.5 });
    }
    if (leaving) this.hurry(world.sailing, dt);
    if (!leaving && this.running) this.stopBoat();

    // Left alone, the totem talks to itself, which is also how you find it.
    this.mutterIn -= dt;
    if (this.mutterIn <= 0) {
      this.mutterIn = 11 + Math.random() * 14;
      const totem = world.items.find((i) => i.kind === 'totem');
      if (world.phase === 'play' && totem?.holder === -1 && totem.lost <= 0 && dist(totem, me) < 38) {
        if (world.bloodMoon || Math.random() < 0.2) mix.play('growl', { at: totem });
        else if (Math.random() < 0.3) mix.play('snore', { at: totem });
        else if (!this.speech || this.speech.over) void this.speak(MUTTER[Math.floor(Math.random() * MUTTER.length)], 1, 0.8);
      }
    }
  }
}
