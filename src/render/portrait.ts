/**
 * The face that pops up on the overlay: head and shoulders of one of the game's own bodies, acting for a second (react.ts
 * says when). It is drawn small, only while it shows, with the lights and shaders of the match, and read back into a little
 * canvas a frame or two later, so nothing waits for the card.
 */
import * as THREE from 'three';
import '../react.css';
import { type Moment, type Shown } from '../react';
import { settings } from '../settings';
import { makeBody, type Body } from './bodies';
import { Face, REST, SKIN, type Look } from './faces';
import { CHEST, HEAD } from './mould';
import { proportion } from './outfits';
import { EYE, pivots } from './person';
import { face } from './place';
import { PHONE, quality } from './quality';
import { folk } from './shade';
import { ownSkin } from './skin';
import { PLAIN } from './surface';
import { ahead } from './warm';
import { LOCK, heldBy } from './locks';
import { HAIR, finished } from './weights';

const { abs, exp, max, min, sin, PI } = Math;

// --- Acting ------------------------------------------------------------------------------------------------

/** Where the head is: down to the chest, round to their left, over to one side. `up`: shoulders. `near`: towards us. `shake`: how much it all trembles. */
interface Hold extends Partial<Look> { nod?: number; turn?: number; tip?: number; up?: number; near?: number; shake?: number }
type Pose = Required<Hold>;
const STILL: Pose = { ...REST, nod: 0, turn: 0, tip: 0, up: 0, near: 0, shake: 0 };
const PARTS = Object.keys(STILL) as (keyof Pose)[];

const wide = { wide: 1.12, tall: 1.3 };
const shut = { lid: 1, low: 1 };
/**
 * Each a few drawings and when they are reached: first the wind-up the other way, then more than all of it, then what stays.
 * `quick`: how fast the first ones come.
 */
