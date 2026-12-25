/**
 * The end of a match as a short show: who sold whom, then a few awards. One or two people stand in the firelight close to
 * the camera, and behind them their moment plays again. Which awards, and when each begins, comes from the host (`world.show`).
 */
import * as THREE from 'three';
import type { Sound } from '../audio';
import { HostSession, type Session } from '../net/session';
import type { Door } from '../reel/door';
import type { Piece } from '../reel/cut';
import { Track, calmly, type Moment } from '../reel/moments';
import type { Reel } from '../reel/reel';
import { failed, spared } from '../reel/spared';
import { didWin, type Player } from '../sim/game';
import { deedsOf, type Deed } from '../deeds';
import { deedsFor, thingOf, wardrobe, type Thing } from '../wardrobe';
import { HIMSELF } from '../sim/gimmick';
import { Pose } from '../sim/move';
import { OUTCOME, beatAt, beats, shortened, skip, type Beat, type Show } from '../sim/show';
import { fetchSheet, putSheet, sheetOf } from '../sheets';
import { EMOTE_TIME, Emote } from '../sim/emotes';
import { inFront } from '../render/firstperson';
import type { FeelingName } from '../render/faces';
import { Motion, lensFor, type Mood } from '../render/motion';
import type { Jolt, Stance } from '../render/startle';
import { Person, lookKey, makeBody } from '../render/person';
import type { View } from '../render/view';
import { breathe } from '../render/warm';
import { crownedLast, garland } from '../garland';
import { icon } from '../ui';
import { remember, type Night } from './awards';
import { drawNumbers, hangNumbers, type Body } from './numbers';
import { plan } from './plan';
import { TITLES, factOf } from './titles';
import './show.css';

const { max, min, sin, tan, exp } = Math;
/** On the card that hands the garland over, in seconds: they come closer, the flowers fall, and lie on their head. */
const [CLOSER, FALL, LANDS] = [1.7, 2.3, 2.85];
/** When somebody was sold: they wave, he comes, the finger on the lips, and they see him. */
const [WAVES, COMES, HUSH, TURNS] = [0.55, 1.1, 1.7, 2.9];
const FIRE = new THREE.Color('#ff9f52');
const FINE = 0.026;
const DRY = 2;
/** After this long without a word from the host there is no show. */
const PATIENCE = 14;
/** Nobody is held longer than this, whatever the host says: twice what the longest takes. */
const ENOUGH = 60;
/** With fewer pictures a second than this a film would only stutter: one picture of it then. */
const SLOW = 110;

/** What is said once, when the thing comes down on your head. */
const SAID: Partial<Record<Deed, string>> = { home: 'Got away', alone: 'The only one', floored: 'Floored the killer', hooked: 'Off the hook', bush: 'Never saw you' };
/** In seconds: the thing falls, and the card ends. */
const [GIVEN, WORN] = [0.9, 3.6];

/** What the body and the face say under a title: an emote, one of the big starts (startle.ts), joy or gloom. Without a line here they cheer. */
interface Part { does?: number; jolt?: Jolt | Stance; face?: FeelingName; act?: 'win' | 'lose'; stun?: boolean; /** And afterwards. */ then?: Stance }
const PLAYS: Record<string, Part> = {
  // Work
  porter: { act: 'win', face: 'proud' }, engineer: { does: Emote.thumb, face: 'proud', then: 'dust' }, butter: { jolt: 'no', face: 'shock' }, picnic: { does: Emote.sit, face: 'cosy' }, tourist: { does: Emote.wave, face: 'joy' },
  // Friends
  medic: { does: Emote.thumb, face: 'smile' }, judge: { jolt: 'no', face: 'shock' }, taxi: { does: Emote.thumb, face: 'smile' }, luggage: { jolt: 'hang', face: 'stern' }, shadow: { jolt: 'who', face: 'doubt' }, alone: { does: Emote.sit, face: 'sad' }, friendly: { jolt: 'sorry', face: 'caught' },
  // Him
  whisker: { does: Emote.shiver, face: 'afraid' }, slippery: { does: Emote.dance, face: 'proud' }, neighbour: { jolt: 'stiff', face: 'caught' }, boxer: { act: 'win', face: 'proud' }, lives: { jolt: 'cheer', face: 'relief' }, scratch: { does: Emote.thumb, face: 'proud' }, limping: { does: Emote.thumb, face: 'pain' },
  // The body
  cardio: { jolt: 'no', face: 'tired' }, bush: { does: Emote.hush, face: 'shh' }, swim: { does: Emote.shiver, face: 'cold' }, gravity: { jolt: 'no', face: 'dazed' }, gnome: { does: Emote.sit }, dancer: { does: Emote.dance }, snare: { jolt: 'no', face: 'pain' }, boar: { jolt: 'rub', face: 'dazed' }, hooked: { jolt: 'who', face: 'stern' }, plunge: { jolt: 'no', face: 'dazed' },
  courier: { does: Emote.thumb, face: 'proud' }, above: { does: Emote.hush, face: 'shh' }, haunt: { does: Emote.wave, face: 'proud' },
  // The end
  back: { jolt: 'cheer', face: 'joy' }, late: { does: Emote.come, face: 'tired' }, packed: { does: Emote.sit, face: 'cosy' }, close: { does: Emote.come, face: 'sad' }, solo: { jolt: 'who', face: 'smile' }, ghost: { does: Emote.wave, face: 'sad' },
  // The traitor
  thief: { does: Emote.hush, face: 'proud' }, redhand: { jolt: 'up', face: 'caught' },
  // The killer
  fullhouse: { act: 'win' }, busy: { does: Emote.own }, oneofus: { does: Emote.own }, angler: { does: Emote.own }, waved: { does: Emote.wave }, trainer: { does: Emote.come }, airy: { act: 'lose' }, dizzy: { stun: true }, hike: { does: Emote.sit },
};
/** The traitor alone, by what they did. */
const ALONE: Record<string, Part> = { stole: { does: Emote.hush, face: 'proud' }, stopped: { jolt: 'who', face: 'caught' }, taken: { jolt: 'no', face: 'shock' }, signed: { jolt: 'who', face: 'caught' } };
/** Gone without them. */
const LEFT: [Part, Part] = [{ does: Emote.wave, face: 'proud' }, { does: Emote.come, face: 'sad' }];
/** The arm that speaks goes out to the side, and would leave the picture. */
const WIDE: ReadonlySet<number | undefined> = new Set([Emote.wave, Emote.thumb]);

