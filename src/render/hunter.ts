/**
 * What only the killer sees: whom he hears while he stands still (echo.ts), what his trick does, how to get up again,
 * and what his blow did. Everything comes from what his browser knows anyway. The rules are in sim/prowl.ts.
 */
import { swallowing } from '../sim/meal';
import { runs } from '../sim/move';
import * as THREE from 'three';
import './hunter.css';
import { LEAVES } from './leaves';
import { face, hasIcon, icon, pic } from '../hud-icons';
import { isPart, type GameEvent, type KillerLook, type Player, type World, type SoundName } from '../sim/game';
import { clamp, dist, landHeight, storey } from '../sim/island';
import { LOUD, treads } from '../sim/noise';
import { nooseOf } from '../sim/noose';
import { mainOffer } from '../sim/offer';
import { anger, carries, upon, waking } from '../sim/prowl';
import { findPart } from '../sim/duel';
import { waitsBy } from '../duel';
import { did, knows } from '../known';
import type { Deed } from '../settings';
import { capFor } from '../who';
import { lush, masked } from '../sim/gimmick';
import { ARMED, MOVED, OPENS, STANDS } from '../sim/bored';
import { Echoes, Kind } from './echo';
import { fade } from '../fade';
import { mark } from '../still';
import type { Glow } from './post';

/** Seconds of standing still before he hears anything. */
const HUSH = 0.55;
const LAMP = new THREE.Color('#ffb25e');
/** What caught them. */
const TOOL: Record<KillerLook, string> = { fisherman: 'hook', clown: 'gift', hermit: 'snare', junkman: 'take' };

/** The first time as the killer, once ever: this many seconds of one friend's steps alone show what hearing looks like, and "Stand still" says how. */
const EXAMPLE = 8;
/** Enough of it for whoever walked all the while by the fire. */
const GLIMPSE = 3;
/** What he has seen of it is kept under this name. Not 'listen': who learned the figures of before has not seen the mist. */
const MIST = 'mist';
/** Seconds without a step until somebody else is the example. */
const QUIET = 1.6;
/** And at least so many with the same one. */
const STAYS = 2.5;
/** By the fire he sees it after this long even if he never stands, so that no first match goes without. */
const ANYWAY = 6;
/** Noises that carry this many metres are seen as well (sim/noise.ts), but for his own roar. */
const BANG = 40;

interface Heard { off: THREE.Vector3; shown: number; foot: number; way: { x: number; z: number }; x: number; z: number; /** The floor of an upstairs, if they are on one. */ up?: number; walked: number; voiceIn: number }

/** Lanterns of the others, seen by him: the mist carries them far, and they shiver when he is close. */
export function preyLamps(world: World, me: number, at: (i: number) => { x: number; y: number; z: number } | undefined, cam: { x: number; z: number }, time: number): Glow[] {
  const k = world.players[me];
  if (k?.role !== 'killer') return [];
  return world.players.filter((p) => p !== k && p.lantern && p.status === 'up' && p.hiding < 0).map((p) => ({ p, d: Math.hypot(p.x - cam.x, p.z - cam.z), h: at(p.id) }))
    .filter(({ d, h }) => h && d < 70).sort((a, b) => a.d - b.d).slice(0, 4).map(({ p, d, h }) => {
      const fear = clamp(1 - (d - 5) / 14, 0, 1);
      const shiver = 1 - fear * (0.35 + 0.35 * Math.sin(time * 19 + p.id * 2) * Math.sin(time * 7.7 + p.id));
      return { x: h!.x, y: Math.max(h!.y, p.y + 0.5) + 0.12, z: h!.z, color: LAMP, tight: 0.6, power: 0.0095 * Math.min(1, (70 - d) / 25) * Math.min(1, 0.2 + d / 9) * shiver };
    });
}

/** Something else stands there to be read. */
const talked = () => ['state', 'news'].some((id) => document.getElementById(id)!.innerHTML !== '') || !document.getElementById('tip')!.hidden || document.getElementById('hud')!.classList.contains('telling');

