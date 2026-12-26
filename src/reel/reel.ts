/** Plays the best moments of a match again, on the real island, and makes a film of them for whoever asks. */
import * as THREE from 'three';
import type { Sound } from '../audio';
import { SUNK, masked } from '../sim/gimmick';
import type { World } from '../sim/game';
import { moodOf } from '../render/person';
import { quality } from '../render/quality';
import type { View } from '../render/view';
import { breathe } from '../render/warm';
import { icon } from '../ui';
import { Quiet } from './clips';
import { cut, type Piece } from './cut';
import { around } from './sight';
import { Track, choose, calmly, rolesOf, whole, type Moment } from './moments';
import { note } from '../note';
import { ADDRESS, endCard, nameSign, signsReady, stamp } from './signs';
import { give, phone, still } from './share';
import { failed } from './spared';
import { Talk, type Spoken } from './talk';
import type { Tape } from './tape';
import './reel.css';

const LAST_CARD = 1.6;
/** Whoever makes the files: one for each moment, quietly, while people watch or read the results. */
export interface Clips {
  /** This moment is on the screen now: it is the one they may want first. */
  want(piece: Piece): void;
  ready(piece: Piece, voices?: boolean): File | undefined;
  soon(piece: Piece, voices?: boolean): Promise<File | undefined>;
  /** Its pictures are all there: only the file has to be written. */
  coming(piece: Piece): boolean;
  /** It is played once more for its film. False where this browser makes none. */
  afresh(piece: Piece): boolean;
  leave(): void;
  stop(): void;
}
/** Nobody waits longer than this for a film, ms. Then they get the picture. */
const PATIENCE = 1700;
/** Which reel: the one everybody sees, or your own. */
type Whose = 'all' | 'mine';

const button = (name: Parameters<typeof icon>[0], label: string, words = '') => {
  const b = Object.assign(document.createElement('button'), { className: words ? 'btn' : 'btn round', innerHTML: icon(name) + words });
  b.setAttribute('aria-label', label);
  b.title = words ? '' : label;
  return b;
};

/** While the show runs there is time, and its pictures come first: a little work after each of them. A hidden page draws none. */
const showing = () => document.body?.classList.contains('showing') ?? false;
const drawn = () => new Promise<void>((done) => { requestAnimationFrame(() => done()); setTimeout(done, 60); });

/** Lets the page breathe whenever a few milliseconds of work are done. */
function slices(alive: () => boolean, easy = () => false): () => Promise<void> {
  let from = performance.now();
  return async () => {
    const calm = easy();
    if (performance.now() - from < (calm ? 3 : 6)) return;
    if (calm) await drawn();
    await breathe();
    // Nobody waits for it any more: it stops right here, and is forgotten.
    if (!alive()) return new Promise(() => undefined);
    from = performance.now();
  };
}

/** The Clown keeps the face he had borrowed, as they all saw it. The sign over it says who he is. */
const seen = (world: World): World => ({ ...world, players: world.players.map((p) => (p.role === 'killer' && masked(p) ? { ...p, role: 'survivor' as const, look: p.guise!, name: '', lantern: true, load: 1 } : p)) });

/** A film while it is cut: it can be watched from its first scene on. */
interface Film { pieces: Piece[]; some: Promise<unknown>; all: Promise<Piece[]>; planned: number; more: boolean }