/** Where somebody stands on the screen: middle from left to right and the feet, both from -1 to 1, and how much of the height they take. */
interface Place { x: number; feet: number; tall: number; turn: number }
interface Star { p: Player; person: Person; group: THREE.Group; place: Place; mood: Mood; big: boolean; until: number; /** What they do once they stand there. */ part: Part; does: number; /** How many pieces they were made of a moment ago. */ parts: number; /** How far their ground is moved, in metres. */ down: number }

const AWARDED: Record<'tall' | 'wide', Place> = { tall: { x: -0.5, feet: -0.42, tall: 0.44, turn: 0.35 }, wide: { x: -0.56, feet: -0.94, tall: 0.86, turn: 0.32 } };

/** What this browser remembers of the evening, in case it runs the next match. */
export const night: Night = (() => {
  try { return { titles: [], people: [], ...JSON.parse(sessionStorage.getItem('shown') ?? '{}') }; } catch { return { titles: [], people: [] }; }
})();

export class ShowTime {
  private box = Object.assign(document.createElement('div'), { id: 'show', hidden: true });
  private words = Object.assign(document.createElement('div'), { className: 'words' });
  private next = Object.assign(document.createElement('button'), { className: 'btn round next', innerHTML: icon('right') });
  /** How much there is, and how much of it is left. */
  private pips = Object.assign(document.createElement('span'), { className: 'pips' });
  private reel?: Reel;
  private life = 0;
  private bodies = new Map<number, Person>();
  private stars: Star[] = [];
  private films = new Map<number, Piece>();
  private on = false;
  private waited = 0;
  private clock = 0;
  private last = 0;
  private at = -2;
  private playing?: Piece;
  private want = false;
  private pace = 16;
  private preparing = false;
  /** For tools. */
  readonly seen: { beat: string; pictures: number; film: boolean; late: number }[] = [];

  constructor(private view: View, private sound: Sound, private door: Door, private session: Session) {
    this.next.setAttribute('aria-label', 'Next');
    this.next.onclick = () => {
      // Or the space bar would belong to the button from now on.
      this.next.blur();
      this.enough();
    };
    this.box.append(this.words, this.pips, this.next);
    document.body.append(this.box);
    addEventListener('keydown', this.key);
    this.on = true;
    this.box.hidden = false;
    this.words.hidden = true;
    this.box.classList.add('live');
    view.finale.held = true;
    const life = ++this.life;
    this.begin(life).catch((e) => { failed('the show', e); if (life === this.life) this.finish(); });
  }

  private key = (e: KeyboardEvent): void => {
    if (e.repeat || !['Space', 'Enter', 'KeyE'].includes(e.code) || (e.target as HTMLElement).closest?.('button, input')) return;
    e.preventDefault();
    this.enough();
  };
  private enough(): void {
    this.want = true;
    this.next.setAttribute('aria-pressed', 'true');
  }
  /** Asked with every tick: whether this player wants to go on. */
  takeWant(): boolean {
    if (!this.want || !this.session.world.show || this.alone || this.giving >= 0) return false;
    this.want = false;
    return true;
  }
  get active(): boolean { return this.on && this.at >= 0; }

