/**
 * What only the killer sees: hearts he hears while he stands still, what his trick does, how to get up again,
 * and what his blow did. Everything comes from what his browser knows anyway. The rules are in sim/prowl.ts.
 */
import { runs } from '../sim/move';
import * as THREE from 'three';
import './hunter.css';
import { LEAVES } from './leaves';
import { face, hasIcon, icon } from '../hud-icons';
import { type GameEvent, type KillerLook, type Player, type World } from '../sim/game';
import { clamp, dist } from '../sim/island';
import { anger, carries, waking } from '../sim/prowl';
import { capOf, type Deed } from '../settings';
import { lush, masked } from '../sim/gimmick';
import { ARMED, MOVED, OPENS, STANDS } from '../sim/bored';
import type { Glow } from './post';

/** Seconds of standing still before he hears anything. */
const HUSH = 0.55;
const LAMP = new THREE.Color('#ffb25e');
/** What caught them. */
const TOOL: Record<KillerLook, string> = { fisherman: 'hook', clown: 'gift', hermit: 'snare' };

/** A heart drawn soft, so it says who is near but not exactly where. */
function heartMap(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  for (const [blur, light] of [[16, 0.5], [6, 0.8]] as const) {
    g.shadowColor = `rgba(255,255,255,${light})`;
    g.shadowBlur = blur;
    // Only the shadow is drawn: the shape itself lies outside.
    g.shadowOffsetX = 400;
    g.beginPath();
    g.moveTo(64 - 400, 92);
    g.bezierCurveTo(20 - 400, 62, 30 - 400, 34, 48 - 400, 34);
    g.bezierCurveTo(58 - 400, 34, 64 - 400, 42, 64 - 400, 48);
    g.bezierCurveTo(64 - 400, 42, 70 - 400, 34, 80 - 400, 34);
    g.bezierCurveTo(98 - 400, 34, 108 - 400, 62, 64 - 400, 92);
    g.fillStyle = '#fff';
    g.fill();
  }
  return new THREE.CanvasTexture(c);
}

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
  private hearts: { sprite: THREE.Sprite; beat: number; off: THREE.Vector3; shown: number }[] = [];
  private still = 0;
  private level = 0;
  private hp: number[] = [];
  private cache = new Map<string, string>();
  private lonely = 0;
  private heardOnce = 0;
  private slashUntil = 0;
  private snared: number[] = [];
  private lay = 0;

  constructor(private eye: { touchables: { scene: THREE.Scene } }, private touch: boolean) {
    this.box.id = 'prowl';
    this.box.hidden = true;
    this.box.innerHTML = '<div class="dark"></div><div class="sulk"></div><div class="rage"></div><div class="veil"></div>' + LEAVES + '<div class="ears"></div><div class="slash"><svg viewBox="0 0 300 200" aria-hidden="true"><path d="M20 30C110 60 200 110 285 180 190 130 100 80 20 30z"/><path d="M60 8C140 40 220 85 296 140 215 100 130 55 60 8z"/><path d="M5 62C80 92 160 135 235 194 150 155 75 110 5 62z"/></svg></div><div class="prey"></div><div class="tell"></div>';
    document.getElementById('hud')!.append(this.box);
    const map = heartMap();
    for (let i = 0; i < 8; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: '#ff4a2e', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false }));
      sprite.renderOrder = 9;
      sprite.visible = false;
      this.hearts.push({ sprite, beat: i * 0.37, off: new THREE.Vector3(), shown: 0 });
    }
  }

  begin(world: World, me: number): void {
    this.box.hidden = world.players[me]?.role !== 'killer';
    this.hp = [];
    this.snared = [];
    this.lay = 0;
    this.still = this.level = this.lonely = this.heardOnce = this.slashUntil = 0;
    for (const h of this.hearts) {
      h.sprite.visible = false;
      h.shown = 0;
      if (!h.sprite.parent) this.eye.touchables.scene.add(h.sprite);
    }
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

  update(world: World, me: number, dt: number, time: number): void {
    const k = world.players[me];
    if (this.box.hidden || !k) return;
    if (world.phase !== 'play') {
      if (world.phase === 'over') this.hearts.forEach((h) => (h.sprite.visible = false));
      return;
    }
    this.now = time;
    this.look = world.killerLook;
    const awake = !waking(world);
    this.still = k.status === 'up' && k.speed < 0.4 && k.limp <= 0 && k.windup <= 0 ? this.still + dt : 0;
    const listening = this.still > (awake ? HUSH : 0.1);
    this.level += ((listening ? 1 : 0) - this.level) * (1 - Math.exp(-(listening ? 4 : 7) * dt));
    this.part('ears').style.opacity = (this.level * (awake ? 0.6 : 0.25)).toFixed(3);
    this.part('rage').style.opacity = (anger(world) * 0.7 + (k.limp > 0 ? 0.3 : 0)).toFixed(3);
    this.box.dataset.guise = masked(k) ? 'face' : k.guise === 99 ? 'plants' : k.guise === 98 ? 'sea' : world.killerLook === 'hermit' && k.status === 'up' && lush(k) ? 'near' : '';
    this.buried(k, dt, time);
    this.listen(world, k, dt, awake);
    this.blow(world, k, time);
    this.tell(world, k, dt, awake);
  }

  private sulk = 0;
  /** The totem is fed up with him: the edge darkens in its slow breath. Then black, while he is below, and earth in his eyes until he can strike. */
  private buried(k: Player, dt: number, time: number): void {
    const [bored, t] = [k.bored ?? 0, k.under ?? 0];
    this.sulk += (bored - this.sulk) * (1 - Math.exp(-(bored > this.sulk ? 5 : 8) * dt));
    const soil = t <= 0 ? 0 : t < MOVED ? 0.6 + 0.4 * (t / MOVED) : t < OPENS ? 1 : t < STANDS ? 0.6 : (0.6 * (ARMED - t)) / (ARMED - STANDS);
    const breath = this.sulk * (0.86 + 0.14 * Math.sin(time * 3.4));
    this.part('sulk').style.opacity = Math.max(breath, soil * 0.9).toFixed(3);
    this.part('dark').style.opacity = (t <= 0 ? 0 : clamp(t < OPENS - 0.1 ? (t - 0.93) / 0.14 : 1 - (t - OPENS + 0.1) / 0.45, 0, 1)).toFixed(3);
  }

  private listen(world: World, k: Player, dt: number, awake: boolean): void {
    let any = false;
    world.players.forEach((q, i) => {
      const h = this.hearts[i];
      if (!h) return;
      const d = dist(k, q);
      // They start about 90 m away. By the fire he hears all who walk, so he can choose a way to go.
      const far = carries(world, q) * (awake ? 1 : 4.5);
      const near = far > 0 ? clamp(1 - d / far, 0, 1) : 0;
      // Right in front of him he needs no ears.
      const want = near > 0 && d > 3 ? this.level * (0.3 + 0.7 * near) : 0;
      if (h.shown < 0.02 && want > 0.02) {
        // Anew each time: about there, no closer than an eighth of the way.
        const a = Math.random() * 6.283;
        h.off.set(Math.cos(a), (Math.random() - 0.5) * 0.5, Math.sin(a)).multiplyScalar(d * 0.12);
      }
      h.shown += (want - h.shown) * (1 - Math.exp(-5 * dt));
      const { sprite } = h;
      sprite.visible = h.shown > 0.015;
      if (!sprite.visible) return;
      any = true;
      h.beat = (h.beat + dt * (1 + (runs(q) ? 0.7 : 0) + clamp(1 - d / 20, 0, 1) * 0.8)) % 1;
      const t = h.beat;
      const thump = Math.max(Math.exp(-(((t - 0.12) / 0.07) ** 2)), 0.75 * Math.exp(-(((t - 0.38) / 0.09) ** 2)));
      sprite.position.set(q.x + h.off.x, q.y + 1.3 + h.off.y, q.z + h.off.z);
      sprite.scale.setScalar((0.7 + d * 0.085) * (1 + thump * 0.28));
      sprite.material.opacity = h.shown * (0.22 + 0.78 * thump);
    });
    if (any && awake) this.heardOnce += dt;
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
    if (e.type !== 'sound' || e.name !== 'honk' || this.box.hidden) return;
    const q = world.players.filter((o) => o.role !== 'killer' && dist(o, e) < 3).sort((a, b) => dist(a, e) - dist(b, e))[0];
    if (q) this.caught(q, this.now);
  }
  private now = 0;
  private look: KillerLook = 'fisherman';

  /** One picture at a time, by what he needs most. Hardly any words. */
  private tell(world: World, k: Player, dt: number, awake: boolean): void {
    const prey = world.players.filter((q) => q !== k && q.status === 'up' && q.hiding < 0).sort((a, b) => dist(a, k) - dist(b, k))[0];
    this.lonely = awake && (!prey || dist(prey, k) > 24) && k.status === 'up' ? this.lonely + dt : 0;
    const cap = (key: Deed) => (this.touch ? '' : `<kbd>${capOf(key, icon)}</kbd>`);
    let html = '';
    // The sign stays until the ground has him: that is why.
    if (k.bored > 0.04 || (k.under > 0 && k.under < MOVED)) html = `<div class="cross">${icon('angry totem')}<span>Go and hunt.</span></div>`;
    else if (k.under > 0) html = '';
    else if (k.limp > 0.25 && k.status === 'up') html = `<div class="up">${cap('Space')}${icon('jump')}</div>`;
    else if (this.lonely > 9 && this.lonely < 15 && this.level < 0.3 && this.heardOnce < 6 && !document.querySelector('#signs .cue:not([hidden])')) html = `<div class="hush">${icon('noise')}<span>Stand still</span></div>`;
    this.set('tell', html);
  }
}