const ACTS: Record<Moment, { quick: number; holds: [at: number, hold: Hold][] }> = {
  hurt: { quick: 34, holds: [
    [0, { ...wide, mouth: 0.2, up: 0.14, down: 0.2, turn: -0.12, near: 0.1 }],
    [0.07, { ...shut, wide: 1.12, slant: -0.6, arch: -0.16, mouth: 0.6, up: 0.16, down: 0.3, smile: -0.42, turn: 0.4, tip: 0.3, nod: 0.14 }],
    [0.3, { ...shut, wide: 1.12, slant: -0.6, arch: -0.14, mouth: 0.58, up: 0.1, down: 0.15, smile: -0.42, turn: 0.2, tip: 0.2, nod: 0.2, shake: 0.7 }],
    [0.8, { lid: 0.5, low: 0.3, slant: 0.5, mouth: 0.46, up: 0.07, down: 0.12, smile: -0.34, turn: 0.04, tip: 0.1, nod: 0.12, shake: 0.3 }],
  ] },
  terror: { quick: 30, holds: [
    [0, { lid: 0.3, nod: 0.1, near: 0.08 }],
    [0.08, { wide: 1.22, tall: 1.5, mouth: 0.22, up: 0.18, down: 0.26, nod: -0.16, near: -0.14 }],
    [0.26, { wide: 1.2, tall: 1.46, slant: 0.42, lid: 0.1, mouth: 0.44, up: 0.3, down: 0.62, smile: -0.2, nod: -0.2, tip: 0.07, near: 0.1, shake: 1 }],
    [0.95, { wide: 1.14, tall: 1.32, slant: 0.5, lid: 0.16, mouth: 0.42, up: 0.1, down: 0.18, smile: -0.36, nod: -0.06, tip: 0.05, shake: 0.8 }],
  ] },
  felled: { quick: 30, holds: [
    [0, { ...wide, mouth: 0.3, up: 0.24, down: 0.4, nod: -0.24 }],
    [0.16, { ...shut, slant: 0.5, arch: -0.12, mouth: 0.5, up: 0.16, down: 0.3, smile: -0.4, nod: -0.1, tip: -0.22, shake: 0.6 }],
    [0.6, { lid: 0.62, low: 0.2, slant: 0.75, mouth: 0.44, up: 0.06, down: 0.13, smile: -0.46, nod: 0.24, tip: -0.36, turn: -0.1, shake: 0.25 }],
    [1.2, { lid: 0.86, low: 0.3, slant: 0.7, mouth: 0.4, up: 0.04, down: 0.07, smile: -0.46, nod: 0.36, tip: -0.42, turn: -0.1 }],
  ] },
  lost: { quick: 9, holds: [
    [0, { lid: 0.45, slant: 0.7, mouth: 0.38, up: 0.06, down: 0.14, smile: -0.3, nod: 0.05, tip: 0.12 }],
    [0.55, { lid: 0.72, low: 0.2, slant: 0.6, mouth: 0.34, up: 0.04, down: 0.08, smile: -0.25, nod: -0.08, tip: 0.16 }],
    [0.95, { ...shut, slant: 0.35, arch: -0.3, mouth: 0.34, up: 0.03, down: 0.05, smile: -0.12, nod: 0.4, tip: 0.3 }],
  ] },
  saved: { quick: 20, holds: [
    [0, { lid: 0.7, low: 0.3, slant: 0.5, mouth: 0.3, up: 0.06, down: 0.1, nod: 0.3, tip: 0.2 }],
    [0.18, { wide: 1.1, tall: 1.24, mouth: 0.28, up: 0.18, down: 0.28, nod: -0.14 }],
    [0.5, { ...shut, arch: -0.6, mouth: 0.56, up: 0.05, down: 0.24, smile: 0.46, nod: -0.12, tip: -0.1 }],
    [1, { wide: 1.06, tall: 0.92, lid: 0.12, low: 0.34, mouth: 0.56, up: 0.04, down: 0.16, smile: 0.46, nod: 0.02, tip: -0.12 }],
  ] },
  joy: { quick: 22, holds: [
    [0, { lid: 0.5, low: 0.2, mouth: 0.3, up: 0.03, down: 0.03, nod: 0.18, near: -0.08 }],
    [0.12, { wide: 1.14, tall: 1.2, mouth: 0.56, up: 0.1, down: 0.5, smile: 0.4, nod: -0.26, tip: 0.12, near: 0.14 }],
    [0.45, { ...shut, arch: -0.75, mouth: 0.6, up: 0.06, down: 0.44, smile: 0.5, nod: -0.12, tip: -0.12, near: 0.06 }],
    [0.95, { wide: 1.08, tall: 0.86, low: 0.36, mouth: 0.6, up: 0.05, down: 0.32, smile: 0.5, nod: -0.04, tip: 0.1 }],
  ] },
  betrayed: { quick: 26, holds: [
    [0, { lid: 0.2, mouth: 0.34, up: 0.03, down: 0.03, smile: 0.15 }],
    [0.12, { wide: 1.16, tall: 1.44, mouth: 0.2, up: 0.05, down: 0.08, nod: -0.06, near: -0.12 }],
    [0.5, { wide: 1.14, tall: 1.4, slant: 0.4, lid: 0.12, mouth: 0.3, up: 0.16, down: 0.44, smile: -0.1, nod: -0.08, turn: 0.16, near: -0.1 }],
    [1.05, { wide: 1.08, tall: 1.12, lid: 0.36, low: 0.12, slant: -0.42, mouth: 0.44, up: 0.05, down: 0.08, smile: -0.42, nod: 0.1, turn: 0.04 }],
  ] },
  tempted: { quick: 12, holds: [
    [0, { tall: 1.14, mouth: 0.2, up: 0.05, down: 0.07 }],
    [0.3, { lid: 0.42, low: 0.3, dx: 0.55, mouth: 0.34, up: 0.03, down: 0.04, smile: -0.12, turn: 0.18, tip: 0.04 }],
    [0.85, { lid: 0.5, low: 0.36, slant: -0.24, dx: 0.6, mouth: 0.48, up: 0.03, down: 0.05, smile: 0.36, turn: 0.24, tip: 0.12, nod: 0.08 }],
    [1.35, { lid: 0.2, slant: 0.5, tall: 1.12, dx: -0.4, mouth: 0.4, up: 0.04, down: 0.05, smile: -0.34, turn: -0.16, tip: -0.03, shake: 0.4 }],
    [1.85, { lid: 0.46, low: 0.34, slant: -0.1, dx: 0.5, mouth: 0.42, up: 0.03, down: 0.05, smile: 0.1, turn: 0.14, tip: 0.05, nod: 0.05, shake: 0.2 }],
  ] },
  left: { quick: 22, holds: [
    [0, { ...wide, mouth: 0.2, up: 0.1, down: 0.12 }],
    [0.14, { wide: 1.12, tall: 1.28, slant: 0.7, lid: 0.18, mouth: 0.46, up: 0.26, down: 0.6, smile: -0.24, nod: -0.24, near: 0.16, shake: 0.4 }],
    [0.75, { lid: 0.34, slant: 0.85, mouth: 0.4, up: 0.12, down: 0.26, smile: -0.4, nod: -0.06, tip: 0.05, shake: 0.2 }],
    [1.2, { lid: 0.56, slant: 0.85, dy: -0.12, mouth: 0.5, up: 0.04, down: 0.05, smile: -0.6, nod: 0.26, tip: 0.12 }],
  ] },
  phew: { quick: 18, holds: [
    [0, { ...wide, mouth: 0.2, up: 0.05, down: 0.05, nod: -0.05, shake: 0.6 }],
    [0.3, { ...shut, arch: -0.5, mouth: 0.18, up: 0.12, down: 0.15, nod: -0.14, tip: 0.05 }],
    [0.75, { ...shut, arch: -0.5, mouth: 0.16, up: 0.09, down: 0.1, nod: 0.2, tip: 0.12 }],
    [1.05, { lid: 0.4, low: 0.24, slant: 0.2, mouth: 0.5, up: 0.04, down: 0.09, smile: 0.32, nod: 0.1, tip: 0.14 }],
  ] },
};
/** Shoulders go up with fright and pain, and come down with a sigh. */
const SHRUG: Partial<Record<Moment, [first: number, then: number]>> = { hurt: [0.05, 0.03], terror: [0.06, 0.05], betrayed: [0.03, 0], left: [0.04, -0.02], phew: [0.05, -0.02], saved: [0.03, 0], joy: [0.03, 0.01], felled: [0.02, -0.02] };