  /** The line was mended, or somebody else runs the match now: the clock goes on there. */
  follow(session: Session): void { this.session = session; }

  /** For how long the clock of the match has stood still, in seconds, and what it said. */
  private still = 0;
  private told = -1;
  /** Whoever ran the match is gone. The show goes on by itself, and each may go through it as they like. */
  private get alone(): boolean { return this.still > 1.5; }
  private mine?: Show;

  private async begin(life: number): Promise<void> {
    const alive = () => life === this.life;
    this.reel = await this.door.projector();
    if (!alive()) return;
    if (!this.reel) return this.finish();
    const { session } = this;
    // Whoever runs the match writes the show. The last frames have to be on the tape first.
    if (session instanceof HostSession && !session.game.world.show) {
      await new Promise((done) => setTimeout(done, 250));
      if (!alive()) return;
      let from = performance.now();
      const made = await plan(this.door.tape, session.game.weight.acts, session.game.world, night, async () => {
        if (performance.now() - from < 10) return;
        await breathe();
        from = performance.now();
      }).catch((e) => void failed('the plan of the show', e));
      if (!alive()) return;
      if (!made) return this.finish();
      spared('deeds', () => this.earned(made.track, made.all));
      const { world } = session.game;
      // Never in the middle of the picture before it.
      const { awards } = crownedLast(made.show, world.players);
      world.show = shortened({ ...made.show, awards, start: max(made.show.start + this.view.finale.longer, world.time + 1.2) }, made.show.start - OUTCOME + this.view.finale.longer);
    } else {
      // The last frames have to be on the tape.
      await new Promise((done) => setTimeout(done, 1200));
      if (!alive()) return;
      const track = this.door.tape.laid() ?? await Track.from(this.door.tape, breathe);
      const all = await calmly(track, breathe);
      if (alive()) spared('deeds', () => this.earned(track, all));
    }
  }

  /** What I did in this match, found by my own browser, and what I get to wear for it: one thing at a time. */
  private earned(track: Track, all: Moment[]): void {
    const { world, me } = this.session;
    const p = world.players[me];
    if (!p) return;
    const deeds = deedsOf(track, all, me, didWin(p, world.players), world.killerLook);
    // As the killer one has another head on.
    if (p.role === 'killer') return void wardrobe.did(deeds);
    this.gift = wardrobe.earn(deeds);
    if (this.gift) this.why = [...deeds, ...wardrobe.did([])].find((d) => deedsFor(this.gift!).includes(d as Deed)) as Deed;
  }
  private gift?: Thing;
  private why?: Deed;
  private given = false;
  /** For how long I have been given it, or -1. */
  private giving = -1;
  /** After the last card: it comes down on my head. Everybody has their own, so this one is not on the clock of the match. */
  private give(dt: number, now: number): boolean {
    if (this.giving < 0) {
      this.giving = 0;
      this.want = false;
      if (this.playing) {
        this.playing = undefined;
        this.reel!.leave();
        this.view.touchables.camera.clearViewOffset();
      }
      this.clear();
      this.box.classList.remove('both');
      this.box.classList.add('live');
      document.body.classList.add('showing');
      this.pips.replaceChildren();
      this.next.setAttribute('aria-pressed', 'false');
      this.words.hidden = false;
      this.words.classList.remove('in');
      void this.words.offsetWidth;
      this.words.classList.add('in');
      this.words.replaceChildren(Object.assign(document.createElement('h3'), { textContent: SAID[this.why ?? 'home'] ?? '' }));
      const tall = innerHeight > innerWidth;
      // Room over the head for what comes.
      this.star(this.session.me, tall ? { x: -0.2, feet: -0.5, tall: 0.5, turn: 0.25 } : { x: -0.5, feet: -1.1, tall: 0.86, turn: 0.3 }, { act: 'win' });
      const mine = this.stars[0]?.person;
      if (mine) { mine.hat = undefined; mine.wears = false; }
      this.sound.play('drum');
    }
    const was = this.giving;
    this.giving += dt;
    const [mine] = this.stars;
    if (mine && was < GIVEN && this.giving >= GIVEN) {
      mine.mood.act = undefined;
      mine.mood.face = 'startled';
      mine.person.receive(this.gift!);
      this.sound.sign('yes');
      // On the boat they have it on as well.
      const body = this.view.people[this.session.me];
      if (body) body.hat = this.gift;
      this.given = true;
    }
    if (mine && was < 2.1 && this.giving >= 2.1) mine.mood.face = 'proud';
    if (!mine || this.giving > WORN || this.want) {
      this.gift = undefined;
      this.finish();
      return false;
    }
    this.place(undefined, dt, now);
    return false;
  }

