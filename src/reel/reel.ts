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
import { cut, type Piece } from './cut';
import { around } from './sight';
import { Track, choose, calmly, rolesOf, type Moment } from './moments';
import { ADDRESS, endCard, nameSign, signsReady, stamp } from './signs';
import { give, record, sends, still, videoType, type Recording } from './share';
import { failed } from './spared';
import type { Tape } from './tape';
import './reel.css';

const LAST_CARD = 1.6;
/** Which reel: the one everybody sees, or your own. */
type Whose = 'all' | 'mine';

const button = (name: Parameters<typeof icon>[0], label: string, words = '') => {
  const b = Object.assign(document.createElement('button'), { className: words ? 'btn' : 'btn round', innerHTML: icon(name) + words });
  b.setAttribute('aria-label', label);
  b.title = words ? '' : label;
  return b;
};

/** Lets the page breathe whenever a few milliseconds of work are done. */
function slices(alive: () => boolean): () => Promise<void> {
  let from = performance.now();
  return async () => {
    if (performance.now() - from < 6) return;
    await breathe();
    // Nobody waits for it any more: it stops right here, and is forgotten.
    if (!alive()) return new Promise(() => undefined);
    from = performance.now();
  };
}

/** The Clown keeps the face he had borrowed, as they all saw it. The sign over it says who he is. */
const seen = (world: World): World => ({ ...world, players: world.players.map((p) => (p.role === 'killer' && masked(p) ? { ...p, role: 'survivor' as const, look: p.guise!, name: '', lantern: true, load: 1 } : p)) });

export class Reel {
  /** Milliseconds to look through the match, and to cut the film. */
  readonly took = [0, 0];
  private box = Object.assign(document.createElement('div'), { id: 'reel', hidden: true });
  private sheet = document.createElement('canvas');
  private pen = this.sheet.getContext('2d')!;
  private skip = button('close', 'Close');
  private whose = button('body', 'Only you', 'You');
  private share = button('share', 'Share', 'Share');
  private bar = Object.assign(document.createElement('i'), { className: 'bar' });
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
  private recording?: Recording;
  private tap?: { stream: MediaStream; end(): void };
  private file?: File;
  private filming = false;
  playing = false;

  constructor(private view: View, private sound: Sound, private tape: Tape) {
    const row = Object.assign(document.createElement('div'), { className: 'row' });
    row.append(this.whose, this.share);
    this.box.append(this.sheet, this.skip, row, this.bar);
    document.body.append(this.box);
    this.skip.onclick = () => this.close();
    this.whose.onclick = () => void this.play(this.kind === 'all' ? 'mine' : 'all');
    this.share.onclick = () => void this.give();
    addEventListener('keydown', (e) => { if (this.playing && e.key === 'Escape') this.close(); });
    addEventListener('resize', () => { if (this.playing && !this.filming) this.fit(); });
  }

  /** Looks through the match, a few milliseconds at a time. True when there is something to show. */
  async find(): Promise<boolean> {
    const start = performance.now();
    const track = await Track.from(this.tape, this.slices());
    this.took[0] = performance.now() - start;
    const all = await calmly(track, this.slices());
    this.roles = rolesOf(track);
    this.found = { all: choose(all, 4), mine: choose(all, 4, this.tape.me) };
    // A weak machine shows the best three of them.
    if (quality.now.pixels < 1) for (const k of ['all', 'mine'] as const) while (this.found[k].length > 3) this.found[k].splice(this.found[k].indexOf([...this.found[k]].sort((a, b) => a.score - b.score)[0]), 1);
    this.cuts.clear();
    if (this.found.all.length < 2) return false;
    const film = await this.edit('all', innerHeight > innerWidth);
    this.took[1] = performance.now() - start - this.took[0];
    return film.length > 0;
  }
  /** Cutting takes about a second, so it is done while the results are read. */
  private edit(kind: Whose, tall: boolean): Promise<Piece[]> {
    const key = `${kind} ${tall}`;
    let ready = this.cuts.get(key);
    if (!ready) this.cuts.set(key, (ready = cut(this.tape, this.found[kind], this.roles, tall, around(this.view.touchables.solid), this.slices())));
    return ready;
  }
  private cuts = new Map<string, Promise<Piece[]>>();
  private life = 0;
  private slices(): () => Promise<void> {
    const { life } = this;
    return slices(() => life === this.life);
  }