/** The light behind and beside them. */
const MOOD: Record<Moment, { key: string; rim: string; under?: number }> = {
  hurt: { key: '#ffc79a', rim: '#ff4a38' }, felled: { key: '#ffc79a', rim: '#ff4a38' }, terror: { key: '#d6e2ff', rim: '#ff4030' }, betrayed: { key: '#e6e0ff', rim: '#7f9be8' },
  lost: { key: '#a9c4ea', rim: '#7fa6e0' }, left: { key: '#bfd2f2', rim: '#6f98e0' }, tempted: { key: '#ffd9a8', rim: '#58ff6c', under: 1 },
  saved: { key: '#ffd29a', rim: '#ffb25c' }, joy: { key: '#ffd29a', rim: '#ffb25c' }, phew: { key: '#ffd8b0', rim: '#8fb4ea' },
};

// --- Head and shoulders ------------------------------------------------------------------------------------------

/** Only what a portrait shows of a body: its own points, so nobody else's shape hangs on them. */
function bust(g: THREE.BufferGeometry, from: number): THREE.BufferGeometry {
  const [pos, index] = [g.getAttribute('position'), g.index!];
  const { start } = g.drawRange;
  const end = min(index.count, start + g.drawRange.count);
  const place = new Map<number, number>();
  const list: number[] = [];
  for (let i = start; i < end; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (tri.every((v) => pos.getY(v) < from)) continue;
    for (const v of tri) {
      if (!place.has(v)) place.set(v, place.size);
      list.push(place.get(v)!);
    }
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const wide = a.itemSize;
    const data = new (a.array.constructor as Float32ArrayConstructor)(place.size * wide);
    for (const [old, now] of place) for (let k = 0; k < wide; k++) data[now * wide + k] = a.array[old * wide + k];
    out.setAttribute(name, new THREE.BufferAttribute(data, wide, a.normalized));
  }
  out.setIndex(list);
  out.userData.keep = true;
  return out;
}