export class Reel {
  /** Milliseconds to look through the match, and to cut the film. */
  readonly took = [0, 0];
  private box = Object.assign(document.createElement('div'), { id: 'reel', hidden: true });
  private sheet = document.createElement('canvas');
  private pen = this.sheet.getContext('2d')!;
  private skip = button('close', 'Close');
  private whose = button('body', 'Only you', 'You');
  private share = button('share', 'Send', 'Send');
  /** Friends' voices: on or off, here and in the file. */
  private mouths = button('mic', 'Voices');
  /** One mark for each moment. */
  private bar = Object.assign(document.createElement('div'), { className: 'marks' });
  private lens = new THREE.PerspectiveCamera();
  private found: Record<Whose, Moment[]> = { all: [], mine: [] };
  private roles: ReturnType<typeof rolesOf> = [];
  private pieces: Piece[] = [];
  private at = 0;
  private u = 0;
  private card = -1;
  private last = 0;
  private clock = 0;
  private kind: Whose = 'all';
  private turn = 0;
  private clips?: Quiet;
  private forgot = 0;
  /** What friends said between two moments of the match, of those who said yes (src/keep.ts). */
  voices?: (from: number, to: number) => Spoken[];
  private talk?: Talk<Piece>;
  /** Whose name may stand in a file that can be sent away: your own, and those of the computer players. */
  may: (seat: number) => boolean = (seat) => seat === this.tape.me;
  /** Who was a computer player from the first to the last moment: a friend whose line broke is not one, though the computer walks for them. */
  private bots: boolean[] = [];
  /** Files that wait for one more touch, because the browser asked for it. */
  private files = new Map<Piece, File>();
  /** Somebody is sending this moment: it stays on the screen meanwhile. */
  private held = false;
  /** A picture is drawn at the size of a file. */
  private filming = false;
  playing = false;

  constructor(private view: View, private sound: Sound, private tape: Tape) {
    const row = Object.assign(document.createElement('div'), { className: 'row' });
    row.append(this.whose, this.share, this.mouths);
    this.talk = new Talk((from, to) => this.voices?.(from, to) ?? [], () => sound.speakers(), (to) => sound.aside(to));
    this.box.append(this.sheet, this.skip, row, this.bar);
    document.body.append(this.box);
    this.clips = new Quiet({
      screen: view.element,
      sound,
      roles: () => this.roles,
      said: (piece) => this.talk!.of(piece),
      slices: () => this.slices(),
      at: () => this.u,
      hold: (piece) => {
        const t = piece.time(this.u);
        this.pen.drawImage(view.element, 0, 0, this.sheet.width, this.sheet.height);
        this.signs(this.pen, piece, t, piece.look(t));
      },
      begin: (piece) => { this.u = 0; this.open(piece); },
      draw: (piece, u, dt) => {
        const passed = Math.max(0.0005, piece.time(u) - piece.time(this.u));
        this.u = u;
        return this.picture(piece, piece.time(u), passed, dt, (this.last += dt * 1000), true);
      },
      signs: (pen, piece, u, look) => this.signs(pen, piece, piece.time(u), look, true),
    });
    this.skip.onclick = () => this.close();
    this.whose.onclick = () => void this.play(this.kind === 'all' ? 'mine' : 'all');
    this.share.onclick = () => void this.give().catch((e) => failed('sharing a moment', e));
    this.mouths.onclick = () => this.quiet();
    this.sheet.onclick = () => this.onward();
    addEventListener('keydown', (e) => { if (this.playing && e.key === 'Escape') this.close(); else if (this.playing && e.key === 'ArrowRight') this.onward(); });
    addEventListener('resize', () => { if (this.playing && !this.filming) this.fit(); });
  }

  /** Looks through the match, a few milliseconds at a time. True when there is something to show. */
  async find(): Promise<boolean> {
    const start = performance.now();
    const track = this.tape.laid() ?? await Track.from(this.tape, this.slices());
    this.took[0] = performance.now() - start;
    this.bots = track.people.map((p) => p.bot);
    const all = whole(track, await calmly(track, this.slices()));
    this.roles = rolesOf(track);
    this.found = { all: choose(all, 4), mine: choose(all, 4, this.tape.me) };
    // A weak machine shows the best three of them.
    if (quality.now.pixels < 1) for (const k of ['all', 'mine'] as const) while (this.found[k].length > 3) this.found[k].splice(this.found[k].indexOf([...this.found[k]].sort((a, b) => a.score - b.score)[0]), 1);
    this.cuts.clear();
    if (this.found.all.length < 2) return false;
    const film = this.edit('all', innerHeight > innerWidth);
    await film.some;
    this.took[1] = performance.now() - start - this.took[0];
    return film.pieces.length > 0;
  }
  /** They can watch it from now on: the sound of the files is made meanwhile. */
  offered(): void {
    void this.edit('all', innerHeight > innerWidth).all.then((film) => this.clips?.hear(film));
  }
  /** Cutting takes seconds on a busy machine, so nobody waits for more than the first scene. The others come while it is watched. */
  private edit(kind: Whose, tall: boolean): Film {
    const key = `${kind} ${tall}`;
    let ready = this.cuts.get(key);
    if (!ready) {
      const pieces: Piece[] = [];
      const film: Film = (ready = { pieces, planned: this.found[kind].length, more: true, some: Promise.resolve(), all: Promise.resolve(pieces) });
      film.some = new Promise<void>((done) => {
        film.all = cut(this.tape, this.found[kind], this.roles, tall, around(this.view.touchables.solid), this.slices(), pieces, done).finally(() => { film.more = false; done(); });
      });
      this.cuts.set(key, film);
    }
    return ready;
  }
  private cuts = new Map<string, Film>();
  /** The one on the screen. */
  private film?: Film;
  /** Its last scene so far is over. */
  private ended = false;
  private life = 0;
  private slices(): () => Promise<void> {
    const { life } = this;
    return slices(() => life === this.life, showing);
  }