  /** The next match begins, or everybody goes home: nothing of the old film stays, and whatever is still being cut stops. */
  forget(): void {
    this.close();
    this.life++;
    this.cuts.clear();
    this.found = { all: [], mine: [] };
    this.roles = [];
    this.sheet.width = this.sheet.height = 1;
  }
  get plan(): Record<Whose, Moment[]> {
    return this.found;
  }

  async play(kind: Whose = 'all', size?: [number, number]): Promise<boolean> {
    const turn = ++this.turn;
    this.stopFilm();
    this.kind = kind;
    const tall = size ? size[1] > size[0] : innerHeight > innerWidth;
    const [pieces] = await Promise.all([this.edit(kind, tall), signsReady()]);
    if (turn !== this.turn || !pieces.length) return false;
    this.pieces = pieces;
    this.box.hidden = false;
    this.view.reeling(true);
    document.body.classList.add('reeling');
    this.fit(size);
    this.whose.hidden = this.found.mine.length < 2;
    this.whose.innerHTML = icon(kind === 'all' ? 'body' : 'people') + (kind === 'all' ? 'You' : 'All');
    this.whose.setAttribute('aria-label', (this.whose.title = kind === 'all' ? 'Only you' : 'Everybody'));
    this.say();
    this.at = -1;
    this.card = -1;
    this.last = 0;
    this.playing = true;
    this.next();
    return true;
  }

  close(): void {
    this.turn++;
    if (!this.playing) return;
    this.stopFilm();
    this.playing = false;
    this.pieces = [];
    this.file = undefined;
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
    this.open(piece);
    return true;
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
    try { return this.draw(now); } catch (e) {
      failed(`a scene in the film, ${this.pieces[this.at]?.moment.kind}`, e);
      return this.without();
    }
  }
  /** The film goes on without the scene that does not work. */
  private without(): boolean {
    const wrong = this.pieces[this.at];
    this.pieces.splice(this.at--, 1);
    // The film starts with the scene after it, or from the beginning.
    if (wrong && this.pieces.length && !this.filming) try {
      this.card = -1;
      if (!this.next()) { this.at = -1; this.next(); }
      return true;
    } catch (e) { failed('the film', e); }
    this.close();
    return false;
  }
  private draw(now: number): boolean {
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / 60;
    if (this.last) this.pace += (Math.min(now - this.last, 200) - this.pace) * 0.1;
    this.last = now;
    let piece = this.pieces[this.at];
    const old = piece.time(this.u);
    if (this.card < 0) {
      this.u += dt;
      if (this.u >= piece.long) {
        if (this.next()) piece = this.pieces[this.at];
        else this.card = 0;
      }
    } else this.card += dt;
    const over = this.card >= 0;
    const t = piece.time(this.u);
    // Behind the last card everything still breathes.
    const passed = over ? dt * 0.25 : Math.max(0.0005, this.u ? t - old : 0.016);
    const look = this.picture(piece, t, passed, dt, now);
    this.paint(piece, t, look);
    if (this.card > LAST_CARD) this.finish();
    return true;
  }
  private picture(piece: Piece, t: number, passed: number, dt: number, now: number): ReturnType<Piece['look']> {
    this.clock += passed;
    const { view, sound, subject } = this;
    const { world } = piece;
    for (const e of piece.set(t)) {
      view.effects.event(e, world);
      sound.hear(e);
      if (e.type === 'sound' && ['hit', 'punch', 'thud'].includes(e.name)) this.jolt = 1;
    }
    this.jolt *= Math.exp(-dt * 7);
    const look = piece.look(t);
    const j = this.jolt * 0.05;
    const shaken = (v: [number, number, number], k: number): [number, number, number] => [v[0] + Math.sin(now * 0.061 + k) * j, v[1] + Math.sin(now * 0.083 + k) * j, v[2]];
    view.still = { from: shaken(look.from, 0), to: shaken(look.to, 1), fov: look.fov, film: (world.bloodMoon ? 2.5 : 1.4) * piece.light, out: piece.sailed(t) };
    view.render(seen(world), subject, { yaw: 0, pitch: 0, first: false }, passed, this.clock, world);
    sound.tick(dt, world, subject);
    return look;
  }
  private jolt = 0;
  /** Milliseconds from one picture to the next, of late. */
  private pace = 16;