export class Hunter {
  private box = document.createElement('div');
  private echoes?: Echoes;
  private folk: Heard[] = [];
  /** He stands still long enough: he hears. The ears of audio.ts follow it. */
  hears = false;
  private example = -1;
  private exampleFor = 0;
  private still = 0;
  private level = 0;
  private hp: number[] = [];
  private cache = new Map<string, string>();
  private lonely = 0;
  private busy = false;
  private slashUntil = 0;
  private snared: number[] = [];
  private lay = 0;

  constructor(private eye: { above: THREE.Scene; camera: THREE.PerspectiveCamera; talkers: ReadonlySet<number>; readonly depth?: THREE.Texture | null }, private touch: boolean) {
    this.box.id = 'prowl';
    this.box.hidden = true;
    this.box.innerHTML = '<div class="dark"></div><div class="sulk"></div><div class="rage"></div><div class="veil"></div>' + LEAVES + '<div class="ears"></div><div class="slash"><svg viewBox="0 0 300 200" aria-hidden="true"><path d="M20 30C110 60 200 110 285 180 190 130 100 80 20 30z"/><path d="M60 8C140 40 220 85 296 140 215 100 130 55 60 8z"/><path d="M5 62C80 92 160 135 235 194 150 155 75 110 5 62z"/></svg></div><div class="prey"></div><div class="hush">Stand still to hear footsteps</div><div class="tell"></div>';
    document.getElementById('hud')!.append(this.box);
  }

  begin(world: World, me: number): void {
    this.box.hidden = world.players[me]?.role !== 'killer';
    this.hp = [];
    this.snared = [];
    this.lay = 0;
    this.rage = anger(world);
    this.angry = this.calm = 0;
    this.still = this.level = this.lonely = this.slashUntil = 0;
    this.hears = false;
    this.example = -1;
    this.exampleFor = this.trodden = this.chosen = this.told = this.waited = 0;
    this.folk = [];
    this.echoes ??= new Echoes(this.eye.depth);
    this.echoes.clear();
    if (!this.echoes.mesh.parent) this.eye.above.add(this.echoes.mesh);
    for (const n of ['prey', 'tell']) this.set(n, '');
  }

  private set(name: string, html: string): void {
    if (this.cache.get(name) === html) return;
    this.cache.set(name, html);
    this.box.querySelector(`.${name}`)!.innerHTML = html;
  }

  private part(name: string): HTMLElement {
    return this.box.querySelector(`.${name}`)!;
  }

  /** `deaf` when no sound card runs: then he sees the feet all the same. */
  update(world: World, me: number, dt: number, time: number, deaf = false): void {
    const k = world.players[me];
    if (this.box.hidden || !k) { this.hears = false; return; }
    if (world.phase !== 'play') {
      this.hears = false;
      if (world.phase === 'over') this.echoes?.clear();
      return;
    }
    this.now = time;
    this.look = world.killerLook;
    const awake = !waking(world);
    this.still = k.status === 'up' && k.speed < 0.4 && k.limp <= 0 && k.windup <= 0 ? this.still + dt : 0;
    this.waited += !awake && !knows(MIST) ? dt : 0;
    const listening = this.still > (awake ? HUSH : 0.1) || (!awake && !knows(MIST) && this.waited > ANYWAY && k.status === 'up');
    this.hears = listening;
    this.level += ((listening ? 1 : 0) - this.level) * (1 - Math.exp(-(listening ? 4 : 7) * dt));
    // The night goes quiet from the moment he stops: that is all that says he listens.
    fade(this.part('ears'), (0.3 * clamp(this.still / HUSH, 0, 1) + 0.7 * this.level) * (awake ? 0.6 : 0.25));
    fade(this.part('rage'), anger(world) * 0.7 + (k.limp > 0 ? 0.3 : 0));
    mark(this.box, 'guise', masked(k) ? 'face' : k.guise === 99 ? 'plants' : k.guise === 98 ? 'sea' : world.killerLook === 'hermit' && k.status === 'up' && lush(k) ? 'near' : '');
    this.buried(k, dt, time);
    this.listen(world, k, dt, time, awake, deaf);
    this.blow(world, k, time);
    this.found = world.duel && findPart(world, k, this.found);
    this.tell(world, k, dt, awake);
    this.lesson(k, dt, awake, !!world.lesson || upon(world, k)); // A chapter says it itself.
  }