  /** The next match begins, or everybody goes home: nothing of the old film stays, and whatever is still being cut stops. */
  forget(): void {
    this.close();
    this.talk?.forget();
    this.clips?.stop();
    this.files.clear();
    this.life++;
    this.cuts.clear();
    this.film = undefined;
    this.ended = false;
    this.found = { all: [], mine: [] };
    this.roles = [];
    this.sheet.width = this.sheet.height = 1;
  }
  get plan(): Record<Whose, Moment[]> {
    return this.found;
  }

  async play(kind: Whose = 'all', size?: [number, number]): Promise<boolean> {
    const turn = ++this.turn;
    this.saved(false);
    this.clips?.leave();
    this.held = this.filming = this.late = false;
    this.files.clear();
    this.kind = kind;
    const tall = size ? size[1] > size[0] : innerHeight > innerWidth;
    const film = this.edit(kind, tall);
    await Promise.all([film.some, signsReady()]);
    const { pieces } = film;
    if (turn !== this.turn || !pieces.length) return false;
    this.film = film;
    this.pieces = pieces;
    this.box.hidden = false;
    this.view.reeling(true);
    document.body.classList.add('reeling');
    this.fit(size);
    this.whose.hidden = this.found.mine.length < 2;
    this.whose.innerHTML = icon(kind === 'all' ? 'body' : 'people') + (kind === 'all' ? 'You' : 'All');
    this.whose.setAttribute('aria-label', (this.whose.title = kind === 'all' ? 'Only you' : 'Everybody'));
    this.bar.replaceChildren(...Array.from({ length: film.more ? film.planned : pieces.length }, () => document.createElement('i')));
    this.at = -1;
    this.card = -1;
    this.last = 0;
    this.playing = true;
    this.sound.replay(true);
    this.next();
    return true;
  }

  close(): void {
    this.turn++;
    this.saved(false);
    if (!this.playing) return;
    this.held = this.filming = this.late = false;
    this.playing = false;
    this.talk?.pause();
    this.sound.replay(false);
    // Before the camera is given back, or a film that is still being drawn takes it again.
    this.clips?.leave();
    this.pieces = [];
    this.box.hidden = true;
    this.view.still = undefined;
    this.view.reeling(false);
    this.view.frame();
    document.body.classList.remove('reeling');
  }

  private fit(size?: [number, number]): void {
    this.view.frame(size);
    const [w, h] = size ?? [innerWidth, innerHeight];
    const sharp = size ? 1 : Math.min(devicePixelRatio, 1.5);
    this.sheet.width = Math.round(w * sharp);
    this.sheet.height = Math.round(h * sharp);
    this.box.classList.toggle('film', !!size);
  }

  // --- Playing ------------------------------------------------------------------------------------------------

