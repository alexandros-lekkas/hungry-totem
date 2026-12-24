/**
 * Signs on the things themselves: a warm rim on what can be used, the key that does it, a picture of what will happen or
 * of what is missing, and an answer to every press. What is possible comes from sim/offer.ts. With nothing near it costs nothing.
 */
import '../interact.css';
import * as THREE from 'three';
import { upon } from '../sim/prowl';
import { icon as portrait } from '../hud-icons';
import { did, knows } from '../known';
import { type GameEvent, type Player, type World } from '../sim/game';
import { HIDING_SPOTS, LOCKS, dist } from '../sim/island';
import { angleBetween, reach, type Input } from '../sim/move';
import { forNothing } from '../note';
import { handOffer, mainOffer, ownOffer, refusal, victim, type Key, type Offer, type Refusal, type Thing } from '../sim/offer';
import { blowAt, worksAt, inVain } from '../sim/vaults';
import { SIGN_NAMES, icon as sign, type IconName } from '../ui';
import { capOf, capsOf, keyOf, settings, type Deed } from '../settings';
import { shapeOf } from './land';
import { makesWay } from './surface';
import { thrifty } from './thrift';
import { fade } from '../fade';

/** What can be lit, and where things are on screen. View gives this. */
export interface Touchables {
  scene: THREE.Scene;
  items: THREE.Object3D[];
  props: THREE.Object3D[];
  people: { root: THREE.Object3D }[];
  /** Drums, covers and gates of the locked houses. */
  lock?(id: number): THREE.Object3D | undefined;
}
interface Eye {
  touchables: Touchables;
  camera: THREE.Camera;
  spot(x: number, y: number, z: number): { x: number; y: number; behind: boolean };
  speak(): void;
}