  /** Bodies and films, the first ones first, while the boat is still leaving. */
  private async prepare(show: Show): Promise<void> {
    this.preparing = true;
    const life = this.life;
    const alive = () => life === this.life;
    const { world } = this.session;
    if (!(this.session instanceof HostSession)) {
      night.titles.push(...show.awards.map((a) => a.title));
      remember(night, [show.reveal?.by ?? -1, show.reveal?.to ?? -1, ...show.awards.map((a) => a.who)].flatMap((i) => world.players[i]?.name ?? []));
    }
    try { sessionStorage.setItem('shown', JSON.stringify({ titles: night.titles.slice(-24), people: night.people })); } catch { /* Then it may repeat itself. */ }
    const roles = world.players.map((p) => p.role);
    const list = beats(show);
    for (let n = 0; n < list.length; n++) {
      const { beat } = list[n];
      const film = beat.kind === 'reveal' ? show.reveal!.film : beat.kind === 'award' ? show.awards[beat.i].film : undefined;
      for (const i of this.cast(beat, show)) {
        if (this.bodies.has(i)) continue;
        this.body(i);
        await breathe();
        if (!alive()) return;
      }
      if (beat.kind === 'award' && beat.i === this.flowers) spared('the garland', () => this.bodies.get(show.awards[beat.i].who)?.sew());
      // What is over is not cut any more.
      if (!film || beatAt(show, this.clock).n > n) continue;
      // The boat has to have left first.
      while (alive() && this.clock < film.to + 0.3) await new Promise((done) => setTimeout(done, 100));
      if (!alive()) return;
      const piece = await this.reel!.scene({ ...film, score: 0 } as Moment, roles, innerHeight > innerWidth, alive).catch((e) => void failed('a film of the show', e));
      if (!alive()) return;
      if (piece) this.films.set(n, piece);
    }
    void this.door.ahead(alive);
  }

  /** Without a body only the words are there. */
  private body(i: number): Person | undefined {
    const { players, killerLook } = this.session.world, q = players[i];
    const body = this.bodies.get(i) ?? (q && spared('a body', () => new Person(makeBody(lookKey(q, killerLook), FINE), q.role === 'killer')));
    if (body && q && q.role !== 'killer') body.hat = thingOf(q.look);
    if (body) this.bodies.set(i, body);
    return body;
  }

  private get hunter(): number { return this.session.world.players.findIndex((p) => p.role === 'killer'); }
  private cast(beat: Beat, show: Show): number[] {
    if (beat.kind === 'award') return [show.awards[beat.i].who];
    if (beat.kind !== 'reveal') return [];
    const { by, to, what } = show.reveal!;
    return [by, to, ...(to >= 0 && what === 'told' ? [this.hunter] : [])].filter((i) => i >= 0);
  }