class Bust {
  readonly root = new THREE.Group();
  readonly face: Face;
  /** Where the eyes are, and how large the head is from chin to crown. */
  readonly eyes: number;
  readonly size: number;
  readonly drops: THREE.Mesh[];
  private bones: THREE.Bone[];
  private rest: THREE.Vector3[];

  constructor(body: Body) {
    const f = finished(body.outfit);
    const e = body.outfit.eyes;
    this.eyes = proportion(body.outfit, [0, e.y, 0], true)[1];
    this.rest = pivots(f);
    this.bones = this.rest.map(() => new THREE.Bone());
    this.bones.forEach((b, i) => b.position.copy(this.rest[i]));
    const mesh = new THREE.SkinnedMesh(bust(body.geometry, f.neck - 0.3), ownSkin(body.material));
    mesh.frustumCulled = false;
    this.root.add(mesh, ...this.bones);
    mesh.bind(new THREE.Skeleton(this.bones, this.rest.map((r) => new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z))), new THREE.Matrix4());
    // `Face` makes the ovals of a shape once and keeps them there. These are the same.
    this.face = new Face(body, SHINE, this.eyes - f.neck, f.neck, false);
    this.bones[HEAD].add(this.face.eyes);
    this.face.ahead(MOVING);
    this.size = this.eyes - f.neck;
    this.drops = [0, 1, 2].map(() => {
      const drop = new THREE.Mesh(DROP, SHINE);
      drop.visible = false;
      this.bones[HEAD].add(drop);
      return drop;
    });
    this.root.visible = false;
  }

  pose(p: Pose, shrug: number, time: number): void {
    const { bones, rest } = this;
    const jolt = p.shake * 0.02;
    const nod = p.nod + jolt * sin(time * 61);
    const turn = p.turn + jolt * 1.4 * sin(time * 47 + 1);
    const tip = p.tip + jolt * sin(time * 53 + 2);
    // The neck gives a third of it, the rest is the head.
    bones[HEAD].position.copy(rest[HEAD]);
    bones[HEAD].position.y += shrug * 0.35;
    bones[HEAD].position.z += sin(p.nod) * this.size * 0.35 + p.near * 0.3;
    bones[HEAD].position.x -= sin(p.tip) * this.size * 0.25;
    bones[HEAD].rotation.set(nod, turn, tip, 'YXZ');
    bones[HAIR].position.copy(bones[HEAD].position).add(AT.copy(rest[HAIR]).sub(rest[HEAD]).applyEuler(bones[HEAD].rotation));
    bones[HAIR].rotation.copy(bones[HEAD].rotation);
    for (const [i, b] of bones.entries()) if (heldBy(i) !== HEAD && rest[i].y > rest[CHEST].y - 0.2) b.position.y = rest[i].y + (abs(rest[i].x) > 0.02 ? shrug : shrug * 0.4);
    bones[CHEST].rotation.set(p.near * 0.2, p.turn * 0.18, p.tip * 0.12);
    for (let i = LOCK; i < bones.length; i++) {
      bones[i].position.copy(bones[heldBy(i)].position);
      bones[i].rotation.copy(bones[heldBy(i)].rotation);
    }
  }

  /** Sweat runs down from the brow, one drop after the other. */
  sweat(age: number, on: boolean): void {
    for (const [i, drop] of this.drops.entries()) {
      const t = (age - 0.35 - i * 0.42) / 1.15;
      drop.visible = on && t > 0 && t < 1;
      if (!drop.visible) continue;
      const side = i % 2 ? -1 : 1;
      // It swells, then lets go.
      const run = t < 0.35 ? 0 : ((t - 0.35) / 0.65) ** 1.6;
      const s = this.face.skinAt(side * (1.62 + 0.12 * run + i * 0.08), 1.0 - 2.3 * run);
      drop.position.set(s.x, s.y, s.z + 0.004);
      const big = this.size * 0.052 * min(1, t * 5) * (1 - max(0, t - 0.85) * 5);
      drop.scale.set(big, big * (1.25 + 0.7 * min(1, run * 4)), big * 0.7);
    }
  }
}
const AT = new THREE.Vector3();
/** Not the eyes of the match themselves: what two scenes share is set up anew at every change between them. */
const SHINE = EYE.clone();
SHINE.onBeforeCompile = EYE.onBeforeCompile;
const MOVING = ownSkin(SKIN);
/** Round below and pointed above. */
const DROP = (() => {
  const g = new THREE.SphereGeometry(1, 14, 12);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > 0) { const k = 1 - 0.75 * y * y; p.setXYZ(i, p.getX(i) * k, y * 1.6, p.getZ(i) * k); }
  }
  g.computeVertexNormals();
  g.userData.keep = true;
  return g;
})();

