/**
 * What only the killer sees: whom he hears while he stands still (echo.ts), what his trick does, how to get up again,
 * and what his blow did. Everything comes from what his browser knows anyway. The rules are in sim/prowl.ts.
 */
import { runs } from '../sim/move';
import * as THREE from 'three';
import './hunter.css';
import { LEAVES } from './leaves';
import { face, hasIcon, icon } from '../hud-icons';
import { type GameEvent, type KillerLook, type Player, type World } from '../sim/game';
import { clamp, dist, landHeight } from '../sim/island';
import { treads } from '../sim/noise';
import { mainOffer } from '../sim/offer';
import { anger, carries, upon, waking } from '../sim/prowl';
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
const TOOL: Record<KillerLook, string> = { fisherman: 'hook', clown: 'gift', hermit: 'snare' };

/** For this long the first time, one friend's steps alone show him what hearing looks like. */
const EXAMPLE = 8;
/** Seconds between two shapes of the same person. */
const APART = 0.42;

interface Heard { off: THREE.Vector3; shown: number; foot: number; way: number; x: number; z: number; walked: number; voiceIn: number; stoodAt: number }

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

export class Hunter {
  private box = document.createElement('div');
  private echoes = new Echoes();
  private folk: Heard[] = [];
  /** He stands still long enough: he hears. The ears of audio.ts follow it. */
  hears = false;
  private example = -1;
  private exampleFor = 0;
  private spell = 0;
  private still = 0;
  private level = 0;
  private hp: number[] = [];
  private cache = new Map<string, string>();
  private lonely = 0;
  private busy = false;
  private slashUntil = 0;
  private snared: number[] = [];
  private lay = 0;

  constructor(private eye: { above: THREE.Scene; camera: THREE.PerspectiveCamera; talkers: ReadonlySet<number> }, private touch: boolean) {
    this.box.id = 'prowl';
    this.box.hidden = true;
    this.box.innerHTML = '<div class="dark"></div><div class="sulk"></div><div class="rage"></div><div class="veil"></div>' + LEAVES + '<div class="ears"></div><div class="slash"><svg viewBox="0 0 300 200" aria-hidden="true"><path d="M20 30C110 60 200 110 285 180 190 130 100 80 20 30z"/><path d="M60 8C140 40 220 85 296 140 215 100 130 55 60 8z"/><path d="M5 62C80 92 160 135 235 194 150 155 75 110 5 62z"/></svg></div><div class="prey"></div><div class="hark"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29"/><circle class="on" cx="32" cy="32" r="29" pathLength="100"/></svg>' + icon('ear') + '<svg class="cut" viewBox="0 0 64 64" aria-hidden="true"><path d="M13 51 51 13"/></svg><span>Stand still</span></div><div class="tell"></div>';
    document.getElementById('hud')!.append(this.box);
  }