  /** One picture. True when the show has drawn it itself. Whatever fails, the results and the way to the next match come. */
  step(now: number): boolean {
    if (!this.on) { spared('numbers', () => this.beneath?.(this.last ? min((now - this.last) / 1000, 0.1) : 0)); this.last = now; return false; }
    try { return this.draw(now); } catch (e) {
      failed('the show', e);
      this.finish();
      return false;
    }
  }
  /** A film that does not work: the boat stays behind them, as if it had never been cut. */
  private without(n: number, e: unknown): void {
    failed('a film in the show', e);
    this.films.delete(n);
    this.playing = undefined;
    this.reel!.leave();
    this.view.touchables.camera.clearViewOffset();
    this.box.classList.add('live');
  }
  private draw(now: number): boolean {
    const { world } = this.session;
    const dt = this.last ? min((now - this.last) / 1000, 0.1) : 1 / 60;
    if (this.last) this.pace += (min(now - this.last, 200) - this.pace) * 0.1;
    this.last = now;
    this.still = world.time === this.told ? this.still + dt : 0;
    this.told = world.time;
    if (!this.alone) this.mine = undefined;
    if (!world.show) {
      this.waited += dt;
      if (this.waited > PATIENCE || this.still > 4) this.finish();
      return false;
    }
    if (this.alone && this.want) {
      this.want = false;
      this.mine = skip(this.mine ?? world.show, this.clock);
    }
    const show = this.mine ?? world.show;
    if (!this.settled) {
      this.settled = true;
      this.flowers = garland.settle(world.show, world.players);
    }
    if (!this.preparing && this.reel) this.prepare(show).catch((e) => failed('films of the show', e));
    // The match tells the time twenty times a second. In between it runs by itself.
    const off = world.time - this.clock - dt;
    // With nobody to tell it, it never goes back.
    this.clock = this.clock && this.still > 0.12 ? this.clock + dt : Math.abs(off) > 0.4 ? world.time : this.clock + dt + off * 0.08;
    const { n, beat, since } = beatAt(show, this.clock);
    this.lasted += dt;
    if (this.giving >= 0 || (beat.kind === 'done' && this.gift && this.lasted < ENOUGH)) return this.give(dt, now);
    if (beat.kind === 'done' || since < -PATIENCE || this.lasted > ENOUGH) {
      this.finish();
      return false;
    }
    if (n !== this.at) this.turn(n, beat, show, since);
    if (n < 0) return false;
    const film = this.films.get(n);
    // Cut too late to be worth it: then the boat stays behind them.
    if (film && film !== this.playing && since < 2) {
      this.playing = film;
      this.box.classList.remove('live');
      try { this.reel!.stand(film); } catch (e) { this.without(n, e); }
    }
    const u = max(0, since - this.late);
    const seen = this.seen.at(-1)!;
    seen.pictures++;
    if (film && film === this.playing && !seen.film) { seen.film = true; seen.late = since; }
    if (this.playing) try {
      const tall = innerHeight > innerWidth;
      const { camera } = this.view.touchables;
      // The film makes room for whoever stands in front of it.
      if (this.stars.length < 2) camera.setViewOffset(innerWidth, innerHeight, (tall ? -0.2 : -0.15) * innerWidth, tall ? 0.14 * innerHeight : 0, innerWidth, innerHeight);
      else camera.clearViewOffset();
      const t = this.pace > SLOW ? this.playing.long * 0.55 : u;
      const look = this.playing.look(this.playing.time(t));
      this.place(look, dt, now);
      this.reel!.shoot(this.playing, t, dt, now);
      return true;
    } catch (e) { this.without(n, e); }
    this.place(undefined, dt, now);
    return false;
  }
  /** The garland comes down on whoever the last card is about, once they stand there. */
  private crown(): void {
    const [s] = this.stars;
    if (!s || this.age < CLOSER) return;
    this.box.classList.add('big');
    const tall = innerHeight > innerWidth;
    const k = 1 - (1 - min(1, (this.age - CLOSER) / 0.55)) ** 3;
    const [from, to] = tall ? [AWARDED.tall, { x: -0.3, feet: -0.5, tall: 0.6 }] : [AWARDED.wide, { x: -0.54, feet: -1.62, tall: 1.17 }];
    for (const what of ['x', 'feet', 'tall'] as const) s.place[what] = from[what] + (to[what] - from[what]) * k;
    // They hold still for it, chin down: from below, a wide brim would hide what lies on the hat.
    if (this.age > FALL - 0.35 && !this.bows) {
      this.bows = true;
      s.does = s.p.emote = 0;
      s.mood.act = undefined;
      s.mood.face = 'proud';
      s.part = {};
      s.person.motion.startle.hold = false;
    }
    if (!s.person.wears && this.age > FALL) {
      s.person.crown();
      this.sound.sign('flowers');
    }
    if (!this.landed && this.age > LANDS) {
      this.landed = true;
      this.sound.sign('crown');
      this.box.classList.add('landed');
    }
  }
  private landed = false;
  private bows = false;
  private settled = false;
  /** Who of those on the cards gets the garland: which card. */
  private flowers = -1;
  private late = 0;
  /** For how long it has been on. */
  private lasted = 0;