// --- The picture --------------------------------------------------------------------------------------------------

/** The canvas is wider and higher than the round frame, so hats and hair reach out of it. */
const [ACROSS, OVER] = [1.5, 1.36];
const MOST = 300;
/** Drawings a second: the match goes on at its own speed. */
const RATE = 12;
/** Milliseconds a match waits at most for the first pictures of the faces. */
const READING = 1500;

/** Only the best quality has time for it. On phones the frame came up without a face in it: off until that is found. */
const able = () => !PHONE && ['high', 'ultra'].includes(quality.about.level);

interface Tools { renderer: THREE.WebGLRenderer; moon: THREE.DirectionalLight; ambient: THREE.HemisphereLight }

export class Portrait {
  readonly box = document.createElement('div');
  private canvas = document.createElement('canvas');
  private paper = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(20, ACROSS / OVER, 0.5, 12);
  private target?: THREE.WebGLRenderTarget;
  private lamps: THREE.PointLight[] = [];
  private busts = new Map<string, Bust>();
  private on?: Shown;
  private pose: Pose = { ...STILL };
  private shrug = 0;
  private image?: ImageData;
  private bytes?: Uint8Array;
  private waits = 0;
  private last = -1;
  /** Pixels across the frame. Asked for while loading and when the window changes: at a blow the page would have to lay itself out for it. */
  private wide = 132;
  private leaving: ReturnType<typeof setTimeout> | undefined;
  /** Milliseconds the last drawing took here. For tools. */
  cost = 0;

  constructor(private tools: Tools, parent: HTMLElement) {
    this.box.id = 'react';
    this.box.setAttribute('aria-hidden', 'true');
    this.box.innerHTML = '<div><i></i><s></s></div>';
    this.box.querySelector('s')!.append(this.canvas);
    this.box.style.setProperty('--across', String(ACROSS));
    this.box.style.setProperty('--over', String(OVER));
    this.box.hidden = true;
    parent.append(this.box);
    addEventListener('resize', () => this.measure());
    // As many lights as in a match, and the moon's shadow counted but never drawn: the shaders are the same.
    const moon = tools.moon.clone();
    moon.shadow = tools.moon.shadow.clone();
    Object.assign(moon.shadow, { autoUpdate: false, needsUpdate: false, intensity: 0 });
    moon.color.set('#a4bbea');
    moon.position.set(-3, 5, -4);
    const sky = tools.ambient.clone();
    sky.color.set('#566fa0');
    for (let i = 0; i < (PLAIN ? 3 : 6); i++) this.lamps.push(new THREE.PointLight('#fff', 0, 7.5, 1.7));
    this.scene.fog = new THREE.FogExp2('#24344c', 0.0001);
    this.scene.add(moon, moon.target, sky, ...this.lamps);
  }

