/**
 * Signs on the things themselves: a warm rim on what can be used, the key that does it, a picture of what will happen or
 * of what is missing, and an answer to every press. What is possible comes from sim/offer.ts. With nothing near it costs nothing.
 */
import '../interact.css';
import * as THREE from 'three';
import { dotY } from '../dot';
import { upon } from '../sim/prowl';
import { radioRoute } from '../hud-ways';
import { icon as portrait } from '../hud-icons';
import { act, actAt, pictured } from '../acts';
import { did, knows } from '../known';
import { TRICKS, type GameEvent, type Player, type SoundName, type World } from '../sim/game';
import { posing } from '../sim/gimmick';
import { lying, swallowing } from '../sim/meal';
import { HANDLES } from '../sim/knots';
import { handleOf } from './knots';
import { HIDING_SPOTS, LOCKS, dist } from '../sim/island';
import { angleBetween, reach, type Input } from '../sim/move';
import { forNothing, vain } from '../note';
import { carryOffer, handOffer, lessonOf, mainOffer, ownOffer, refusal, seeming, victim, wordOf, type Key, type Offer, type Refusal, type Thing } from '../sim/offer';
import { blowAt, worksAt, inVain } from '../sim/vaults';
import { SIGN_NAMES, icon as sign, type IconName } from '../ui';
import { capOf, capsOf, keyOf, settings, type Deed } from '../settings';
import { shapeOf } from './land';
import { makesWay } from './surface';
import { thrifty } from './thrift';
import { fade } from '../fade';
import { HIGH, Mover, corner, quiet, up, watchWords, words, type Box, type Spot } from './place';

/** What can be lit, and where things are on screen. View gives this. */
export interface Touchables {
  scene: THREE.Scene;
  items: THREE.Object3D[];
  props: THREE.Object3D[];
  people: { root: THREE.Object3D }[];
  names?: THREE.Object3D[];
  /** Drums, covers and gates of the locked houses. */
  lock?(id: number): THREE.Object3D | undefined;
  /** A rope loop under its leaves. */
  noose?(id: number): THREE.Object3D | undefined;
}
interface Eye {
  touchables: Touchables;
  camera: THREE.Camera;
  spot(x: number, y: number, z: number): { x: number; y: number; behind: boolean };
  speak(): void;
}

/** The finger's dot. What a key says is printed on it (ui.ts), everything else is on the sheet (acts.ts), and faces are portraits. */
const TAP = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-width="4" opacity=".55"/><circle cx="24" cy="24" r="8" fill="currentColor"/></svg>';
const pic = (name: string) => act(name) ?? ((SIGN_NAMES as string[]).includes(name) ? sign(name as IconName) : portrait(name));

const DEED: Record<Key, Deed> = { E: 'KeyE', F: 'KeyF', G: 'KeyG', Space: 'Space', hit: 'Click', grab: 'Grab' };
/** The space bar is drawn, not written. */
const bar = (key: Key) => key === 'Space' && keyOf('Space') === 'Space';
/** Grabbing has a key and a button of the mouse, and its sign shows both. */
const capFor = (key: Key) => (bar(key) ? '' : key === 'grab' ? capsOf('Grab', pic).join('<i>/</i>') : capOf(DEED[key], pic));
/** It takes time or many presses. */
const slow = (o: Offer) => !!o.hold || o.share !== undefined;
/** What gets you out of a chase. Its sign may stay while you are in one, and looking at it is not yet knowing it. */
const SAVES = new Set(['lob', 'hurl', 'musket', 'spark', 'devour']);
/** This long on the screen counts as once. */
const SEEN = 6;
/** What you cannot do without: only using the key teaches it, not looking at it. */
const NEEDED = new Set(['door', 'lantern']);
/** Nearby hands may be busy too. A pickup beside a rescue must not finish the rescue. */
function finishes({ does, uses, on, hold }: Offer, sound: SoundName): boolean {
  switch (sound) {
    case 'pickup': return (does === 'take' && uses !== 'snare') || (does === 'heart' && uses === 'bandage') || does === 'lantern';
    case 'install': return does === 'boat' && !hold;
    case 'unlock': return does === 'cake' || (on.kind === 'item' && (hold || does === 'turn' || does === 'pull'));
    case 'eat': return does === 'totem' || (does === 'heart' && uses === 'cake');
    case 'revive': return does === 'heart' && (on.kind === 'person' || uses === 'bandage');
    case 'snap': return uses === 'snare';
    case 'hide': return does === 'hide' || does === 'door' || does === 'search' || does === 'cannon' || does === 'balloon';
    case 'boo': return does === 'ghost' || does === 'hurl';
    default: return false;
  }
}
const RING = 2 * Math.PI * 26;
/** What takes many presses has a ring in pieces. */
const PIECES = 8;
const GAP = 8;
const PIECE = RING / PIECES - GAP;