const INK = '#24161a';
const line = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${d}</g></svg>`;
/** Pictures nobody else has. */
const OWN: Record<string, string> = {
  unlocked: line('<path d="M9 23h30v19H9z" fill="currentColor"/><path d="M14 22v-7a9 9 0 0 1 17.500-3"/>'),
  steal: line(`<path d="M5 19c7-6 31-6 38 0-1 11-8 15-14 12l-5-4-5 4C13 34 6 30 5 19z" fill="currentColor" stroke-width="3"/><g fill="${INK}" stroke="none"><ellipse cx="15.500" cy="22" rx="4" ry="3"/><ellipse cx="32.500" cy="22" rx="4" ry="3"/></g>`),
  wait: line('<path d="M13 6h22M13 42h22M15 7c0 9 7 11 9 17-2 6-9 8-9 17M33 7c0 9-7 11-9 17 2 6 9 8 9 17"/>'),
  swipe: line('<path d="M12 6c-1 14 0 25 5 36M24 5c-1 14 0 26 5 38M36 6c-1 14 0 25 5 36" stroke-width="6.4" transform="rotate(24 24 24) translate(-2.5 0)"/>'),
  hide: line(`<path d="M8 41c-6-3-6-13 1-15 0-8 8-12 13-8 5-6 16-3 16 6 8 1 9 13 2 17z" fill="#8fa54a" stroke="${INK}" stroke-width="2.6"/><path d="M13 27c2-4 6-5 9-3M30 24c3-1 6 1 7 4" stroke="#b9cb70" stroke-width="3"/><g fill="#fff6e2" stroke="${INK}" stroke-width="2.4"><ellipse cx="19.500" cy="33" rx="4.200" ry="4.800"/><ellipse cx="30.500" cy="33" rx="4.200" ry="4.800"/></g><g fill="${INK}" stroke="none"><circle cx="20.500" cy="33.500" r="1.900"/><circle cx="31.500" cy="33.500" r="1.900"/></g>`),
  tap: line('<circle cx="24" cy="24" r="17" stroke-width="4" opacity=".55"/><circle cx="24" cy="24" r="8" fill="currentColor"/>'),
};
const FROM_KIT = new Set(['jump', 'throw', 'take', 'fist', 'close', 'door', 'run', 'search', 'mouse-left', 'mouse-right']);
const pic = (name: string) => OWN[name] ?? (FROM_KIT.has(name) && (SIGN_NAMES as string[]).includes(name) ? sign(name as IconName) : portrait(name));

const DEED: Record<Key, Deed> = { E: 'KeyE', F: 'KeyF', G: 'KeyG', Space: 'Space', hit: 'Click', grab: 'Grab' };
/** The space bar is drawn, not written. */
const bar = (key: Key) => key === 'Space' && keyOf('Space') === 'Space';
/** Grabbing has a key and a button of the mouse, and its sign shows both. */
const capFor = (key: Key) => (bar(key) ? '' : key === 'grab' ? capsOf('Grab', pic).join('<i>/</i>') : capOf(DEED[key], pic));
/** Something you do again and again is told until you know it. After that the trick in the corner lights up, and that is enough. */
const lessonOf = (o: Offer): string => o.lesson ?? (o.does === 'steal' ? 'steal' : o.dark && o.on.kind === 'person' ? 'lie' : o.key === 'hit' ? 'chain'
  : o.on.kind === 'self' && o.does === 'totem' ? 'fed' : o.does === 'heart' ? `heart ${o.on.kind}` : o.does === 'boat' ? `boat ${o.uses === 'run' || o.uses === 'next' ? o.uses : 'part'}` : o.does);
/** It takes time or many presses. */
const slow = (o: Offer) => !!o.hold || o.share !== undefined;
/** What gets you out of a chase. Its sign may stay while you are in one, and looking at it is not yet knowing it. */
const SAVES = new Set(['lob', 'hurl', 'musket', 'spark']);
/** This long on the screen counts as once. */
const SEEN = 6;
/** What you cannot do without: only using the key teaches it, not looking at it. */
const NEEDED = new Set(['door', 'lantern']);
/** Noises that mean somebody finished something. */
const DONE = new Set(['pickup', 'install', 'unlock', 'eat', 'revive', 'snap', 'hide', 'boo']);
const RING = 2 * Math.PI * 29;
/** What takes many presses has a ring in pieces. */
const PIECES = 8;
const GAP = 8;
const PIECE = RING / PIECES - GAP;

/** A thin warm line round a thing. The same few meshes go to whatever is in reach. */
class Rim {
  private uniforms = { color: { value: new THREE.Color() }, power: { value: 0 }, wide: { value: 0.0028 } };
  /** The thing once more, a little larger and a little further away: only the line round its outside shows, never its face. */
  private material = new THREE.ShaderMaterial({
    uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform float wide;
      #include <common>
      #include <skinning_pars_vertex>
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 seen = modelViewMatrix * vec4(transformed, 1.0);
        vec3 out1 = normalize(normalMatrix * objectNormal);
        seen.xy += out1.xy / max(0.35, length(out1.xy)) * wide * -seen.z;
        gl_Position = projectionMatrix * seen;
        vec4 back = projectionMatrix * vec4(seen.xy, seen.z - 0.7, 1.0);
        gl_Position.z = back.z / back.w * gl_Position.w;
      }`,
    fragmentShader: `uniform vec3 color; uniform float power;
      void main() {
        gl_FragColor = vec4(color * 1.15, min(1.0, power));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  private solid: THREE.Mesh[] = [];
  private skinned: THREE.SkinnedMesh[] = [];
  private was = '';
  private level = 0;
  private host?: THREE.Object3D;
  private copies: { from: THREE.Mesh; to: THREE.Mesh }[] = [];

  /** Made before the match, so its shader is ready when the first thing is. */
  enter(scene: THREE.Scene): void {
    if (this.solid[0]?.parent === scene) return;
    const blank = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0], 3));
    for (let i = 0; i < 5; i++) this.solid.push(new THREE.Mesh(blank(), this.material));
    const body = new THREE.SkinnedMesh(blank().setAttribute('skinIndex', new THREE.Uint8BufferAttribute([0, 0, 0, 0], 4)).setAttribute('skinWeight', new THREE.Uint8BufferAttribute([255, 0, 0, 0], 4, true)), this.material);
    body.bind(new THREE.Skeleton([new THREE.Bone()]));
    this.skinned.push(body);
    for (const m of [...this.solid, ...this.skinned]) {
      m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = 3;
      thrifty(m);
      scene.add(m);
    }
  }

  /** What it was round belongs to a match that is over. */
  forget(): void {
    this.hold(undefined);
    this.was = '';
    this.level = 0;
  }

  /** `strength` 0 lets it fade. */
  show(key: string, host: THREE.Object3D | undefined, strength: number, color: string, dt: number, time: number): void {
    if (key && key !== this.was) {
      this.was = key;
      this.level = 0;
      this.hold(host);
    }
    this.level += ((key ? strength : 0) - this.level) * (1 - Math.exp(-10 * dt));
    if (this.level < 0.01) {
      if (!key && this.was) this.hold(undefined);
      if (!key) this.was = '';
    }
    this.uniforms.color.value.set(color);
    this.uniforms.power.value = this.level * (0.85 + 0.15 * Math.sin(time * 3.2));
    if (this.host && !this.host.parent) this.host.updateMatrixWorld();
    for (const { from, to } of this.copies) {
      let shown = this.level > 0.01 && !this.host?.userData.inFront && !this.host?.userData.leaving;
      for (let o: THREE.Object3D | null = from; o; o = o.parent) shown &&= o.visible;
      to.visible = shown;
      if (!shown) continue;
      from.updateWorldMatrix(true, false);
      to.matrixWorld.copy(from.matrixWorld);
      to.matrix.copy(from.matrixWorld);
      if (to instanceof THREE.SkinnedMesh) to.bindMatrixInverse.copy((from as THREE.SkinnedMesh).bindMatrixInverse);
    }
  }

  private hold(host: THREE.Object3D | undefined): void {
    for (const { to } of this.copies) to.visible = false;
    this.copies = [];
    this.host = host;
    let [plain, soft] = [0, 0];
    host?.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.geometry.attributes.normal || o.name === 'eye') return;
      if ((o.material as THREE.Material).transparent) return;
      const to = o instanceof THREE.SkinnedMesh ? this.skinned[soft++] : this.solid[plain++];
      if (!to) return;
      to.geometry = o.geometry;
      if (o instanceof THREE.SkinnedMesh) {
        const body = to as THREE.SkinnedMesh;
        body.skeleton = o.skeleton;
        body.bindMode = o.bindMode;
        body.bindMatrix.copy(o.bindMatrix);
        body.boundingSphere = o.boundingSphere;
      }
      this.copies.push({ from: o, to });
    });
  }
}

/** One round sign: what will happen, its key, and a ring that fills. */
class Sign {
  readonly box = document.createElement('div');
  private ring: SVGElement;
  private made = '';
  private again = false;
  private x = 0;
  private y = 0;
  private fresh = true;
  shown = false;

  constructor(home: HTMLElement) {
    this.box.className = 'cue';
    this.box.innerHTML = '<div><svg class="ring" viewBox="0 0 64 64"><circle cx="32" cy="32" r="29"/><circle class="fill" cx="32" cy="32" r="29"/></svg><span></span><em></em><u></u><kbd></kbd><p></p></div>';
    this.ring = this.box.querySelector('.fill')!;
    this.ring.style.strokeDasharray = String(RING);
    this.box.hidden = true;
    home.append(this.box);
  }

  show(o: Offer, touch: boolean): void {
    const is = [capFor(o.key), o.key, o.does, o.uses, o.lacks, o.extra, o.dark, o.hold, o.behind, o.pips].join();
    if (is !== this.made) {
      this.made = is;
      const [, picture, uses, lacks, cap, row] = this.box.firstElementChild!.children as unknown as HTMLElement[];
      picture.innerHTML = pic(o.does);
      uses.innerHTML = o.uses ? pic(o.uses) : '';
      lacks.innerHTML = o.lacks ? `<i>${pic(o.lacks)}</i>` : '';
      cap.innerHTML = touch ? pic('tap') : capFor(o.key);
      cap.dataset.key = o.key === 'Space' && !bar(o.key) ? '' : o.key;
      row.innerHTML = o.behind?.map((f) => `<i>${pic(f)}</i>`).join('') ?? (o.pips ? Array.from({ length: o.pips[1] }, (_, i) => `<b>${pic(i < o.pips![0] ? 'heart' : 'lost')}</b>`).join('') : '');
      this.box.dataset.lacks = o.lacks ? (o.extra ? 'extra' : 'need') : '';
      this.box.classList.toggle('dark', !!o.dark);
      this.box.classList.toggle('hold', !!o.hold);
      // Again and again: the ring is in pieces, one press after the other. Holding fills one whole ring.
      this.again = !o.hold && o.share !== undefined;
      this.box.classList.toggle('again', this.again);
      if (this.shown) this.play('swap');
    }
    const share = Math.min(1, Math.max(0, o.share ?? 0));
    const pieces = this.again ? Math.floor(share * PIECES + 0.01) : 0;
    this.ring.style.strokeDasharray = this.again ? `${`${PIECE} ${GAP} `.repeat(pieces)}0 ${RING}` : String(RING);
    this.ring.style.strokeDashoffset = this.again ? '0' : String(RING * (1 - share));
    if (this.shown) return;
    this.shown = this.fresh = true;
    this.box.hidden = false;
    this.play('come');
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.box.hidden = true;
    this.made = '';
  }

  /** Restarts a short movement. */
  play(name: string): void {
    this.box.classList.remove('come', 'swap', 'no', 'longer');
    void this.box.offsetWidth;
    this.box.classList.add(name);
  }

  place(x: number, y: number, dt: number): void {
    const k = this.fresh ? 1 : 1 - Math.exp(-30 * dt);
    this.fresh = false;
    this.x += (x - this.x) * k;
    this.y += (y - this.y) * k;
    this.box.style.transform = `translate(${this.x.toFixed(1)}px, ${this.y.toFixed(1)}px)`;
  }
}

export class Interact {
  private home = document.createElement('div');
  private main: Sign;
  private own: Sign;
  private hand: Sign;
  private no: Sign;
  private rim = new Rim();
  private stalk: HTMLElement;
  private near = 0;
  private offers: (Offer | undefined)[] = [];
  /** The last thing worth pressing a key for, and when it was pressed. */
  private last?: Offer;
  private pressed = -9;
  private held = 0;
  private refused = -9;
  private noUntil = 0;
  private noAt?: Offer['at'];
  /** The killer looked in here, and it says so if nobody is found. */
  private empty?: { at: Offer['at']; when: number };
  private flash = 0;
  /** Where food has to go to hit him (aiming.ts). */
  lead?: { x: number; y: number; z: number };
  private seen: Record<string, number> = {};
  private time = 0;
  private told?: { who: number; until: number };
  private trick = 0;
  private spots = new Map<number, THREE.Object3D>();
  private island = -1;

  constructor(private eye: Eye, private touch: boolean, private say: (what: 'yes' | 'no' | 'press') => void) {
    this.home.id = 'signs';
    document.getElementById('hud')!.append(this.home);
    [this.own, this.hand, this.main, this.no] = Array.from({ length: 4 }, () => new Sign(this.home));
    this.home.insertAdjacentHTML('beforeend', `<svg id="stalk" viewBox="-100 -100 200 200" aria-hidden="true"><path d="M-44 -82A93 93 0 0 1 44 -82A124 124 0 0 0 -44 -82Z"/></svg>`);
    this.stalk = this.home.querySelector('#stalk')!;
    this.rim.enter(eye.touchables.scene);
  }

  begin(): void {
    for (const s of [this.main, this.own, this.hand, this.no]) s.hide();
    this.home.querySelectorAll('.burst, .lie').forEach((e) => e.remove());
    this.rim.forget();
    this.offers = [];
    this.last = this.told = this.noAt = this.empty = undefined;
    this.pressed = this.refused = -9;
    this.near = this.held = this.trick = this.noUntil = this.flash = 0;
  }

  // --- Keys --------------------------------------------------------------------------------------------

  /** Every press goes through here, once, just before the game hears it. */
  press(input: Input, world: World, me: number): void {
    const p = world.players[me];
    if (!p) return;
    const [main, own, hand] = this.offers;
    // Heard at once, also by a guest who waits for the host.
    if ((input.tapUse && main?.key === 'E') || (input.feed && own)) this.say('press');
    if (input.use) this.held += 1 / 60;
    else {
      // Let go too early: show that it wants holding.
      if (this.held > 0 && this.held < 0.5 && main?.hold) this.main.play('longer');
      this.held = 0;
    }
    if (input.use && main?.key === 'E') Object.assign(this, { last: main, pressed: this.time });
    if (input.tapUse && main?.key === 'E' && !slow(main)) did(lessonOf(main));
    if (input.tapUse && main?.key !== 'E') this.refuse(world, p, 'E');
    if (input.feed) {
      if (own) Object.assign(this, { last: own, pressed: this.time });
      else this.refuse(world, p, 'F');
      if (own) did(lessonOf(own));
    }
    if (input.drop) this.refuse(world, p, 'G');
    if (input.act && hand?.key === 'hit' && hand.lesson) did(hand.lesson);
    if (input.act) this.vain(world, p);
    if (input.grab && p.grip < 0 && hand?.key === 'grab') this.grabbing = true;
    if (this.grabbing && p.grip >= 0) did('grab');
    if (p.grip >= 0 || !input.grab) this.grabbing = false;
  }
  private grabbing = false;

  /** Hitting a gate that does not give: the sign shakes at what would open it. */
  private vain(world: World, p: Player): void {
    const b = p.role === 'killer' || p.carry >= 0 || p.status !== 'up' ? undefined : blowAt(world, p);
    if (b?.on !== 'gate' || !inVain(world.vaults![b.vault])) return;
    const l = LOCKS[b.vault];
    const until = this.time + 1.1;
    if (this.no.shown) this.noUntil = until;
    else this.showNo({ at: { ...worksAt(l), y: l.y + 1.72 }, lacks: l.kind === 'slides' ? 'push' : 'turn' }, 'E');
  }

  private refuse(world: World, p: Player, key: Key): void {
    if (key in forNothing) forNothing[key as keyof typeof forNothing]++;
    if (this.time - this.refused < 0.35) return;
    const why = refusal(world, p, key);
    if (!why) return;
    this.refused = this.time;
    this.flash = 1;
    this.say('no');
    // Behind the loading picture keys are heard already, and nothing has a body yet.
    const thing = why.on?.kind === 'item' && this.body(why.on);
    if (thing) thing.userData.jolt = this.time + 0.25;
    // What is missing, or which key it wants instead, is on the sign already.
    if (this.main.shown && (this.offers[0]?.lacks || this.offers[0]?.key === 'hit') && key === 'E') return this.main.play('no');
    this.showNo(why, key);
  }

  private showNo(why: Refusal, key: Key): void {
    this.noAt = why.at;
    this.noUntil = this.time + 1.1;
    this.no.hide();
    // Not armed yet is a matter of time, not of a key.
    const does = why.lacks === 'lock' && !why.on ? 'wait' : why.lacks || 'close';
    // A bandage when you are well: you have all your hearts.
    const well = does === 'heart';
    this.no.show({ key, on: why.on ?? { kind: 'self', id: 0 }, at: why.at ?? { x: 0, y: 0, z: 0 }, does, pips: well ? [3, 3] : undefined, text: '' }, this.touch);
    this.no.box.classList.toggle('full', does !== 'wait' && !well && (!!why.full || !why.lacks));
    this.no.play('no');
  }

  // --- Answers -------------------------------------------------------------------------------------------

  event(e: GameEvent, world: World, me: number): void {
    if (e.type !== 'sound') return;
    const p = world.players[me];
    // The totem chews on what it gets.
    if (e.name === 'eat') this.eye.speak();
    if (e.name === 'hit' || e.name === 'bite') this.empty = undefined;
    if (p && e.name === 'unlock' && dist(e, p) < 3) did('chain');
    if (!p || !DONE.has(e.name) || !this.last || dist(e, p) > 6 || this.time - this.pressed > 0.9) return;
    const { at, on, does } = this.last;
    if (slow(this.last)) did(lessonOf(this.last));
    this.pressed = -9;
    // Whoever was in there cries out at once. If nobody does, it was empty.
    if (does === 'search') {
      this.empty = { at, when: this.time + 0.3 };
      return;
    }
    // Into a cupboard is not something finished, only something that worked.
    this.burst(on.kind === 'self' ? undefined : at, e.name === 'hide' || e.name === 'pickup');
    this.say('yes');
  }

  /** The one shape that means: done. */
  private burst(at: Offer['at'] | undefined, small: boolean): void {
    const el = document.createElement('div');
    el.className = `burst${small ? ' small' : ''}`;
    el.innerHTML = `<svg viewBox="-60 -60 120 120">${Array.from({ length: 8 }, (_, i) => `<path class="ray" d="M0 -34V-50" transform="rotate(${i * 45 + 22})"/>`).join('')}<circle r="25"/><path class="tick" d="M-11 1L-3 9L12 -9"/></svg>`;
    const s = at && this.eye.spot(at.x, at.y, at.z);
    const [x, y] = s && !s.behind ? this.keepIn(s.x, s.y) : [innerWidth / 2, innerHeight * 0.62];
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.home.append(el);
    el.onanimationend = (e) => e.target === el && el.remove();
    setTimeout(() => el.remove(), 5000);
  }

  private keepIn(x: number, y: number): [number, number] {
    // The bottom left of a phone is the stick's.
    const low = !this.touch ? innerHeight - 130 : x < 190 ? Math.min(innerHeight * 0.62, innerHeight - 235) : innerHeight * 0.62;
    const high = this.touch ? Math.min(250, innerHeight * 0.36) : 176;
    return [Math.min(innerWidth - 64, Math.max(64, x)), Math.max(Math.min(low, high), Math.min(low, Math.max(high, y)))];
  }

  // --- Every frame --------------------------------------------------------------------------------------------

  update(world: World, me: number, dt: number, time: number): void {
    this.time = time;
    const p = world.players[me];
    if (!p) return;
    this.flash = Math.max(0, this.flash - dt * 2.5);
    if (this.empty && time > this.empty.when) {
      this.showNo({ at: this.empty.at, lacks: 'people', full: true }, 'E');
      this.say('no');
      this.empty = undefined;
    }
    this.chased(world, p, dt);
    this.lie(world, p, dt);
    if (this.island !== world.map) {
      this.island = world.map;
      this.spots.clear();
    }
    const main = mainOffer(world, p);
    let own = ownOffer(world, p);
    // It hangs where to aim, which is ahead of whoever runs, and not at all when nothing would get there.
    if (own?.lesson === 'lob') own = this.lead && { ...own, at: { ...this.lead, y: own.at.y } };
    // With him at your heels the middle is free: you see him, and what glows.
    const chased = p.role !== 'killer' && document.getElementById('hud')!.classList.contains('chased');
    // Nor does the killer look for anything with his prey right before him.
    const busy = upon(world, p);
    const news = (o?: Offer) => {
      if (o && busy && o.on.kind !== 'person') return undefined;
      if (!o || (chased && o.key !== 'Space' && !SAVES.has(o.lesson!))) return undefined;
      // What you know shows only while it fills, or when there is something else to say.
      return !knows(lessonOf(o)) || (o.share ?? 0) > 0 || o.lacks || o.key === 'Space' ? o : undefined;
    };
    // One sign at a time. A refusal takes the place, then stealing (E beside a ready boat is known to everybody), then what E does.
    const steals = own?.does === 'steal' && !(p.hold > 0) ? own : undefined;
    this.hang(this.main, this.no.shown || news(steals) ? undefined : news(main), world, p, dt);
    // A bush behind your back must not take the sign off the crate in front of you.
    const hand = main && this.main.shown ? undefined : handOffer(world, p);
    this.offers = [main, own, hand];
    // A trap lies nowhere yet: its picture is the one in the corner.
    const mine = news(steals) ?? (steals || this.main.shown || ((p.role === 'killer' || own?.dark) && own?.on.kind === 'self') ? undefined : news(own));
    this.hang(this.own, this.no.shown ? undefined : mine, world, p, dt);
    // On a phone the button itself shows the ball, and a sign here would lie on the aim.
    this.hang(this.hand, this.no.shown || this.own.shown ? undefined : this.touch && hand?.does === 'ball' ? undefined : news(hand), world, p, dt);
    for (const [s, o] of [[this.main, main], [this.own, mine], [this.hand, hand]] as const) {
      // Only what you may do or leave: a key you need stays until you have pressed it.
      if (!s.shown || !o || (o.on.kind !== 'self' && o.key !== 'F')) continue;
      const lesson = lessonOf(o);
      if (SAVES.has(lesson) || NEEDED.has(lesson)) continue;
      this.seen[lesson] = (this.seen[lesson] ?? 0) + dt;
      if (this.seen[lesson] < SEEN) continue;
      this.seen[lesson] = 0;
      did(lesson);
    }
    if (this.no.shown) {
      if (time > this.noUntil) this.no.hide();
      else {
        const s = this.noAt && this.eye.spot(this.noAt.x, this.noAt.y, this.noAt.z);
        const [x, y] = s && !s.behind ? this.keepIn(s.x, s.y) : [innerWidth / 2, innerHeight * 0.66];
        this.no.place(x, y, 1);
      }
    }
    // In reach it is bright. A few steps off, and looked at, only a hint.
    const lit = hand?.on.kind === 'prop' ? hand.on : main && main.on.kind !== 'self' && main.on.kind !== 'boat' ? main.on : own?.on.kind === 'prop' ? own.on : undefined;
    const hint = lit ?? this.ahead(world, p);
    const body = hint && this.body(hint);
    this.rim.show(hint && body ? `${hint.kind}${hint.id}` : '', body, lit ? (lit.kind === 'item' || lit.kind === 'prop' ? 1.2 : 0.75) + this.flash : 0.45, this.flash > 0.05 ? '#9fb0c8' : hint?.kind === 'item' && world.items.find((i) => i.id === hint.id)?.kind === 'totem' ? '#6a4c30' : '#ffb45e', dt, time);
  }

  /** Something you could use, up to 7 m off and close to the middle of your view. */
  private ahead(world: World, p: Player): Thing | undefined {
    if (p.status !== 'up' || p.hiding >= 0 || p.limp > 0 || world.phase !== 'play') return undefined;
    let best = 0.22;
    let found: Thing | undefined;
    const look = (o: { x: number; y: number; z: number }, kind: Thing['kind'], id: number) => {
      const d = reach(p, o);
      if (d > 7) return;
      const off = Math.abs(angleBetween(p.aim, Math.atan2(o.x - p.x, o.z - p.z)));
      if (off < best) [best, found] = [off, { kind, id }];
    };
    for (const i of world.items) {
      // What still flies after a throw is not something to take yet.
      if (i.holder !== -1 || i.lost > 0 || i.hot > 0 || i.kind === 'snare') continue;
      if (p.role === 'killer' && (i.stuck > 0 || i.kind === 'bandage')) continue;
      look(i, 'item', i.id);
    }
    if (!found) for (let i = 0; i < HIDING_SPOTS.length; i++) {
      const h = HIDING_SPOTS[i];
      // Nearly all of them are far off.
      if (Math.abs(h.x - p.x) <= 7 && Math.abs(h.z - p.z) <= 7) look(h, 'spot', i);
    }
    return found;
  }

  private body(on: Thing): THREE.Object3D | undefined {
    const { items, props, people } = this.eye.touchables;
    if (on.kind === 'item') return items[on.id];
    if (on.kind === 'prop') return props[on.id];
    if (on.kind === 'person') return people[on.id]?.root;
    if (on.kind === 'vault') return this.eye.touchables.lock?.(on.id);
    if (on.kind !== 'spot') return undefined;
    // A bush that makes way for the camera has no edge to light: the light would stand there alone.
    const spot = HIDING_SPOTS[on.id];
    if (spot.kind === 'bush' && makesWay(spot.x, spot.z, this.eye.camera.position)) return undefined;
    let made = this.spots.get(on.id);
    if (!made) {
      // Scenery is drawn in crowds, so one of them needs a stand-in. It is never drawn itself.
      const h = HIDING_SPOTS[on.id];
      made = new THREE.Mesh(shapeOf(h.kind, false));
      made.position.set(h.x, h.y, h.z);
      made.rotation.y = h.turn;
      made.scale.setScalar(h.scale);
      made.updateMatrixWorld();
      this.spots.set(on.id, made);
    }
    return made;
  }

  private hang(s: Sign, offer: Offer | undefined, world: World, p: Player, dt: number): void {
    // Who would stay behind lights up in the row of heads beside the countdown (hud.ts).
    const o = offer?.behind ? { ...offer, behind: undefined } : offer;
    // On a phone the big button shows it, and the thing glows. Only what the button cannot say hangs here.
    if (!o || (this.touch && !o.lacks && !o.pips)) return s.hide();
    s.box.classList.toggle('bare', this.touch);
    const self = o.on.kind === 'self' && !o.lesson;
    const seen = self ? { x: innerWidth / 2, y: innerHeight * 0.66, behind: false } : this.eye.spot(o.at.x, o.at.y, o.at.z);
    // Whoever stands in the boat has it round them: then the sign hangs below the aim.
    if (o.on.kind === 'boat' && dist(p, o.at) < 3.5) Object.assign(seen, { x: innerWidth / 2, y: innerHeight / 2 + 146, behind: false });
    if (seen.behind || seen.x < -60 || seen.x > innerWidth + 60) return s.hide();
    let [x, y] = this.keepIn(seen.x, seen.y);
    // Beside somebody on their feet, so their face, their name and your aim stay clear.
    if (o.on.kind === 'person' && world.players[o.on.id].status === 'up') {
      const q = world.players[o.on.id];
      const beside = o.lesson === 'lob' ? 1 - Math.min(1, dist(q, o.at) / 1.2) : 1;
      [x, y] = this.keepIn(seen.x + 96 * beside, seen.y + 90);
    }
    // His prey is wide when it is close, so the sign hangs at its shoulder, wherever that is, and never on the aim.
    if (o.on.kind === 'person' && p.role === 'killer') {
      const q = world.players[o.on.id];
      const [ax, az] = [Math.cos(p.aim) * 0.62, -Math.sin(p.aim) * 0.62];
      const [a, b] = [this.eye.spot(q.x + ax, q.y + 1.25, q.z + az), this.eye.spot(q.x - ax, q.y + 1.25, q.z - az)];
      [x, y] = this.keepIn(Math.max(a.x, b.x, settings.first ? innerWidth / 2 + 60 : 0) + (settings.first ? 44 : 72), Math.min(Math.max(a.y, innerHeight / 2) + 40, innerHeight * 0.78));
    }
    // What is in your hands is low on the right, and the middle stays free.
    if (self && o.does === 'totem') [x, y] = [innerWidth * (this.touch ? 0.5 : 0.66), innerHeight * (this.touch ? 0.62 : 0.86)];
    // Below the aim, and beside yourself when you see your own back.
    if (o.does === 'ball') [x, y] = [innerWidth * 0.53, innerHeight * 0.76];
    // Two signs never share a place, and nothing hangs in front of the killer's face.
    if (s !== this.main && this.main.shown && Math.hypot(x - this.mainAt[0], y - this.mainAt[1]) < 110) x += x < this.mainAt[0] ? -110 : 110;
    const killer = world.players.find((q) => q.role === 'killer');
    if (killer && killer !== p && dist(killer, p) < 22) {
      const face = this.eye.spot(killer.x, killer.y + 2.2, killer.z);
      if (!face.behind && Math.abs(face.x - x) < 90 && y > face.y - 90 && y < face.y + 130) y = Math.min(innerHeight - 130, face.y + 210);
    }
    // A head's width round the aim stays free: below it, or above for what is higher.
    const mid = innerHeight / 2;
    if (!self && (settings.first || o.on.kind === 'boat') && Math.abs(x - innerWidth / 2) < 84 && y > mid - 50 && y < mid + 146) y = o.on.kind === 'boat' ? mid - 62 : mid + 146;
    // From behind, what would hang on your own back hangs at its right.
    if (!settings.first && o.on.kind !== 'boat' && y > mid - 50) {
      const back = this.eye.spot(p.x, p.y + 1, p.z), wide = p.role === 'killer' ? 130 : 95;
      if (!back.behind && (self || Math.abs(x - back.x) < wide)) x = back.x + (s === this.main ? wide : wide + 110);
    }
    // A row of drums: straight over its own one, never beside it, where it would mean the next.
    if (o.does === 'turn' || o.does === 'push') [x, y] = this.keepIn(seen.x, Math.min(seen.y, mid - 62));
    // Straight over the end of the fuse, also before your own back: light and sign are one thing.
    if (o.does === 'spark' && !settings.first) [x, y] = this.keepIn(seen.x, seen.y - 58);
    if (s === this.main) this.mainAt = [x, y];
    s.show(o, this.touch);
    s.place(x, y, dt);
  }
  private mainAt: [number, number] = [-999, -999];

  /** A red glow on the side he is on: it points to where he comes from when you do not see him. */
  private chased(world: World, p: Player, dt: number): void {
    const k = p.role === 'killer' || p.status !== 'up' || p.hiding >= 0 || world.killerWait > 0 || world.phase !== 'play' ? undefined
      : world.players.find((q) => q.role === 'killer' && q.status === 'up' && q.limp <= 0);
    const d = k ? dist(k, p) : 99;
    const turn = k ? -angleBetween(p.aim, Math.atan2(k.x - p.x, k.z - p.z)) : 0;
    const to = d < 11 && Math.abs(turn) > 0.65 ? 1 - Math.max(0, d - 3) / 9 : 0;
    this.near += (to - this.near) * (1 - Math.exp(-6 * dt));
    fade(this.stalk, this.near < 0.02 ? 0 : 0.25 + this.near * 0.65);
    if (this.near >= 0.02 && k) this.stalk.style.transform = `rotate(${turn}rad) scale(${1.1 - this.near * 0.14})`;
  }

  /** Only on the traitor's own screen: the lie flies to the friend, and the killer's face hangs over them for a while. */
  private lie(world: World, p: Player, dt: number): void {
    if (p.role !== 'traitor') return;
    const now = p.trick;
    if (now > this.trick + 5) {
      const friend = victim(world, p);
      if (friend) {
        this.told = { who: friend.id, until: this.time + 6 };
        this.home.querySelector('.lie')?.remove();
        const el = document.createElement('div');
        el.className = 'lie';
        el.innerHTML = `<div>${pic(`face-${world.killerLook}`)}</div>`;
        this.home.append(el);
        this.lieFrom = this.time;
        this.lieAt = [innerWidth / 2, innerHeight * 0.9];
        // It worked, wherever you were looking.
        this.say('yes');
      }
    }
    this.trick = now;
    if (!this.told) return;
    const el = this.home.querySelector<HTMLElement>('.lie');
    const q = world.players[this.told.who];
    if (!el || this.time > this.told.until || !q || q.status !== 'up') {
      el?.remove();
      this.told = undefined;
      return;
    }
    const s = this.eye.spot(q.x, q.y + 2.3, q.z);
    // Behind you it hangs in the middle, clear of the totem's words: those stand above, on an upright phone below.
    const to = s.behind ? innerHeight > innerWidth ? [innerWidth / 2, 96] : this.keepIn(innerWidth / 2, 0) : this.keepIn(s.x, s.y);
    const k = 1 - Math.exp(-(this.time - this.lieFrom < 0.7 ? 7 : 25) * dt);
    this.lieAt = [this.lieAt[0] + (to[0] - this.lieAt[0]) * k, this.lieAt[1] + (to[1] - this.lieAt[1]) * k];
    el.style.transform = `translate(${this.lieAt[0].toFixed(1)}px, ${this.lieAt[1].toFixed(1)}px)`;
  }
  private lieFrom = 0;
  private lieAt = [0, 0];
}