  private next(): boolean {
    const piece = this.pieces[this.at + 1];
    if (!piece) return false;
    this.at++;
    this.u = 0;
    this.ended = false;
    this.open(piece);
    this.talk?.begin(piece);
    this.say();
    this.clips?.want(piece);
    return true;
  }
  /** A touch: on to the next moment, and after the last one round again. */
  private onward(): void {
    if (this.saving) return this.saved(false);
    if (!this.playing || this.held) return;
    this.files.delete(this.pieces[this.at]);
    if (this.card >= 0 || !this.next()) this.finish();
  }
  /** Everybody takes their places for a scene. */
  private open(piece: Piece): void {
    piece.rewind();
    // Bodies need a moment to fall into step, or they would start with a jerk.
    const { people } = this.view.touchables;
    const { from, who } = piece.moment;
    for (let i = 10; i >= 0; i--) {
      piece.set(from - i * 0.028);
      piece.world.players.forEach((p, n) => people[n]?.update(p, 0.028, (this.clock += 0.028), moodOf(piece.world, p, false)));
    }
    piece.rewind();
    this.view.anew(piece.world);
    this.subject = who[0];
  }
  private subject = 0;

  /** One scene by itself, for the show after the match (src/show). */
  async scene(moment: Moment, roles: ReturnType<typeof rolesOf>, tall: boolean, alive: () => boolean): Promise<Piece | undefined> {
    return (await cut(this.tape, [moment], roles, tall, around(this.view.touchables.solid), slices(alive)))[0];
  }
  /** The screen is the show's: the ending waits, and this scene stands ready. */
  stand(piece: Piece): void {
    this.view.reeling(true);
    this.jolt = 0;
    this.open(piece);
  }
  /** One picture of a scene, `u` seconds into it. After its end everything still breathes. */
  shoot(piece: Piece, u: number, dt: number, now: number): void {
    const t = piece.time(u);
    const passed = u >= piece.long ? dt * 0.25 : Math.max(0.0005, t - piece.time(Math.max(0, u - dt)));
    this.picture(piece, t, passed, dt, now);
  }
  leave(): void {
    this.view.still = undefined;
    this.view.reeling(false);
  }

  /** One picture. True while the reel has the screen. */
  step(now: number): boolean {
    if (!this.playing) return false;
    if (this.clips?.busy) return true;
    try { return this.draw(now); } catch (e) {
      failed(`a scene in the film, ${this.pieces[this.at]?.moment.kind}`, e);
      return this.without();
    }
  }
  /** The film goes on without the scene that does not work. */
  private without(): boolean {
    this.saved(false);
    const wrong = this.pieces[this.at];
    this.pieces.splice(this.at--, 1);
    // The film starts with the scene after it, or from the beginning.
    if (wrong && this.pieces.length) try {
      this.card = -1;
      if (!this.next()) { this.at = -1; this.next(); }
      return true;
    } catch (e) { failed('the film', e); }
    this.close();
    return false;
  }
  private draw(now: number): boolean {
    // Drawing a file runs ahead of the clock. Time never goes back for that, nor stands: without any between two pictures the lamps are nowhere and all is white.
    const dt = this.last ? Math.min(Math.max((now - this.last) / 1000, 0.002), 0.1) : 1 / 60;
    this.last = now;
    let piece = this.pieces[this.at];
    const old = piece.time(this.u);
    if (this.rests) {
      // It stands still until the file is on its way.
      this.talk?.pause();
    } else if (this.ended) {
      // The next one is still being cut. This one stands, without a sound, until it is there.
      if (this.next()) piece = this.pieces[this.at];
      else if (!this.film?.more) [this.ended, this.card] = [false, 0];
    } else if (this.card < 0) {
      // Slower rather than with too few pictures.
      this.u += this.saving ? Math.min(dt, 1 / 14) : dt;
      if (this.u >= piece.long) {
        this.talk?.over(piece);
        this.clips?.over(piece);
        if (this.saving) {
          this.u = piece.long;
          this.saved(true);
        } else if (this.next()) piece = this.pieces[this.at];
        else if (this.film?.more) [this.ended, this.u] = [true, piece.long];
        else this.card = 0;
      }
    } else this.card += dt;
    const over = this.card >= 0 || this.rests || this.ended;
    const t = piece.time(this.u);
    // Behind the last card everything still breathes.
    const passed = over ? dt * 0.25 : Math.max(0.0005, this.u ? t - old : 0.016);
    const look = this.picture(piece, t, passed, dt, now);
    this.paint(piece, t, look);
    if (!over) this.clips?.seen(piece, this.u, look);
    if (this.card < 0 && !this.rests && !this.ended) this.talk?.at(piece, this.u);
    this.tell();
    if (this.card > LAST_CARD) this.finish();
    return true;
  }
  private picture(piece: Piece, t: number, passed: number, dt: number, now: number, silent = false): ReturnType<Piece['look']> {
    this.clock += passed;
    const { view, sound, subject } = this;
    const { world } = piece;
    for (const e of piece.set(t)) {
      view.effects.event(e, world);
      if (!silent) sound.hear(e);
      if (e.type === 'sound' && ['hit', 'punch', 'thud'].includes(e.name)) this.jolt = 1;
    }
    this.jolt *= Math.exp(-dt * 7);
    const look = piece.look(t);
    const j = this.jolt * 0.05;
    const shaken = (v: [number, number, number], k: number): [number, number, number] => [v[0] + Math.sin(now * 0.061 + k) * j, v[1] + Math.sin(now * 0.083 + k) * j, v[2]];
    view.still = { from: shaken(look.from, 0), to: shaken(look.to, 1), fov: look.fov, film: (world.bloodMoon ? 2.5 : 1.4) * piece.light, out: piece.sailed(t) };
    view.render(seen(world), subject, { yaw: 0, pitch: 0, first: false }, passed, this.clock, world);
    if (!silent) sound.tick(dt, world, subject);
    return look;
  }
  private jolt = 0;