  private sulk = 0;
  /** The totem is fed up with him: the edge darkens in its slow breath. Then black, while he is below, and earth in his eyes until he can strike. */
  private buried(k: Player, dt: number, time: number): void {
    const [bored, t] = [k.bored ?? 0, k.under ?? 0];
    this.sulk += (bored - this.sulk) * (1 - Math.exp(-(bored > this.sulk ? 5 : 8) * dt));
    const soil = t <= 0 ? 0 : t < MOVED ? 0.6 + 0.4 * (t / MOVED) : t < OPENS ? 1 : t < STANDS ? 0.6 : (0.6 * (ARMED - t)) / (ARMED - STANDS);
    const breath = this.sulk * (0.86 + 0.14 * Math.sin(time * 3.4));
    fade(this.part('sulk'), Math.max(breath, soil * 0.9));
    fade(this.part('dark'), t <= 0 ? 0 : clamp(t < OPENS - 0.1 ? (t - 0.93) / 0.14 : 1 - (t - OPENS + 0.1) / 0.45, 0, 1));
  }

  /** A step he hears, at the moment he hears it (audio/foley.ts), or one that he would hear with the sound on. */
  trod(i: number, run: number): void {
    const h = this.folk[i];
    if (!h || h.shown < 0.05) return;
    h.foot = -h.foot;
    if (i === this.example) this.trodden = this.now;
    // Prints for every step, and mist: a trail to read, nobody to watch.
    this.echoes?.add(Kind.step, this.where(h), this.now, h.shown, run > 0.45 ? 1 : 0, h.foot, h.way);
  }

  private spot = new THREE.Vector3();
  private where(h: Heard): THREE.Vector3 {
    const [x, z] = [h.x + h.off.x, h.z + h.off.z];
    return this.spot.set(x, h.up ?? Math.max(0, landHeight(x, z)), z);
  }

  private listen(world: World, k: Player, dt: number, time: number, awake: boolean, deaf: boolean): void {
    const { camera, talkers } = this.eye;
    const reach = (q: Player) => carries(world, q) * (awake ? 1 : 4.5); // By the fire he hears all who walk, so he can choose a way to go.
    // The very first time, one friend alone: that is what steps look like. Best a friend he can see beside the mist, the nearest.
    const teach = !knows(MIST);
    if (teach && this.hears) {
      const look = camera.getWorldDirection(this.spot).setY(0).normalize().clone();
      const front = (q: Player) => ((q.x - k.x) * look.x + (q.z - k.z) * look.z) / (dist(k, q) + 0.01);
      const shown = (q?: Player, least = 0.8) => !!q && front(q) > least;
      const rank = (q: Player) => (shown(q) ? dist(k, q) - 999 : -front(q));
      const best = world.players.map((q, i) => ({ q, i })).filter(({ q }) => q !== k && q.speed > 0.5 && treads(q) && dist(k, q) > 4 && dist(k, q) < reach(q)).sort((a, b) => rank(a.q) - rank(b.q))[0];
      const now = world.players[this.example];
      if (!now || time - this.trodden > QUIET || (best && shown(best.q) && !shown(now, 0.65) && time - this.chosen > STAYS)) {
        this.example = best?.i ?? -1;
        this.trodden = this.chosen = time;
      } else if ((this.folk[this.example]?.shown ?? 0) > 0.15) this.exampleFor += dt * (shown(now, 0.65) ? 1 : 0.5); // Beside the picture it teaches less.
      if (this.exampleFor >= (awake ? GLIMPSE : EXAMPLE)) did(MIST, true);
    }
    this.echoes?.begin(time);
    world.players.forEach((q, i) => {
      const h = (this.folk[i] ??= { off: new THREE.Vector3(), shown: 0, foot: 1, way: { x: 0, z: 1 }, x: q.x, z: q.z, walked: 0, voiceIn: 0 });
      const d = dist(k, q);
      const far = !treads(q) || (teach && i !== this.example) ? 0 : reach(q);
      const near = far > 0 ? clamp(1 - d / far, 0, 1) : 0;
      // Right in front of him he needs no ears.
      const want = near > 0 && d > 3 ? this.level * (world.lesson && !world.lesson.free ? 1 : 0.3 + 0.7 * near) : 0; // Plain to see while he learns it.
      if (h.shown < 0.02 && want > 0.02) {
        // Anew each time: about there, no closer than an eighth of the way.
        const a = Math.random() * 6.283;
        h.off.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(d * 0.12);
      }
      h.shown += (want - h.shown) * (1 - Math.exp(-5 * dt));
      const [dx, dz] = [q.x - h.x, q.z - h.z];
      const moved = Math.hypot(dx, dz);
      Object.assign(h, { x: q.x, z: q.z, up: q.y - landHeight(q.x, q.z) > 2 && storey(q) ? q.y : undefined });
      if (h.shown < 0.015 || !treads(q)) return;
      if (moved > 0.005 && moved < 3) h.way = { x: dx / moved, z: dz / moved };
      if (deaf && (h.walked += moved < 3 ? moved : 0) > 0.3 + 0.165 * clamp(q.speed, 1.5, 8)) { h.walked = 0; this.trod(i, runs(q) ? 1 : 0); }
      h.voiceIn -= dt;
      if (talkers.has(i) && h.voiceIn <= 0) { h.voiceIn = 0.55; this.echoes?.add(Kind.voice, this.where(h), time, h.shown); }
    });
    this.echoes?.end(time, camera, this.level);
  }

