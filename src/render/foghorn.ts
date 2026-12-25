/**
 * The horn of the cargo ship (sim/cargo.ts): two brass pipes on the roof of the bridge, the rope below them, and a gauge beside it whose
 * hand climbs while the steam rises. Steam leaks from the pipes meanwhile, and stands over the ship when they blow.
 */
import * as THREE from 'three';
import { BLOWS, STEAM, blows, rising, spent } from '../sim/cargo';
import type { World } from '../sim/game';
import { ROPES } from '../sim/island';
import { Clay } from './clay';
import { GLOW_MAP } from './sky';
import { CANVAS, IRON } from './patterns';

const BRASS = '#b08a3e';
const DARK = '#2f2b28';
const RED = new THREE.Color('#ff3a24');
const WARM = new THREE.Color('#ffb14a');
const PUFFS = 14;
const soft = (from: number, to: number, speed: number, dt: number) => from + (to - from) * (1 - Math.exp(-speed * dt));

/** The face of the gauge: white, with a red end. */
function dial(): THREE.Texture {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }).getContext('2d')!;
  c.fillStyle = '#e9e0c8';
  c.fillRect(0, 0, 128, 128);
  c.translate(64, 64);
  c.lineWidth = 13;
  c.strokeStyle = '#c4311f';
  c.beginPath();
  c.arc(0, 0, 44, -0.35, Math.PI * 0.25);
  c.stroke();
  c.fillStyle = '#221d19';
  for (let i = 0; i <= 10; i++) {
    c.save();
    c.rotate(Math.PI * (0.75 + 0.15 * i));
    c.fillRect(36, -2, i % 5 ? 10 : 17, i % 5 ? 3 : 5);
    c.restore();
  }
  const t = new THREE.CanvasTexture(c.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class FogHorn {
  readonly root = new THREE.Group();
  readonly sparks: { x: number; y: number; z: number; power: number; color?: THREE.Color }[] = [];
  private rope = new THREE.Group();
  private grip = new THREE.MeshStandardMaterial({ color: '#b3402f', roughness: 0.7, emissive: WARM.clone(), emissiveIntensity: 0 });
  private face = new THREE.MeshStandardMaterial({ map: dial(), roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.25 });
  private hand = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.105, 0.01).translate(0, 0.04, 0), new THREE.MeshStandardMaterial({ color: '#1a1512' }));
  private pipes = new THREE.Group();
  private puffs: { at: THREE.Sprite; age: number; long: number; drift: number }[] = [];
  private next = 0;
  private needle = 0;
  private pull = 0;

  constructor() {
    const r = ROPES[0];
    this.root.position.set(r.x, r.y, r.z);
    this.root.rotation.y = r.turn;
    const c = new Clay(131);
    c.tube([[0, 0, 0], [0, -1.05, 0]], 0.02, { color: '#c0a873', pattern: CANVAS, sides: 7 });
    const knot = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.17, 6, 12), this.grip);
    knot.position.y = -1.2;
    knot.castShadow = true;
    this.rope.add(c.mesh(), knot);
    this.rope.position.set(0, 2.95, 0);
    // The gauge, on the front wall beside it, and the pipe up from there.
    const g = new Clay(132);
    g.tube([[0.35, 0.2, 0.62], [0.35, 3.3, 0.62]], 0.045, { color: BRASS, pattern: IRON, sides: 8 });
    g.at([0.35, 1.72, 0.56], [-Math.PI / 2, 0, 0], () => g.lathe([0, 0, 0], [[0, -0.02], [0.2, -0.02], [0.2, 0.05], [0.165, 0.05], [0.165, 0.02], [0, 0.02]], 24, { color: BRASS, pattern: IRON }));
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.165, 24), this.face);
    face.position.set(0.35, 1.72, 0.534);
    face.rotation.y = Math.PI;
    this.hand.position.set(0.35, 1.72, 0.522);
    this.hand.rotation.y = Math.PI;
    // On the roof: a long pipe and a short one, their mouths over the bow.
    const h = new Clay(133);
    for (const [x, long, wide] of [[0, 1.75, 0.36], [0.62, 1.25, 0.28]] as const) {
      h.at([x, 0.62, -0.9], [Math.PI / 2 - 0.12, 0, 0], () => h.lathe([0, 0, 0], [[0, 0], [0.1, 0], [0.11, long * 0.6], [0.17, long * 0.85], [wide, long], [wide - 0.02, long + 0.02], [0.14, long * 0.85], [0.02, long * 0.7]], 22, { color: BRASS, pattern: IRON }));
      h.beam([x, 0, -0.5], [x, 0.6, -0.5], 0.09, 0.09, { color: DARK, pattern: IRON });
      h.beam([x, 0, 0], [x, 0.6, 0], 0.09, 0.09, { color: DARK, pattern: IRON });
    }
    h.tube([[0.35, -0.1, 0.62], [0.35, 0.3, -0.4], [0.3, 0.5, -0.95], [0, 0.62, -0.9]], 0.05, { color: BRASS, pattern: IRON, sides: 8 });
    this.pipes.add(h.mesh());
    this.pipes.position.set(-0.7, 3.42, 0);
    this.root.add(this.rope, g.mesh(), face, this.hand, this.pipes);
    for (let i = 0; i < PUFFS; i++) {
      const at = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#aab4c0', transparent: true, opacity: 0, depthWrite: false }));
      at.visible = false;
      this.puffs.push({ at, age: 1, long: 1, drift: 0 });
      this.root.add(at);
    }
  }

  update(world: World, camera: THREE.Camera, dt: number, time: number): void {
    this.sparks.length = 0;
    const r = ROPES[0];
    const far = Math.hypot(camera.position.x - r.x, camera.position.z - r.z);
    this.root.visible = far < 150;
    if (!this.root.visible) return;
    const [up, now] = [rising(world), blows(world)];
    const since = world.horn ? world.time - (world.horn.at - STEAM) : 99;
    const calls = !world.horn ? 0.5 + 0.3 * Math.sin(time * 2.4) : spent(world) ? 0 : 0.3;
    this.grip.emissiveIntensity = soft(this.grip.emissiveIntensity, calls, 5, dt);
    // Down with a jerk, and up again by itself.
    this.pull = since < 0.45 ? soft(this.pull, 1, 16, dt) : soft(this.pull, 0, 4, dt);
    this.rope.position.y = 2.95 - 0.28 * this.pull;
    this.rope.rotation.z = Math.sin(time * 1.3) * 0.03 + Math.sin(since * 6) * 0.12 * Math.exp(-since * 1.1) * (since < 6 ? 1 : 0);
    this.needle = soft(this.needle, now ? 1 - 0.7 * (world.time - world.horn!.at) / BLOWS : up, 6, dt);
    const shake = up > 0.6 || now ? Math.sin(time * 61) * 0.05 * (now ? 1.5 : up) : 0;
    this.hand.rotation.z = 2.36 - 4.71 * this.needle + shake;
    this.face.emissive.copy(up > 0.7 || now ? RED : WARM).lerp(WHITE, 0.55);
    this.face.emissiveIntensity = 0.25 + (now ? 0.5 : up * 0.4);
    this.pipes.position.x = -0.7 + (now ? Math.sin(time * 90) * 0.012 : 0);
    // Steam: a thread that thickens, then all of it.
    this.next -= dt * (now ? 9 : up ? 1 + up * 5 : 0);
    if (this.next < 0) {
      this.next = 1;
      const p = this.puffs.reduce((a, b) => (b.age / b.long > a.age / a.long ? b : a));
      Object.assign(p, { age: 0, long: now ? 2.6 : 1.2 + up, drift: Math.random() - 0.5 });
      p.at.userData.big = now ? 1 : 0.25 + 0.3 * up;
    }
    for (const p of this.puffs) {
      p.age += dt;
      const t = p.age / p.long;
      p.at.visible = t < 1;
      if (t >= 1) continue;
      const big = p.at.userData.big as number;
      p.at.position.set(-0.7 + p.drift * (0.5 + 2 * t) * big, 4.05 + t * (1.2 + 3.2 * big), 0.6 + t * (0.5 + 5 * big));
      p.at.scale.setScalar((0.5 + 3.4 * t) * (0.4 + big));
      p.at.material.opacity = 0.42 * (1 - t) * Math.min(1, t * 8);
    }
    if (far < 30 && calls) this.sparks.push({ x: r.x, y: r.y + 1.9, z: r.z, power: 3.5 * calls, color: WARM });
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    for (const p of this.puffs) p.at.material.dispose();
    this.face.map?.dispose();
    this.face.dispose();
    this.grip.dispose();
  }
}
const WHITE = new THREE.Color('#ffffff');