  private paint(piece: Piece, t: number, look: ReturnType<Piece['look']>): void {
    const { pen: c, sheet, u, card } = this;
    const { width: w, height: h } = sheet;
    // On the screen the picture lies under this sheet. A film needs both in one.
    if (this.filming) c.drawImage(this.view.element, 0, 0, w, h);
    else c.clearRect(0, 0, w, h);
    if (card < 0) this.signs(c, piece, t, look, this.filming);
    else endCard(c, card / LAST_CARD);
    if (this.saving) this.share.style.setProperty('--done', String(Math.min(1, u / piece.long)));
    // One less when a scene had to go.
    while (!this.film?.more && this.bar.childElementCount > this.pieces.length) this.bar.lastElementChild!.remove();
    for (const [i, mark] of [...this.bar.children].entries()) (mark as HTMLElement).style.setProperty('--at', String(i < this.at || card >= 0 ? 1 : i > this.at ? 0 : Math.min(1, u / piece.long)));
  }
  /** The names over the heads. `sent`: as they stand in a file. */
  private signs(c: CanvasRenderingContext2D, piece: Piece, t: number, look: ReturnType<Piece['look']>, sent = false): void {
    const { lens, u } = this;
    const { width: w, height: h } = c.canvas;
    lens.aspect = w / h;
    lens.fov = look.fov;
    lens.near = 0.1;
    lens.updateProjectionMatrix();
    lens.position.set(...look.from);
    lens.lookAt(...look.to);
    lens.updateMatrixWorld();
    const alpha = Math.min(1, Math.max(0, (u - 0.2) * 5), Math.max(0, (2.1 - u) * 5));
    if (alpha > 0) {
      const spot = new THREE.Vector3();
      const taken: Parameters<typeof nameSign>[7] = [];
      const at: number[] = [];
      for (const i of piece.named(t)) {
        const { x, y, z, p, seated } = piece.person(i, t);
        // Whoever sat in a barrel while the boat left is the joke, if you know who it is.
        if (p.status === 'ghost' || (p.hiding >= 0 && piece.moment.kind !== 'left')) continue;
        spot.set(x, y + (p.guise === SUNK ? 2.4 : p.role === 'killer' && !masked(p) ? 2.75 : seated ? 1.7 : 1.95), z).project(lens);
        if (spot.z > 1 || Math.abs(spot.x) > 1.05 || Math.abs(spot.y) > 1.1) continue;
        // A third name between two others tells nobody anything.
        if (at.length > 1 && at.some((x) => Math.abs(x - spot.x) < 0.3)) continue;
        at.push(spot.x);
        nameSign(c, !sent || this.bots[i] || this.may(i) ? p.name : '', ((spot.x + 1) / 2) * w, ((1 - spot.y) / 2) * h, Math.min(w, h), alpha, p.role, taken);
      }
    }
  }