  private paint(piece: Piece, t: number, look: ReturnType<Piece['look']>): void {
    const { pen: c, sheet, lens, u, card } = this;
    const { width: w, height: h } = sheet;
    // On the screen the picture lies under this sheet. A film needs both in one.
    if (this.filming) c.drawImage(this.view.element, 0, 0, w, h);
    else c.clearRect(0, 0, w, h);
    lens.aspect = w / h;
    lens.fov = look.fov;
    lens.near = 0.1;
    lens.updateProjectionMatrix();
    lens.position.set(...look.from);
    lens.lookAt(...look.to);
    lens.updateMatrixWorld();
    const alpha = Math.min(1, Math.max(0, (u - 0.2) * 5), Math.max(0, (2.1 - u) * 5));
    if (alpha > 0 && card < 0) {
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
        nameSign(c, p.name, ((spot.x + 1) / 2) * w, ((1 - spot.y) / 2) * h, Math.min(w, h), alpha, p.role, taken);
      }
    }
    if (card >= 0) endCard(c, card / LAST_CARD);
    const all = this.pieces.reduce((n, p) => n + p.long, LAST_CARD);
    const done = this.pieces.slice(0, this.at).reduce((n, p) => n + p.long, 0) + Math.min(u, piece.long) + Math.max(0, card);
    this.bar.style.setProperty('--at', String(Math.min(1, done / all)));
  }

  private finish(): void {
    if (this.recording) void this.wrap();
    // Round again until somebody has seen enough.
    this.card = -1;
    this.at = -1;
    this.next();
  }

  // --- Sharing ------------------------------------------------------------------------------------------------

  private say(): void {
    const { share, file, filming } = this;
    share.disabled = filming;
    const words = filming ? 'Filming' : file && sends(file) ? 'Send' : 'Share';
    share.innerHTML = icon(file ? 'done' : 'share') + words;
    share.setAttribute('aria-label', words);
    this.whose.disabled = filming;
  }

  /** Upright for phones, wide for everything else. Smaller where it would stutter. */
  private get size(): [number, number] {
    const [a, b] = quality.now.pixels < 1 || this.pace > 30 ? [960, 540] : [1280, 720];
    return innerHeight > innerWidth || matchMedia('(hover: none) and (pointer: coarse)').matches ? [b, a] : [a, b];
  }

  /** Draws it all once more and records it. Without a recorder there is a picture instead. */
  private async give(sized?: [number, number]): Promise<void> {
    const size = sized ?? this.size;
    if (this.file) return void give(this.file);
    // Below some ten pictures a second a film would only stutter.
    if (!videoType() || (this.pace > 100 && !sized)) {
      const best = [...this.pieces].sort((a, b) => b.clean * 2 + b.moment.score - a.clean * 2 - a.moment.score)[0];
      // Just after the blow, when everybody flies.
      const t = best.moment.at + 0.12;
      this.filming = true;
      this.fit(size);
      this.at = this.pieces.indexOf(best);
      best.rewind();
      this.view.still = { ...best.look(t), film: best.world.bloodMoon ? 2 : 1.5 };
      best.set(t);
      this.view.anew(best.world);
      this.view.render(seen(best.world), best.moment.who[0], { yaw: 0, pitch: 0, first: false }, 0.016, this.clock, best.world);
      this.u = 1;
      this.paint(best, t, best.look(t));
      stamp(this.pen);
      const file = await still(this.sheet, 'hungry-totem');
      this.filming = false;
      this.fit();
      if (file) await give(file);
      return;
    }
    this.filming = true;
    this.say();
    const started = await this.play(this.kind, size);
    if (!started) return;
    this.filming = true;
    this.say();
    // Not a blank sheet for the first picture: that is the one a chat shows.
    this.step(performance.now());
    this.tap = this.sound.tap();
    this.recording = record(this.sheet, this.tap?.stream, 'hungry-totem');
  }

  /** The film is finished. */
  private async wrap(): Promise<void> {
    const { recording, turn } = this;
    this.recording = undefined;
    const file = await recording!.end();
    this.tap?.end();
    this.tap = undefined;
    if (turn !== this.turn) return;
    this.filming = false;
    this.fit();
    this.file = file;
    this.say();
    // A phone asks for a second touch before it lets anything be sent. A computer just saves it.
    if (file && !sends(file)) void give(file);
  }

  private stopFilm(): void {
    this.recording?.drop();
    this.recording = undefined;
    this.tap?.end();
    this.tap = undefined;
    this.filming = false;
    this.file = undefined;
  }
}
export { ADDRESS };