  /** The next thing begins. */
  private turn(n: number, beat: Beat, show: Show, since: number): void {
    this.at = n;
    this.clear();
    this.next.setAttribute('aria-pressed', 'false');
    const all = beats(show).length - 1;
    this.pips.replaceChildren(...Array.from({ length: all }, (_, i) => Object.assign(document.createElement('i'), { className: (i < n ? 'was' : i === n ? 'now' : '') + (i === all - 1 && this.flowers >= 0 && this.flowers === show.awards.length - 1 ? ' best' : '') })));
    if (n < 0) return;
    document.body.classList.add('showing');
    this.seen.push({ beat: beat.kind === 'award' ? show.awards[beat.i].title : beat.kind, pictures: 0, film: false, late: 0 });
    const film = this.films.get(n);
    // Without a film the end of the match goes on behind them.
    if (!film && this.playing) {
      this.playing = undefined;
      this.reel!.leave();
      this.box.classList.add('live');
    }
    this.late = 0;
    this.words.hidden = false;
    this.words.classList.remove('in');
    void this.words.offsetWidth;
    if (since < 1) this.words.classList.add('in');
    this.box.classList.toggle('both', beat.kind === 'reveal' && show.reveal!.to >= 0);
    const { world } = this.session;
    const name = (i: number) => world.players[i]?.name ?? '';
    const tall = innerHeight > innerWidth;
    if (beat.kind === 'reveal') {
      const { by, to, what, why } = show.reveal!;
      const [title, fact] = to >= 0 ? [` sold ${name(to)}`, why === 'even' ? 'For last time' : what === 'told' ? 'Told the killer where to look' : ''] : ['', { stole: 'Robbed the boat', stopped: 'Stopped the boat', taken: 'Thrown off the boat by the totem' }[what as string] ?? 'Took the deal'];
      const h = document.createElement('h3');
      const b = Object.assign(document.createElement('span'), { className: 'traitor', textContent: name(by) });
      h.append(...(to >= 0 ? [b, title] : ['It was ', b]));
      this.words.replaceChildren(h, ...(fact ? [Object.assign(document.createElement('p'), { textContent: fact })] : []));
      this.sale = to >= 0 && what === 'told';
      const [x, feet, size] = tall ? [0.44, -0.62, this.sale ? 0.54 : 0.62] : this.sale ? [0.44, -1.4, 1.02] : [0.4, -1.5, 1.2];
      // Alone they leave room for what they did.
      const alone = to < 0;
      this.star(by, { x: !alone || !tall ? -x + (what === 'left' && !tall ? 0.07 : 0) : -0.3, feet, tall: size, turn: alone ? 0.3 : this.sale ? 0.3 : 0.4 }, this.sale ? { face: 'proud' } : alone ? ALONE[what as string] ?? ALONE.signed : LEFT[0]);
      if (!alone) this.star(to, { x, feet, tall: size, turn: this.sale ? -0.2 : -0.45 }, this.sale ? { face: 'smile' } : LEFT[1]);
      if (this.sale && this.hunter >= 0) {
        this.rises = tall ? -0.5 : -1.41;
        this.star(this.hunter, { x: tall ? 0.02 : 0, feet: this.rises - 1.7, tall: tall ? 0.64 : 1.13, turn: 0.12 }, { face: 'flare' });
      }
    } else if (beat.kind === 'award') {
      const a = show.awards[beat.i];
      const who = Object.assign(document.createElement('div'), { className: 'who' });
      who.append(Object.assign(document.createElement('span'), { className: 'sign', textContent: name(a.who) }));
      if (world.players[a.who]?.role === 'killer') who.append(Object.assign(document.createElement('b'), { className: 'tab killer', textContent: 'Killer' }));
      this.words.replaceChildren(
        who,
        Object.assign(document.createElement('h3'), { textContent: TITLES[a.title]?.title ?? '' }),
        Object.assign(document.createElement('p'), { textContent: factOf(a, name) }),
      );
      const part = PLAYS[a.title] ?? { act: 'win' };
      const place = tall ? AWARDED.tall : AWARDED.wide;
      this.star(a.who, { ...place, x: place.x + (WIDE.has(part.does) ? 0.08 : 0) }, part);
      this.crowns = beat.i === this.flowers;
    }
    this.sound.play('drum');
  }

  private star(i: number, place: Place, part: Part): void {
    const { world } = this.session;
    // On a slow computer the films before it are still being cut: then now, or the card names somebody who is not there.
    const person = this.body(i);
    const q = world.players[i];
    if (!person || !q) return;
    const p: Player = { ...q, q: [...q.q] as Player['q'], x: 0, y: 0, z: 0, yaw: place.turn, aim: place.turn, vx: 0, vy: 0, vz: 0, speed: 0, status: 'up', limp: 0, stun: 0, hiding: -1, heldBy: -1, carry: -1, grip: -1, windup: 0, hold: 0, snared: 0,
      guise: HIMSELF, under: 0, mark: 0, paint: 0, fuse: 0, emote: 0, lantern: false, pose: Pose.stand, grounded: true, hp: 3 };
    const group = new THREE.Group();
    group.add(person.root);
    this.view.touchables.scene.add(group);
    const mood: Mood = { scared: 0, act: part.act, face: part.face };
    this.stars.push({ p, person, group, place, mood, big: q.role === 'killer', until: 0, part, does: part.does ?? 0, parts: 0, down: 0 });
    person.moved(p);
    // The same body may have played another card just before.
    person.motion.acting.left = person.motion.startle.hold = false;
  }