/** A thin warm line round a thing. The same few meshes go to whatever is in reach. */
class Rim {
  private uniforms = { color: { value: new THREE.Color() }, power: { value: 0 }, wide: { value: 0.0028 }, back: { value: 0.7 } };
  /** The thing once more, a little larger and a little further away: only the line round its outside shows, never its face. */
  private material = new THREE.ShaderMaterial({
    uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform float wide, back;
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
        vec4 deep = projectionMatrix * vec4(seen.xy, seen.z - back, 1.0);
        gl_Position.z = deep.z / deep.w * gl_Position.w;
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

  /** So far behind the thing the line lies. Before a wall it has to be near, or it is in the wall. */
  set back(metres: number) { this.uniforms.back.value = metres; }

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
  private fresh = true;
  readonly mover = new Mover();
  shown = false;

  constructor(home: HTMLElement) {
    this.box.className = 'cue';
    this.box.innerHTML = '<div><svg class="ring" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26"/><circle class="fill" cx="32" cy="32" r="26"/></svg><span></span><em></em><u></u><kbd></kbd><p></p><q></q></div>';
    this.ring = this.box.querySelector('.fill')!;
    this.ring.style.strokeDasharray = String(RING);
    this.box.hidden = true;
    home.append(this.box);
  }

  show(o: Offer, touch: boolean): void {
    // The first times a word says what the picture means. On a phone the button says it.
    const word = o.seats ? o.text : touch || !o.text || knows(lessonOf(o)) ? '' : wordOf(o);
    const is = [word, capFor(o.key), o.key, o.does, o.uses, o.lacks, o.extra, o.dark, o.hold, o.goes, o.behind, o.pips, o.ticks, o.seats, o.drop].join();
    if (is !== this.made) {
      this.made = is;
      const [, picture, uses, lacks, cap, row, says] = this.box.firstElementChild!.children as unknown as HTMLElement[];
      says.textContent = word;
      // Half as wide as it is, near enough: measuring it would cost a layout.
      this.word = word.length * 6;
      const [big, small] = pictured(o);
      picture.innerHTML = pic(big);
      uses.innerHTML = small && pic(small);
      lacks.innerHTML = o.lacks ? `<i>${pic(o.lacks)}</i>` : '';
      cap.innerHTML = touch ? TAP : capFor(o.key);
      cap.dataset.key = o.key === 'Space' && !bar(o.key) ? '' : o.key;
      this.box.classList.toggle('ticks', !!o.ticks);
      this.box.classList.toggle('radio', !!o.seats);
      this.box.classList.toggle('put-down', !!o.drop);
      if (o.drop && !touch) says.insertAdjacentHTML('beforeend', ` · ${capFor('G')} Drop`);
      row.innerHTML = o.seats ? radioRoute(o.seats, o.ticks, o.uses === 'wrench') : o.behind?.map((f) => `<i>${pic(f)}</i>`).join('') ?? (o.pips ? Array.from({ length: o.pips[1] }, (_, i) => `<b>${pic(i < o.pips![0] ? 'heart' : 'lost')}</b>`).join('') : '');
      this.box.dataset.lacks = o.lacks ? (o.extra ? 'extra' : 'need') : '';
      this.box.classList.toggle('dark', !!o.dark);
      this.box.classList.toggle('hold', !!o.hold);
      this.box.classList.toggle('goes', !!o.goes);
      // Again and again: the ring is in pieces, one press after the other. Holding fills one whole ring.
      this.again = !o.hold && !o.goes && (o.share !== undefined || o.does === 'jump');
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

  /** On its thing, or in `rest` while that is not free. */
  place(thing: Spot | undefined, rest: [number, number], never: Box[], dt: number): void {
    const m = this.mover;
    m.step(thing, rest, innerWidth, innerHeight, never, this.fresh, dt, this.word);
    this.fresh = false;
    this.box.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`;
    // Small and quiet at the side of the picture, whole where you look. A little apart, so that it does not flicker.
    const off = !thing || m.away ? 0 : Math.hypot(m.x - innerWidth / 2, m.y - dotY()) / Math.min(innerWidth, innerHeight);
    const far = off > (this.far ? 0.3 : 0.36);
    if (far !== this.far) this.box.classList.toggle('far', (this.far = far));
  }
  private far = false;
  private word = 0;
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
    this.no.box.classList.add('lack');
    this.home.insertAdjacentHTML('beforeend', `<svg id="stalk" viewBox="-100 -100 200 200" aria-hidden="true"><path d="M-44 -82A93 93 0 0 1 44 -82A124 124 0 0 0 -44 -82Z"/></svg>`);
    this.stalk = this.home.querySelector('#stalk')!;
    this.rim.enter(eye.touchables.scene);
  }

  begin(): void {
    watchWords();
    for (const s of [this.main, this.own, this.hand, this.no]) s.hide();
    this.home.querySelectorAll('.burst, .lie').forEach((e) => e.remove());
    this.rim.forget();
    this.offers = [];
    this.last = this.told = this.noAt = this.empty = undefined;
    this.raising = false;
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
    const full = p.carry >= 0 || p.grip >= 0;
    const handPress = (input.drop && full) || (input.act && (full || p.cooldown <= 0)) || (input.grab && !this.grabbing && hand?.key === 'grab');
    const food = input.feed && p.role === 'survivor' && p.food > 0;
    if ((input.tapUse && main?.key === 'E') || (input.feed && own) ||
        ((handPress || food) && world.phase === 'play' && p.status === 'up' && p.limp <= 0 && p.hiding < 0)) this.say('press');
    if (input.use) this.held += 1 / 60;
    else {
      // Let go too early: show that it wants holding.
      if (this.held > 0 && this.held < 0.5 && main?.hold) this.main.play('longer');
      this.held = 0;
    }
    if (main?.key === 'E' && (input.tapUse || (input.use && main.hold))) Object.assign(this, { last: main, pressed: this.time });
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
    if (world.items[p.carry]?.kind === 'musket' && (input.act || (input.grab && !this.raising))) this.refuse(world, p, input.act ? 'hit' : 'grab');
    this.raising = input.grab;
    if (input.grab && p.grip < 0 && hand?.key === 'grab') this.grabbing = lessonOf(hand);
    if (this.grabbing && p.grip >= 0) did(this.grabbing);
    if (p.grip >= 0 || !input.grab) this.grabbing = '';
  }
  private raising = false;
  private grabbing = '';

  /** Hitting a gate that does not give: the sign shakes at what would open it. */
  private vain(world: World, p: Player): void {
    const b = p.role === 'killer' || p.carry >= 0 || p.status !== 'up' ? undefined : blowAt(world, p);
    if (b?.on !== 'gate' || !inVain(world.vaults![b.vault])) return;
    const l = LOCKS[b.vault];
    const until = this.time + 1.1;
    if (this.no.shown) this.noUntil = until;
    else this.showNo({ at: { ...worksAt(l), y: l.y + 1.72 }, lacks: l.kind === 'slides' ? 'push' : l.kind === 'bells' ? 'play' : l.kind === 'plates' ? 'weight' : 'turn' }, 'E');
  }

  private refuse(world: World, p: Player, key: Key): void {
    if (key in forNothing) forNothing[key as keyof typeof forNothing]++;
    if (this.time - this.refused < 0.35) return;
    // Even on the first frame in reach, answer with the route, never a generic cross.
    if (key === 'E' && world.out && mainOffer(world, p)?.seats) {
      this.no.hide();
      this.refused = this.time;
      return this.main.play('no');
    }
    const why = refusal(world, p, key);
    if (!why) return;
    // A face is somebody's look: who it was does not matter.
    vain(`${key} ${why.on?.kind === 'item' ? seeming(world, p)[why.on.id].kind : why.on?.kind ?? 'nothing'}${why.lacks ? `, ${why.lacks.replace(/^face-\d+$/, 'somebody')}` : ''}`);
    this.refused = this.time;
    this.flash = 1;
    this.say('no');
    // Behind the loading picture keys are heard already, and nothing has a body yet.
    const thing = why.on?.kind === 'item' && this.body(why.on);
    if (thing) thing.userData.jolt = this.time + 0.25;
    // What is missing, or which key it wants instead, is on the sign already.
    if (this.main.shown && (this.offers[0]?.lacks || this.offers[0]?.ticks || this.offers[0]?.key === 'hit') && key === 'E') return this.main.play('no');
    this.showNo(why, key);
  }

  private showNo(why: Refusal, key: Key): void {
    this.noAt = why.at;
    this.no.hide();
    // Not armed yet is a matter of time, not of a key.
    const does = why.lacks === 'lock' && !why.on ? 'wait' : why.lacks || 'close';
    // A bandage when you are well: you have all your hearts.
    const well = does === 'heart';
    // Your hands are full: what they hold does not matter, put it down.
    const hands = why.full && actAt(does) >= 0 && !['wait', 'close', 'heart', 'coconut', 'people'].includes(does);
    // The key that empties them, not the one that did nothing. A phone has a button for it all the time.
    const drop = hands && !this.touch;
    this.noUntil = this.time + (drop ? 2 : 1.1);
    this.no.show({ key: drop ? 'G' : key, on: why.on ?? { kind: 'self', id: 0 }, at: why.at ?? { x: 0, y: 0, z: 0 }, does: hands ? 'hands' : does, uses: does === 'wait' || does === 'close' || well ? undefined : 'close', pips: well ? [3, 3] : undefined, text: drop ? 'Drop' : '' }, this.touch);
    this.no.box.classList.toggle('drops', drop);
    this.no.box.classList.toggle('full', does === 'wait' || !well && (!!why.full || !why.lacks));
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
    if (!p || !this.last || !finishes(this.last, e.name) || dist(e, p) > 6 || this.time - this.pressed > 0.9) return;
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
    if (this.touch && this.last.hold) navigator.vibrate?.(25);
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
    this.never = this.keepOff(world, p);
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
      // In a chapter bushes have a step of their own, and its sign says when to use his trick.
      if (o && p.role === 'killer' && world.lesson && !world.lesson.free && (o.key === 'F' || (o.does === 'search' && world.lesson.step !== 'search') || (o.key === 'hit' && (world.lesson.step === 'lure' || (world.lesson.step === 'leap' && !posing(p)))))) return undefined;
      if (!o || (!o.seats && chased && o.key !== 'Space' && !SAVES.has(o.lesson!))) return undefined;
      // What you know shows only while it fills, or when there is something else to say.
      return o.seats || !knows(lessonOf(o)) || o.lesson === 'devour' || (o.share ?? 0) > 0 || o.lacks || o.ticks || o.key === 'Space' ? o : undefined;
    };
    // One sign at a time. A refusal takes the place, then stealing (E beside a ready boat is known to everybody), then what E does.
    const steals = own?.does === 'steal' && !(p.hold > 0) ? own : undefined;
    this.hang(this.main, this.no.shown || news(steals) ? undefined : news(main), p, dt);
    // A bush behind your back must not take the sign off the crate in front of you.
    // Only a fallen friend is worth two: help them here, or carry them off first.
    const carry = main?.does === 'heart' && main.on.kind === 'person' ? carryOffer(world, p) : undefined;
    const hand = carry ?? (main && this.main.shown ? undefined : handOffer(world, p));
    this.offers = [main, own, hand];
    // A trap lies nowhere yet: its picture is the one in the corner.
    const mine = news(steals) ?? (steals || this.main.shown || ((p.role === 'killer' || own?.dark) && own?.on.kind === 'self') ? undefined : news(own));
    this.hang(this.own, this.no.shown ? undefined : mine, p, dt);
    // On a phone the button itself shows the ball, and a sign here would lie on the aim.
    this.hang(this.hand, this.no.shown || this.own.shown ? undefined : this.touch && hand?.does === 'ball' ? undefined : news(hand), p, dt, carry && this.main.shown ? 112 : 0);
    for (const [s, o] of [[this.main, main], [this.own, mine], [this.hand, hand]] as const) {
      // Only what you may do or leave: a key you need stays until you have pressed it.
      if (!s.shown || !o || (o.on.kind !== 'self' && o.key !== 'F' && o.lesson !== 'carry')) continue;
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
        this.no.place(this.noAt && this.eye.spot(this.noAt.x, this.noAt.y, this.noAt.z), quiet(innerWidth, innerHeight, this.touch), this.never, dt);
      }
    }
    const shown = [this.no, this.main, this.own, this.hand].find((s) => s.shown);
    Object.assign(up, { on: !!shown, x: shown?.mover.x ?? 0, y: (shown?.mover.y ?? 0) - HIGH / 2 });
    // In reach it is bright. A few steps off, and looked at, only a hint.
    const lit = hand?.on.kind === 'prop' ? hand.on : main && main.on.kind !== 'self' && main.on.kind !== 'boat' ? main.on : own?.on.kind === 'prop' ? own.on : undefined;
    // Whoever comes with the totem sees at once who lies there, and everybody near who it is that it eats.
    const eaten = p.role !== 'killer' && !lit ? swallowing(world) : undefined;
    // Before the last of him is in: the line must not stay on its teeth.
    const prey = eaten ? (eaten.under < 0.52 ? eaten : undefined) : (lit || p.role === 'killer' || world.lesson || world.items[p.carry]?.kind !== 'totem' ? undefined : lying(world));
    const hint = lit ?? (prey && p.status === 'up' && dist(p, prey) < 9 ? { kind: 'person', id: prey.id } as Thing : this.ahead(world, p));
    this.rim.back = eaten ? 0.12 : 0.7;
    const body = hint && this.body(hint);
    this.rim.show(hint && body ? `${hint.kind}${hint.id}` : '', body, lit ? (lit.kind === 'item' || lit.kind === 'prop' ? 1.2 : 0.75) + this.flash : prey ? (eaten ? 0.55 : 0.7) : 0.45, this.flash > 0.05 ? '#9fb0c8' : hint?.kind === 'item' && world.items.find((i) => i.id === hint.id)?.kind === 'totem' ? '#6a4c30' : '#ffb45e', dt, time);
  }

  /** Look nearby first. Further away only a pickup straight ahead catches the light. */
  private ahead(world: World, p: Player): Thing | undefined {
    if (p.status !== 'up' || p.hiding >= 0 || p.limp > 0 || world.phase !== 'play') return undefined;
    let best = 0.22;
    let found: Thing | undefined;
    let far: Thing | undefined, narrow = 0.12;
    const look = (o: { x: number; y: number; z: number }, kind: Thing['kind'], id: number) => {
      const d = reach(p, o);
      if (d > 11 || (d > 7 && kind !== 'item')) return;
      const off = Math.abs(angleBetween(p.aim, Math.atan2(o.x - p.x, o.z - p.z)));
      if (d > 7) {
        if (off < narrow) [narrow, far] = [off, { kind, id }];
      } else if (off < best) [best, found] = [off, { kind, id }];
    };
    for (const i of seeming(world, p)) {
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
    return found ?? far;
  }

  private body(on: Thing): THREE.Object3D | undefined {
    const { items, props, people } = this.eye.touchables;
    // Of a riddle, the log or pointer you would move (offer.ts numbers them).
    if (on.kind === 'item' && on.id >= HANDLES) {
      const part = items[Math.floor((on.id - HANDLES) / 10)];
      return handleOf(part, on.id % 10) ?? part;
    }
    if (on.kind === 'item') return items[on.id];
    if (on.kind === 'prop') return props[on.id];
    if (on.kind === 'person') return people[on.id]?.root;
    if (on.kind === 'vault') return this.eye.touchables.lock?.(on.id);
    if (on.kind === 'noose') return this.eye.touchables.noose?.(on.id);
    if (on.kind !== 'spot') return undefined;
    // A bush that makes way for the camera has no edge to light: the light would stand there alone.
    const spot = HIDING_SPOTS[on.id];
    // A light round every leaf of a tree is no line round a thing.
    if (spot.kind === 'perch') return undefined;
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

  /** `aside`: so many pixels to the right of its thing, where another sign hangs already. */
  private hang(s: Sign, offer: Offer | undefined, p: Player, dt: number, aside = 0): void {
    // Who would stay behind lights up in the row of heads beside the countdown (hud.ts).
    const o = offer?.behind ? { ...offer, behind: undefined } : offer;
    // On a phone the big button shows it, and the thing glows. Only what the button cannot say hangs here.
    if (!o || (this.touch && !o.lacks && !o.pips && !o.seats)) return s.hide();
    s.box.classList.toggle('bare', this.touch && !o.seats);
    // Held fast you need it at once, and from inside a bush there is nothing to stand it on: both wait beside the middle.
    const inside = o.key === 'Space' || p.hiding >= 0 || o.does === 'ball' || (o.on.kind === 'boat' && dist(p, o.at) < 3.5);
    const self = !inside && o.on.kind === 'self' && !o.lesson && o.does !== 'lantern';
    s.show(o, this.touch);
    const thing = this.eye.spot(o.at.x, o.at.y, o.at.z);
    s.place(inside || self ? undefined : { ...thing, x: thing.x + aside }, self && !this.touch ? corner(innerHeight) : quiet(innerWidth, innerHeight, this.touch), this.never, dt);
  }
  private never: Box[] = [];

  /** What no sign may cover: your own body, and every face close by. */
  private keepOff(world: World, p: Player): Box[] {
    const list: Box[] = [...words], { names } = this.eye.touchables;
    if (!settings.first && p.hiding < 0) {
      const [a, b] = [this.eye.spot(p.x, p.y + (p.role === 'killer' ? 2.3 : 1.8), p.z), this.eye.spot(p.x, p.y, p.z)];
      const half = (b.y - a.y) * (p.role === 'killer' ? 0.34 : 0.27);
      if (!a.behind && !b.behind) list.push({ left: a.x - half, right: a.x + half, top: a.y, bottom: Math.max(b.y, innerHeight) });
    }
    for (const q of world.players) {
      if (q === p || q.hiding >= 0 || dist(q, p) > 14 || q.status === 'ghost') continue;
      const tall = q.status === 'down' ? 1.15 : q.role === 'killer' ? 2.35 : 1.75;
      const [a, b] = [this.eye.spot(q.x, q.y + tall, q.z), this.eye.spot(q.x, q.y + tall - 0.4, q.z)];
      const half = (b.y - a.y) * 0.6;
      if (a.behind || b.behind) continue;
      list.push({ left: a.x - half, right: a.x + half, top: a.y, bottom: b.y });
      // Their name is as large on the screen near and far (view.ts).
      const tag = names?.[q.id], name = tag?.visible ? this.eye.spot(tag.position.x, tag.position.y, tag.position.z) : undefined;
      if (name && !name.behind) list.push({ left: name.x - 75, right: name.x + 75, top: name.y - 20, bottom: name.y + 20 });
    }
    return list;
  }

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
    // Stealing starts the same clock for longer. It tells on nobody.
    if (now > this.trick + 5 && now <= TRICKS.whisper) {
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