  private finish(): void {
    // Round again until somebody has seen enough.
    this.card = -1;
    this.at = -1;
    this.next();
  }

  // --- Sharing ------------------------------------------------------------------------------------------------

  /** Somebody is sending this moment, or it waits for the touch that sends it: it does not run away under their thumb. */
  private get rests(): boolean { return !this.saving && (this.held || this.files.has(this.pieces[this.at])); }

  /** Voices go along with this moment. Only what was heard here to its end, and what the button shows. */
  private get loud(): boolean {
    const piece = this.pieces[this.at];
    return !!piece && !!this.talk && !this.talk.off && this.talk.heard(piece) && !!this.clips?.speaks(piece);
  }
  /** The microphone beside Share: crossed out, waiting to be heard once, or going along. */
  private tell(): void {
    const { talk, mouths } = this;
    if (!talk) return;
    const piece = this.pieces[this.at];
    const how = !piece || !talk.of(piece).length ? '' : talk.off ? 'off' : this.loud ? 'on' : 'wait';
    if (mouths.dataset.how === how) return;
    mouths.dataset.how = how;
    mouths.hidden = !how;
    mouths.ariaLabel = mouths.title = how === 'off' ? 'Without voices' : how === 'on' ? 'With voices' : 'Voices go along once you have heard them';
  }
  /** One touch, and nobody is heard any more, or they are again. */
  private quiet(): void {
    const { talk } = this;
    if (!talk || this.held) return;
    talk.off = !talk.off;
    if (talk.off) talk.pause();
    // One that waits to be sent was made for what the button showed before.
    if (this.files.delete(this.pieces[this.at])) this.say();
    this.tell();
  }
  /** Somebody took their yes back, or left: whatever has a voice or a name of a friend in it goes, and is asked for anew. */
  forgetVoices(): void {
    this.forgot++;
    this.talk?.forget();
    this.clips?.anew();
    this.files.clear();
    if (this.playing) this.say();
  }

  private say(): void {
    const { share, held } = this;
    const waits = this.files.has(this.pieces[this.at]);
    share.disabled = this.whose.disabled = held;
    if (this.mouths) this.mouths.disabled = held;
    this.tell();
    const word = this.late ? 'Saving clip' : waits ? 'Tap to share' : phone() ? 'Send clip' : 'Save clip';
    share.innerHTML = (this.late ? '<i class="ring"></i>' : icon(waits ? 'done' : 'share')) + word;
    share.setAttribute('aria-label', word);
  }

  /** Upright for phones, wide for everything else. */
  private get size(): [number, number] {
    return innerHeight > innerWidth || matchMedia('(hover: none) and (pointer: coarse)').matches ? [720, 1280] : [1280, 720];
  }

  /** Sends the moment on the screen: its film if there is one or soon will be, else its picture. */
  private async give(): Promise<void> {
    const { turn } = this;
    const piece = this.pieces[this.at];
    if (!piece || this.held) return;
    // What the button shows at the touch is what is sent.
    const { loud } = this;
    this.held = true;
    this.talk?.pause();
    this.say();
    const waited = this.files.has(piece);
    const { u, card } = this;
    let sent = false;
    const from = performance.now();
    const ready = this.files.has(piece) || !!this.clips?.ready(piece, loud);
    try {
      const film = this.files.get(piece) ?? this.clips?.ready(piece, loud) ?? (await Promise.race([this.clips?.soon(piece, loud), new Promise<undefined>((done) => setTimeout(done, this.clips ? PATIENCE : 0))]));
      if (turn !== this.turn) return;
      // Whatever was drawn for a film that came too late, they go on from where they were.
      const later = film ?? (await this.again(piece, loud));
      if (turn !== this.turn) return;
      if (later === 'left') return void (sent = true);
      if (!later) [this.u, this.card] = [u, card];
      let file: File | undefined = later;
      while (!file) {
        const was = this.forgot;
        const photo = await this.photo(piece);
        if (turn !== this.turn || !photo) return;
        // Somebody took their yes back while it was packed: once more, without their name.
        if (was === this.forgot) file = photo;
      }
      const { forgot } = this;
      // How it went on this device, for the log. Nothing of what is in it.
      const { why, ...told } = this.clips?.told ?? {};
      const gave = file.type.startsWith('video') ? 'film' : 'picture';
      note('clip', { gave, ready, ms: Math.round(performance.now() - from), kb: Math.round(file.size / 1000), long: piece.long, wide: this.sheet.width, high: this.sheet.height, ...told, ...(gave === 'picture' && { why }) });
      const what = await give(file);
      if (what === 'again') note('clip', { again: true });
      // The window stood open until the next match had begun: that one keeps nothing of this.
      if (turn !== this.turn) return;
      if (what === 'again' && forgot === this.forgot) {
        this.files.set(piece, file);
        this.stay(piece);
      } else this.files.delete(piece);
      sent = waited && what === 'done';
    } finally {
      if (turn === this.turn) {
        this.held = this.late = false;
        this.last = 0;
        this.say();
        // They have looked at this one long enough.
        if (sent) this.onward();
      }
    }
  }