  /** Puts them close before the lens, as large as they should be whatever the lens, and lights the fire. */
  private place(look: ReturnType<Piece['look']> | undefined, dt: number, now: number): void {
    const { camera } = this.view.touchables;
    if (look) {
      camera.position.set(...look.from);
      camera.fov = look.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(...look.to);
    }
    camera.updateMatrixWorld();
    const m = camera.projectionMatrix.elements;
    const since = (this.stars[0] && (this.age += dt)) || 0;
    if (this.crowns) this.crown();
    this.stars.forEach((s, n) => {
      const { p, person, group, place } = s;
      const high = s.big ? 2.95 : 1.72;
      const size = s.big ? place.tall * 1.12 : place.tall;
      // A killer is cut off at the legs, never at the head.
      const feet = place.tall < 1 ? min(place.feet, 0.88 - 2 * size) : place.feet;
      const d = high / (size * 2 * tan((camera.fov * Math.PI) / 360));
      // From beside the picture into the light.
      const side = place.x <= 0 ? -1 : 1;
      const goal = (d * (place.x + m[8])) / m[0];
      const from = this.sale && n === 2 ? goal : (d * (side * 1.35 + m[8])) / m[0];
      const k = min(1, since / 0.62);
      const e = 1 - (1 - k) ** 2.2;
      const x = from + (goal - from) * e;
      const speed = k < 1 ? Math.abs(x - p.x) / max(dt, 0.005) : 0;
      p.vx = k < 1 ? -side * min(speed, 5) : 0;
      p.speed = min(speed, 5);
      p.x = x;
      // Never below zero: they would hold their arms out of the water. What is missing, the group goes down.
      p.y = DRY;
      s.down = (d * (feet + m[9])) / m[5] - DRY;
      p.z = -d;
      const to = k < 0.85 ? -side * Math.PI * 0.4 : place.turn;
      p.yaw += (to - p.yaw) * (1 - exp(-11 * dt));
      p.aim = p.yaw;
      if (s.part.jolt && since > 0.9) {
        // One scare, and then the cold sweat.
        person.motion.startle.play(s.part.jolt, s.part.jolt !== 'jump');
        if (s.part.jolt === 'jump') s.part = { does: (s.does = Emote.shiver) };
        else s.part = {};
      }
      if (s.part.stun) p.stun = 1;
      if (s.does && since > (s.mood.face === 'scream' ? 2 : 0.9)) {
        if (s.mood.face === 'scream') s.mood.face = 'afraid';
        p.emote = s.does;
        s.until = now / 1000 + min(EMOTE_TIME[s.does], 6);
        s.does = 0;
      }
      if (p.emote && now / 1000 > s.until) {
        p.emote = 0;
        if (s.part.then) person.motion.startle.play(s.part.then, true);
      }
      const other = n < 2 ? this.stars[1 - n] : undefined;
      const lens = { x: 0, y: lensFor(s.down, s.big) - (this.bows ? 0.8 : 0), z: 0 };
      // Whoever is looked at is given by the feet, which stand `down` lower or higher than ours.
      const at = (o: Star) => ({ x: o.p.x, y: DRY + o.down - s.down, z: o.p.z });
      s.mood.start = s.mood.posed = true;
      // Half round to the other one, half to us: face to face we would see two ears.
      const half = (o: { x: number; y: number; z: number }) => ({ x: o.x * 0.55, y: (o.y + lens.y) / 2, z: o.z * 0.55 });
      s.mood.look = other && !this.sale && (n === 0 ? since % 5 > 3.2 : since > 0.7) ? half(at(other)) : lens;
      if (this.sale) this.sell(s, n, since, now, at);
      group.quaternion.copy(camera.quaternion);
      group.position.set(0, s.down, 0).applyQuaternion(camera.quaternion).add(camera.position);
      group.updateMatrixWorld();
      const { ground } = Motion;
      Motion.ground = (_x, _z, y) => y;
      person.update(p, dt, now / 1000, s.mood);
      Motion.ground = ground;
      // Mouth and lids are made with the first feeling, and have to come to the front as well.
      let parts = 0;
      person.root.traverse(() => parts++);
      if (parts !== s.parts) person.root.userData.inFront = false;
      s.parts = parts;
      inFront(person.root, true);
    });
    const [s] = this.stars;
    if (!s) return;
    V.set(s.p.x + (this.stars[1] ? (this.stars[1].p.x - s.p.x) / 2 : 0.75), s.p.y + 0.8, s.p.z + 1.35);
    s.group.localToWorld(V);
    this.view.lent = { x: V.x, y: V.y, z: V.z, power: 11 * min(1, 1.5 / (this.view.still?.film ?? 1.5)) * min(1, since * 3) * (1 + 0.07 * sin(now * 0.013) + 0.05 * sin(now * 0.031)), color: FIRE, reach: 5.5 };
  }
  private age = 0;
  /** Somebody was sold: three of them play it, and nobody has to read it. */
  private sale = false;
  private sprung = false;
  /** The one who was sold waves at us. He comes up out of the dark behind them, whoever sold them wants us to be quiet, and then they turn round. */
  private sell(s: Star, n: number, since: number, now: number, at: (o: Star) => { x: number; y: number; z: number }): void {
    const [, prey, he] = this.stars;
    const act = (emote: number, secs: number) => { if (s.p.emote !== emote) { s.p.emote = emote; s.until = now / 1000 + secs; } };
    if (n === 0) {
      if (since > HUSH) act(Emote.hush, 9);
    } else if (n === 1) {
      // With the hand away from him: the near one would hide his eyes.
      s.person.motion.acting.left = innerWidth > innerHeight;
      if (since > WAVES && since < TURNS - 0.2) act(Emote.wave, TURNS - 0.2 - since);
      if (since > TURNS && he) {
        s.mood.look = at(he);
        s.p.emote = 0;
        s.mood.face = 'scream';
        if (!this.sprung) { this.sprung = true; s.person.motion.startle.play('jump'); this.sound.play('drum'); }
      }
    } else {
      // From below, so that his eyes are there before the rest of him.
      s.place.feet = this.rises - 1.7 * (1 - min(1, max(0, (since - COMES) / 1.5))) ** 2;
      s.mood.look = since > TURNS - 0.3 ? at(prey) : { x: 0, y: lensFor(s.down, true), z: 0 };
    }
  }
  private rises = 0;