  private measure(): void {
    this.wide = parseFloat(getComputedStyle(this.box).getPropertyValue('--d')) || 132;
  }

  /** While a match loads: everybody in it, and their shaders, off to the side. */
  async begin(looks: Iterable<string>): Promise<void> {
    this.hide(true);
    if (!settings.faces || !able()) return;
    const { renderer } = this.tools;
    for (const key of new Set(looks)) if (!this.busts.has(key)) {
      const body = makeBody(key);
      if (!body.ready) continue;
      const b = new Bust(body);
      this.busts.set(key, b);
      this.scene.add(b.root);
      await new Promise((done) => setTimeout(done));
    }
    if (!this.busts.size) return;
    this.measure();
    await ahead(renderer, this.scene, this.camera, this.sheet());
    // Everybody once as they will be drawn: the first time their shape and clothes go to the card, which in a match is a jolt.
    // With all that moves in a face, lids, mouth and sweat: at rest none of that is drawn, and the first blow paid for it.
    const from = performance.now();
    for (const b of this.busts.values()) {
      Object.assign(this.pose, STILL, { lid: 0.5, low: 0.3, mouth: 0.4, up: 0.1, down: 0.2 });
      this.draw(b, 'tempted', 1.3, 0);
      do await new Promise((done) => setTimeout(done)); while (this.waits > 2 && performance.now() - from < READING);
      // The card does not say that a picture is there: no match waits for that.
      if (this.waits > 2) return;
    }
  }

  /** What it is drawn on, as large as it shows. */
  private sheet(): THREE.WebGLRenderTarget {
    return this.paperOf(min(MOST / ACROSS, Math.round(this.wide * min(devicePixelRatio, PLAIN || quality.now.size < 0.8 ? 1.5 : 2))));
  }