  /** While a moment plays once more, because there is no film of it yet. Told whether it came to its end. */
  private saving?: (whole: boolean) => void;
  /** The film is not there yet, and the sign says so. */
  private late = false;
  private saved(whole: boolean): void {
    const { saving } = this;
    this.saving = undefined;
    saving?.(whole);
  }
  /** Plays it once more for its film, with a sign that says so. Nothing where the browser makes none, 'left' when they went on meanwhile. */
  private async again(piece: Piece, loud: boolean): Promise<File | 'left' | undefined> {
    const { clips, turn } = this;
    if (!clips || (!clips.coming(piece) && !clips.afresh(piece))) return undefined;
    this.late = true;
    this.share.style.setProperty('--done', clips.coming(piece) ? '1' : '0');
    this.say();
    if (!clips.coming(piece)) {
      const whole = await new Promise<boolean>((done) => {
        this.saving = done;
        [this.card, this.u, this.last] = [-1, 0, 0];
        this.open(piece);
      });
      if (turn !== this.turn) return undefined;
      if (!whole) {
        clips.leave();
        return 'left';
      }
      if (!clips.coming(piece)) return undefined;
    }
    return clips.soon(piece, loud);
  }

  /** The best instant of a moment: just after the blow, when everybody flies. */
  private best(piece: Piece): number { return piece.moment.at + 0.12; }
  /** It stands still there while its file waits for one more touch. */
  private stay(piece: Piece): void {
    this.card = -1;
    this.u = 0;
    while (this.u < piece.long && piece.time(this.u) < this.best(piece)) this.u += 1 / 60;
    this.back(piece);
  }
  /** The screen shows `u` seconds into it again, without hearing it all once more. */
  private back(piece: Piece): void {
    this.open(piece);
    piece.set(piece.time(this.u));
    this.view.anew(piece.world);
    this.draw(performance.now());
  }

  /** The best instant as a picture. */
  private async photo(piece: Piece): Promise<File | undefined> {
    const { u, card } = this;
    const t = this.best(piece);
    try {
      this.filming = true;
      this.fit(this.size);
      piece.rewind();
      this.view.still = { ...piece.look(t), film: piece.world.bloodMoon ? 2 : 1.5, out: piece.sailed(t) };
      piece.set(t);
      this.view.anew(piece.world);
      this.view.render(seen(piece.world), piece.moment.who[0], { yaw: 0, pitch: 0, first: false }, 0.016, this.clock, piece.world);
      this.u = 1;
      this.card = -1;
      this.paint(piece, t, piece.look(t));
      stamp(this.pen);
      // Copied right away: the sheet goes back to the screen.
      const copy = Object.assign(document.createElement('canvas'), { width: this.sheet.width, height: this.sheet.height });
      copy.getContext('2d')!.drawImage(this.sheet, 0, 0);
      return still(copy, 'hungry-totem');
    } finally {
      this.filming = false;
      [this.u, this.card] = [u, card];
      this.fit();
      this.back(piece);
    }
  }
}
export { ADDRESS };