  /** Somebody claps, waves or dances while it runs. */
  cheer(seat: number, emote: number): void {
    if (!this.active) return;
    const p = this.session.world.players[seat];
    if (!p) return;
    const star = this.stars.find((s) => s.p.id === seat);
    if (star && emote) {
      star.p.emote = emote;
      star.until = performance.now() / 1000 + min(EMOTE_TIME[emote], 4);
      star.mood.act = undefined;
    }
    const who = sheetOf(p, this.session.world.killerLook);
    const b = Object.assign(document.createElement('i'), { className: 'cheer' });
    putSheet(b, who);
    b.style.setProperty('--n', String(emote - 1));
    // Beside the words, never on them.
    b.style.right = `${3 + ((seat * 7 + this.cheers++ * 5) % 17)}%`;
    b.append(Object.assign(document.createElement('img'), { src: `/art/face-${who}.webp`, alt: '' }));
    b.onanimationend = () => b.remove();
    // Whoever cheers does it themselves on the picture. Without a line there is only their face.
    void fetchSheet(who).then(() => { if (this.active) this.box.append(b); });
  }
  private cheers = 0;
  /** This card is the one that hands the garland over. */
  private crowns = false;

  private clear(): void {
    for (const s of this.stars) {
      s.person.root.removeFromParent();
      s.group.removeFromParent();
    }
    this.stars = [];
    this.age = 0;
    this.crowns = this.landed = this.bows = this.sale = this.sprung = false;
    this.box.classList.remove('big', 'landed');
    this.view.lent = undefined;
  }

  /** All seen: back to the boat, and on to the next round. */
  private finish(): void {
    if (!this.on) return;
    try { this.close(); } catch (e) { failed('the end of the show', e); }
    document.body.classList.remove('showing');
    this.box.remove();
    spared('the garland', () => this.view.adorn(this.session.world));
    // What is new lies on top, on the boat as well.
    const own = this.view.people?.[this.session.me];
    if (this.given && own) own.wears = false;
    this.view.finale.release();
    this.sum();
    void this.door.offer(0);
  }

  private numbers?: HTMLElement;
  /** The last picture says a little about the people in it. */
  private sum(): void {
    const { world, me } = this.session;
    const { show } = world;
    if (!show) return;
    // The camera is back at the boat with the next picture.
    setTimeout(() => {
      if (this.gone) return;
      const { view } = this;
      const bodies = () => view.touchables.people.map((p, i): Body => {
        const q = world.players[i];
        const boat = view.finale.spot(i) === 'boat';
        const { x, y, z } = p.root.getWorldPosition(V);
        const high = q.role === 'killer' ? 2.7 : q.status === 'down' ? 0.7 : 1.75;
        const at = view.spot(x, y, z);
        return { x: at.x, head: view.spot(x, y + high, z).y, feet: boat ? view.spot(x, y + 0.75, z).y : at.y, boat };
      });
      const list = (this.numbers = drawNumbers(show, world, me, (i) => view.finale.spot(i)));
      if (!list) return;
      document.querySelector('#end')!.append(list);
      let move = hangNumbers(list);
      this.beneath = (dt) => move(bodies(), dt);
      this.beneath(0);
      this.again = () => void setTimeout(() => { if (!this.gone) move = hangNumbers(list); }, 150);
      addEventListener('resize', this.again);
    }, 150);
  }
  private gone = false;
  private again?: () => void;
  /** Keeps the numbers with their people. */
  private beneath?: (dt: number) => void;

  /** The next match, or home: the last picture goes as well. */
  end(): void {
    this.gone = true;
    this.beneath = undefined;
    this.numbers?.remove();
    if (this.again) removeEventListener('resize', this.again);
    this.close();
  }

  /** Nothing of it stays but the last picture. */
  close(): void {
    if (!this.on) return;
    this.on = false;
    this.life++;
    this.clear();
    if (this.playing) this.reel?.leave();
    this.playing = undefined;
    this.films.clear();
    for (const b of this.bodies.values()) spared('a body', () => b.dispose());
    this.bodies.clear();
    this.box.remove();
    removeEventListener('keydown', this.key);
    document.body.classList.remove('showing');
    this.view.finale.held = false;
  }
}
const V = new THREE.Vector3();