  private paperOf(size: number): THREE.WebGLRenderTarget {
    const [w, h] = [Math.round(size * ACROSS), Math.round(size * OVER)];
    if (this.target?.width === w && this.target.height === h) return this.target;
    this.target?.dispose();
    this.target = new THREE.WebGLRenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8' });
    // Drawn as if straight onto the page: ready colours, and on phones the very shaders of the match.
    (this.target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.canvas.width = w;
    this.canvas.height = h;
    this.image = this.paper.createImageData(w, h);
    this.bytes = new Uint8Array(this.image.data.buffer);
    return this.target;
  }

  /** `look`: whose face. `from`: the little portrait it grows out of, if there is one. */
  update(shown: Shown | undefined, look: string, own: boolean, dt: number, time: number, from?: DOMRect): void {
    if (shown !== this.on) {
      this.on = shown;
      if (!shown) return this.hide();
      // The quality may have been turned down since the match was loaded.
      if (!this.busts.has(look) || !able()) return this.hide(true);
      clearTimeout(this.leaving);
      Object.assign(this.pose, STILL, ACTS[shown.what].holds[0][1]);
      this.shrug = 0;
      this.last = -1;
      this.paper.clearRect(0, 0, this.canvas.width, this.canvas.height);
      const { box } = this;
      box.dataset.what = shown.what;
      box.dataset.side = own ? 'own' : 'friend';
      box.style.setProperty('--from', from && from.width ? `${Math.round(from.left + from.width / 2)}px` : '');
      box.classList.remove('gone');
      // It opens with the first picture, never empty.
      box.classList.add('wait');
      box.hidden = false;
      face.box = own ? undefined : box.getBoundingClientRect();
    }
    if (!shown || !this.busts.has(look)) return;
    this.act(shown.what, time - shown.at, dt);
    if (time >= this.last && time - this.last < 1 / RATE - 1e-4) return;
    this.last = time;
    this.draw(this.busts.get(look)!, shown.what, time - shown.at, time);
  }

  private hide(now = false): void {
    if (this.box.hidden) return;
    face.box = undefined;
    clearTimeout(this.leaving);
    if (now) { this.box.hidden = true; return; }
    this.box.classList.add('gone');
    this.leaving = setTimeout(() => (this.box.hidden = true), 240);
  }

  private act(what: Moment, age: number, dt: number): void {
    const { quick, holds } = ACTS[what];
    let n = 0;
    while (n < holds.length - 1 && age >= holds[n + 1][0]) n++;
    const hold = holds[n][1];
    // The last ones settle.
    const k = 1 - exp(-quick * (n > 1 ? 0.45 : 1) * dt);
    for (const part of PARTS) this.pose[part] += ((hold[part] ?? STILL[part]) - this.pose[part]) * k;
    const [first, then] = SHRUG[what] ?? [0, 0];
    this.shrug += ((age < 0.6 ? first : then) - this.shrug) * (1 - exp(-(age < 0.6 ? 26 : 7) * dt));
  }

  private draw(b: Bust, what: Moment, age: number, time: number): void {
    if (this.waits > 2) return;
    const began = performance.now();
    const { renderer } = this.tools;
    const to = this.sheet();
    const { pose, lamps } = this;
    b.pose(pose, this.shrug, time);
    b.face.show(pose);
    b.sweat(age, what === 'tempted' || (what === 'terror' && age > 0.2));
    b.root.visible = true;

    // The lens: the eyes a little above the middle of the round frame, the chin and a bit of shoulder inside it.
    const u = b.size;
    const room = u * 2.95 * OVER;
    const away = room / 2 / Math.tan((this.camera.fov * PI) / 360);
    this.camera.position.set(0, b.eyes - u * 0.02, away);
    this.camera.lookAt(0, b.eyes + u * (1.475 * (OVER - 1) - 0.13), 0);
    const { key, rim, under } = MOOD[what];
    const place = (i: number, x: number, y: number, z: number, color: string, power: number) => {
      const l = lamps[i];
      if (!l) return;
      l.position.set(x, b.eyes + y, z);
      l.color.set(color);
      l.intensity = power;
    };
    place(0, -0.75, 0.55, 1.05, key, 12);
    place(1, 0.95, under ? -0.7 : 0.35, under ? 0.7 : -0.75, rim, under ? 9 : 15);
    place(2, 0.9, 0, 1.2, '#7f9cd8', 3);
    place(3, -0.95, 0.4, -0.8, rim, 11);
    place(4, 0, 1.2, -0.7, '#a9c4ff', 5);
    place(5, 0, 0, 0, '#fff', 0);

    const before = renderer.getRenderTarget();
    const [exposure, auto] = [renderer.toneMappingExposure, renderer.shadowMap.autoUpdate];
    const alpha = renderer.getClearAlpha();
    // Nobody stands in the light of a portrait.
    const others = folk.slice();
    folk.fill(0);
    renderer.toneMappingExposure = 1.75;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
    b.root.visible = false;
    this.waits++;
    const { image, bytes, on: shown } = this;
    void renderer.readRenderTargetPixelsAsync(to, 0, 0, to.width, to.height, bytes!).then(() => {
      if (image !== this.image || this.box.hidden || shown !== this.on) return;
      this.paper.putImageData(image!, 0, 0);
      this.box.classList.remove('wait');
    }, () => undefined).finally(() => this.waits--);
    renderer.setRenderTarget(before);
    renderer.setClearAlpha(alpha);
    renderer.shadowMap.autoUpdate = auto;
    renderer.toneMappingExposure = exposure;
    folk.set(others);
    this.cost = performance.now() - began;
  }
}