  /** His blow lands: a claw across the picture, the face, and what is left of them. */
  private blow(world: World, k: Player, time: number): void {
    world.players.forEach((q, i) => {
      const was = this.hp[i];
      this.hp[i] = q.hp;
      if (was === undefined || q === k || q.hp >= was || dist(q, k) > 12) return;
      this.slashUntil = time + 2.2;
      // The lesson of the Junkman: not his claw did it but their own hand, on the part that he was.
      const part = world.lesson?.step === 'lure' && world.items.find(isPart);
      const why = part ? `<b class="what">${pic('take')}</b><b class="what">${pic(part.kind)}</b>` : '';
      this.set('prey', `<div class="${q.hp <= 0 ? 'done' : ''}">${icon(face(q.look))}${why}<span>${[0, 1, 2].map((n) => `<i class="${n === q.hp ? 'torn' : ''}">${icon(n < q.hp ? 'heart' : 'no heart')}</i>`).join('')}</span></div>`);
      if (part) return void (this.slashUntil = time + 3);
      const cut = this.part('slash');
      cut.classList.remove('on');
      void cut.offsetWidth;
      cut.classList.add('on');
    });
    // Somebody stepped into his snare, however far away.
    world.players.forEach((q, i) => {
      if (q.snared > (this.snared[i] ?? 0) + 1 && q !== k && !nooseOf(world, q)) this.caught(q, time);
      this.snared[i] = q.snared;
    });
    // What knocked him over.
    if (k.limp > 0.4 && this.lay <= 0) {
      const near = [...world.items.filter((i) => i.holder === -1 && !(i.lost > 0)), ...world.props].filter((o) => dist(o, k) < 3 && Math.abs(o.y - k.y) < 3).sort((a, b) => dist(a, k) - dist(b, k))[0];
      if (near && hasIcon(near.kind)) {
        this.set('prey', `<div><b class="what">${pic(near.kind)}</b></div>`);
        this.slashUntil = time + 1.6;
      }
    }
    this.lay = k.limp;
    if (time > this.slashUntil) this.set('prey', '');
  }

  private caught(q: Player, time: number): void {
    this.set('prey', `<div>${icon(face(q.look))}<b class="what">${pic(TOOL[this.look])}</b></div>`);
    this.slashUntil = time + 2.6;
  }

  /** Chains, gates, wrecks: a warm breath of mist about where it was, as far as the noise carries. */
  private bang(e: { name: SoundName; x: number; z: number }, world: World): void {
    const far = e.name === 'roar' ? 0 : LOUD[e.name] ?? 0;
    const k = world.players.find((p) => p.role === 'killer');
    if (!this.hears || !k || far < BANG) return;
    const d = dist(k, e);
    if (d < 3 || d > far) return;
    const a = Math.random() * 6.283;
    const [x, z] = [e.x + Math.cos(a) * d * 0.12, e.z + Math.sin(a) * d * 0.12];
    this.echoes?.add(Kind.bang, this.spot.set(x, Math.max(0, landHeight(x, z)), z), this.now, 1 - d / far);
  }