  begin(world: World, me: number): void {
    this.box.hidden = world.players[me]?.role !== 'killer';
    this.hp = [];
    this.snared = [];
    this.lay = 0;
    this.still = this.level = this.lonely = this.slashUntil = 0;
    this.hears = false;
    this.example = -1;
    this.exampleFor = this.spell = 0;
    this.folk = [];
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
      if (world.phase === 'over') this.echoes.clear();
      return;
    }
    this.now = time;
    this.look = world.killerLook;
    const awake = !waking(world);
    this.still = k.status === 'up' && k.speed < 0.4 && k.limp <= 0 && k.windup <= 0 ? this.still + dt : 0;
    const listening = this.still > (awake ? HUSH : 0.1);
    this.hears = listening;
    this.level += ((listening ? 1 : 0) - this.level) * (1 - Math.exp(-(listening ? 4 : 7) * dt));
    fade(this.part('ears'), this.level * (awake ? 0.6 : 0.25));
    fade(this.part('rage'), anger(world) * 0.7 + (k.limp > 0 ? 0.3 : 0));
    mark(this.box, 'guise', masked(k) ? 'face' : k.guise === 99 ? 'plants' : k.guise === 98 ? 'sea' : world.killerLook === 'hermit' && k.status === 'up' && lush(k) ? 'near' : '');
    this.buried(k, dt, time);
    this.listen(world, k, dt, time, awake, deaf);
    this.blow(world, k, time);
    this.tell(world, k, dt, awake);
    this.hark(k, awake, upon(world, k));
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
    const fast = run > 0.45 ? 1 : 0;
    // The shape stays where the foot fell and fades: a trail to read, nobody to watch. One at a time, so of a runner every second step.
    if (this.now - h.stoodAt > APART) {
      h.stoodAt = this.now;
      this.echoes.add(Kind.body, this.where(h), this.now, h.shown, fast, h.foot, h.way);
    }
    this.echoes.add(Kind.step, this.where(h), this.now, h.shown, fast);
    this.beat();
  }

  private spot = new THREE.Vector3();
  private where(h: Heard): THREE.Vector3 {
    const [x, z] = [h.x + h.off.x, h.z + h.off.z];
    return this.spot.set(x, Math.max(0, landHeight(x, z)), z);
  }

  /** The ear moves with what it hears. */
  private beat(): void {
    if (this.level < 0.5) return;
    this.part('hark').querySelector('.icon, svg:nth-of-type(2), img')?.animate?.([{ transform: 'scale(1.16)' }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
  }

  private listen(world: World, k: Player, dt: number, time: number, awake: boolean, deaf: boolean): void {
    const { camera, talkers } = this.eye;
    const reach = (q: Player) => carries(world, q) * (awake ? 1 : 4.5); // By the fire he hears all who walk, so he can choose a way to go.
    // The very first time, one friend alone, the one most in the middle of the picture: that is what steps look like.
    const teach = !awake && !knows('listen') && this.exampleFor < EXAMPLE;
    if (teach) {
      if (this.example < 0) {
        const look = camera.getWorldDirection(new THREE.Vector3());
        const front = (q: Player) => ((q.x - k.x) * look.x + (q.z - k.z) * look.z) / (dist(k, q) + 0.01);
        this.example = world.players.map((q, i) => ({ q, i })).filter(({ q }) => q !== k && q.speed > 0.5 && dist(k, q) < reach(q)).sort((a, b) => front(b.q) - front(a.q))[0]?.i ?? -1;
      } else this.exampleFor += dt;
    }
    let any = false;
    this.echoes.begin(time);
    world.players.forEach((q, i) => {
      const h = (this.folk[i] ??= { off: new THREE.Vector3(), shown: 0, foot: 1, way: 1, x: q.x, z: q.z, walked: 0, voiceIn: 0, stoodAt: -99 });
      const d = dist(k, q);
      const far = !treads(q) || (teach && i !== this.example) ? 0 : reach(q);
      const near = far > 0 ? clamp(1 - d / far, 0, 1) : 0;
      // Right in front of him he needs no ears.
      const want = near > 0 && d > 3 ? this.level * (0.3 + 0.7 * near) : 0;
      if (h.shown < 0.02 && want > 0.02) {
        // Anew each time: about there, no closer than an eighth of the way.
        const a = Math.random() * 6.283;
        h.off.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(d * 0.12);
      }
      h.shown += (want - h.shown) * (1 - Math.exp(-5 * dt));
      const [dx, dz] = [q.x - h.x, q.z - h.z];
      const moved = Math.hypot(dx, dz);
      Object.assign(h, { x: q.x, z: q.z });
      if (h.shown < 0.015 || !treads(q)) return;
      any = true;
      if (moved > 0.005 && moved < 3) {
        const across = dx * camera.matrixWorldInverse.elements[0] + dz * camera.matrixWorldInverse.elements[8];
        if (Math.abs(across) > moved * 0.25) h.way = across;
      }
      if (deaf && (h.walked += moved < 3 ? moved : 0) > 0.3 + 0.165 * clamp(q.speed, 1.5, 8)) { h.walked = 0; this.trod(i, runs(q) ? 1 : 0); }
      h.voiceIn -= dt;
      if (talkers.has(i) && h.voiceIn <= 0) { h.voiceIn = 0.55; this.echoes.add(Kind.voice, this.where(h), time, h.shown); }
    });
    this.echoes.end(time, camera, this.level);
    // He has done it once when he stood and heard somebody for two seconds.
    if (!any || !awake) this.spell = 0;
    else if (this.spell < 2 && (this.spell += dt) >= 2) did('listen');
  }

  /** His blow lands: a claw across the picture, the face, and what is left of them. */
  private blow(world: World, k: Player, time: number): void {
    world.players.forEach((q, i) => {
      const was = this.hp[i];
      this.hp[i] = q.hp;
      if (was === undefined || q === k || q.hp >= was || dist(q, k) > 12) return;
      this.slashUntil = time + 2.2;
      this.set('prey', `<div class="${q.hp <= 0 ? 'done' : ''}">${icon(face(q.look))}<span>${[0, 1, 2].map((n) => `<i class="${n === q.hp ? 'torn' : ''}">${icon(n < q.hp ? 'heart' : 'no heart')}</i>`).join('')}</span></div>`);
      const cut = this.part('slash');
      cut.classList.remove('on');
      void cut.offsetWidth;
      cut.classList.add('on');
    });
    // Somebody stepped into his snare, however far away.
    world.players.forEach((q, i) => {
      if (q.snared > (this.snared[i] ?? 0) + 1 && q !== k) this.caught(q, time);
      this.snared[i] = q.snared;
    });
    // What knocked him over.
    if (k.limp > 0.4 && this.lay <= 0) {
      const near = [...world.items.filter((i) => i.holder === -1 && !(i.lost > 0)), ...world.props].filter((o) => dist(o, k) < 3 && Math.abs(o.y - k.y) < 3).sort((a, b) => dist(a, k) - dist(b, k))[0];
      if (near && hasIcon(near.kind)) {
        this.set('prey', `<div><b class="what">${icon(near.kind)}</b></div>`);
        this.slashUntil = time + 1.6;
      }
    }
    this.lay = k.limp;
    if (time > this.slashUntil) this.set('prey', '');
  }

  private caught(q: Player, time: number): void {
    this.set('prey', `<div>${icon(face(q.look))}<b class="what">${icon(TOOL[this.look])}</b></div>`);
    this.slashUntil = time + 2.6;
  }

  /** The clown's present went off: only that somebody opened it is heard, so whoever lies beside it. */
  event(e: GameEvent, world: World): void {
    if (e.type !== 'sound' || this.box.hidden) return;
    if (e.name !== 'honk') return;
    const q = world.players.filter((o) => o.role !== 'killer' && dist(o, e) < 3).sort((a, b) => dist(a, e) - dist(b, e))[0];
    if (q) this.caught(q, this.now);
  }
  private now = 0;
  private look: KillerLook = 'fisherman';

  /** The ear: crossed out while he moves, a ring that fills when he stops, and then it hears. Who knows it sees it only while he stands. */
  private hark(k: Player, awake: boolean, near: boolean): void {
    const el = this.part('hark');
    // The lesson comes when nobody is near, for a moment, and comes back: a sign that is always there is not read.
    const lesson = !knows('listen') && awake && this.lonely > 3 && (this.lonely - 3) % 40 < 5 && !this.busy;
    const on = k.status === 'up' && !near && !this.cache.get('tell') && k.limp <= 0 && (this.still > 0.05 || lesson);
    const state = !on ? '' : this.still <= 0.05 ? 'deaf' : this.hears ? 'hears' : 'fills';
    if (el.dataset.state !== state) el.dataset.state = state;
    const word = String(state === 'deaf');
    if (el.dataset.word !== word) el.dataset.word = word;
    if (state) el.style.setProperty('--full', String(Math.round(clamp(this.still / (awake ? HUSH : 0.1), 0, 1) * 100)));
  }

  /** One picture at a time, by what he needs most. Hardly any words. */
  private tell(world: World, k: Player, dt: number, awake: boolean): void {
    const prey = world.players.filter((q) => q !== k && q.status === 'up' && q.hiding < 0).sort((a, b) => dist(a, k) - dist(b, k))[0];
    this.lonely = awake && (!prey || dist(prey, k) > 24) && k.status === 'up' ? this.lonely + dt : 0;
    // A key to press comes before a lesson. It shows at every bush, empty or not, so this tells nothing.
    this.busy = !knows('listen') && !!mainOffer(world, k);
    const cap = (key: Deed) => (this.touch ? '' : capFor(key));
    let html = '';
    // The sign stays until the ground has him: that is why.
    if (k.bored > 0.04 || (k.under > 0 && k.under < MOVED)) html = `<div class="cross">${icon('angry totem')}<b class="not">${icon('boat')}</b><span>Leave the boat.</span></div>`;
    else if (k.under > 0) html = '';
    else if (k.limp > 0.25 && k.status === 'up') html = `<div class="up">${cap('Space')}${icon('jump')}</div>`;
    this.set('tell', html);
    // The ring round the boat: what is left of the warning.
    this.part('tell').style.setProperty('--left', (k.under > 0 ? 0 : 1 - (k.bored ?? 0)).toFixed(3));
  }
}