  /** The clown's present went off: only that somebody opened it is heard, so whoever lies beside it. */
  event(e: GameEvent, world: World): void {
    if (e.type !== 'sound' || this.box.hidden) return;
    this.bang(e, world);
    if (e.name !== 'honk') return;
    const q = world.players.filter((o) => o.role !== 'killer' && dist(o, e) < 3).sort((a, b) => dist(a, e) - dist(b, e))[0];
    if (q) this.caught(q, this.now);
  }
  private now = 0;
  private look: KillerLook = 'fisherman';

  /** The one thing he has to be told: by the fire, while the first steps show. If missed then, it waits until nobody is near. */
  private lesson(k: Player, dt: number, awake: boolean, near: boolean): void {
    // Not before he has walked: until then the screen shows how (hud.ts).
    // The demonstration can finish behind Walk and Look. Seeing mist alone doesn't teach how to listen again.
    const free = !knows('footstep hint') && !document.getElementById('hud')!.classList.contains('starting') && k.status === 'up' && k.limp <= 0 && !near && !this.busy && !this.cache.get('tell');
    const on = free && (!awake || (this.lonely > 3 && this.still <= 0.05));
    if (on && (this.told += dt) >= 5) did('footstep hint', true);
    const [el, word] = [this.part('hush'), String(on)];
    if (el.dataset.word !== word) el.dataset.word = word;
  }
  private told = 0;
  private trodden = 0;
  private chosen = 0;
  private waited = 0;

  private rage = 0;
  /** Seconds it still has to be read, until when it is worth saying, and how long nothing else has been said. */
  private angry = 0;
  private angryUntil = 0;
  private calm = 0;
  /** In a duel: where he knows the part to lie, by the same rule as the host's (vigil.ts). */
  private found?: { x: number; z: number };
  /** One picture at a time, by what he needs most. Hardly any words. */
  private tell(world: World, k: Player, dt: number, awake: boolean): void {
    const prey = world.players.filter((q) => q !== k && q.status === 'up' && q.hiding < 0).sort((a, b) => dist(a, k) - dist(b, k))[0];
    this.lonely = awake && (!prey || dist(prey, k) > 24) && k.status === 'up' ? this.lonely + dt : 0;
    // A key to press comes before a lesson. It shows at every bush, empty or not, so this tells nothing.
    this.busy = !knows('footstep hint') && !!mainOffer(world, k);
    const cap = (key: Deed) => (this.touch ? '' : capFor(key));
    let html = '';
    // The sign stays until the ground has him: that is why.
    if (k.bored > 0.04 || (k.under > 0 && k.under < MOVED && !swallowing(world))) {
      const kind = waitsBy(world, k, this.found);
      html = `<div class="cross">${icon('angry totem')}<b class="not">${pic(kind)}</b><span>Leave the ${kind}.</span></div>`;
    }
    else if (k.under > 0) html = '';
    else if (k.limp > 0.25 && k.status === 'up' && !this.touch) html = `<div class="up">${cap('Space')}${pic('jump')}</div>`;
    // The boat is a part nearer to leaving, or the moon is red: his edge has just grown redder, and this is why.
    const rage = anger(world);
    if (rage > this.rage + 0.01) [this.angry, this.angryUntil] = [5, this.now + 25];
    this.rage = rage;
    // One line at a time: it waits for the news and the totem, and for a while only.
    this.calm = talked() ? 0 : this.calm + dt;
    if (!html && this.angry > 0 && this.now < this.angryUntil && this.calm > 0.7 && k.status === 'up' && !k.under) {
      this.angry -= dt;
      html = `<div class="angry"><b>${pic(world.bloodMoon ? 'moon' : 'boat')}</b><span>Angry. You run faster.</span></div>`;
    }
    this.set('tell', html);
    // The ring round the boat: what is left of the warning.
    this.part('tell').style.setProperty('--left', (k.under > 0 ? 0 : 1 - (k.bored ?? 0)).toFixed(3));
  }
}
