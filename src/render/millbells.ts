/**
 * Two of the locked houses (sim/vaults.ts). The mill: two stones in the floor, a chain in a groove from each to the gate, and sails that
 * turn while it is up. The bell house: four bells, and a music box that shows with light and sound which ones, one after the other.
 */
import * as THREE from 'three';
import { BELLS, BELL_Y, CAGE, CHIME, GATE, HOUSE, PLATE, PLATES } from '../sim/vaulthouse';
import { BEAT, NOTES, noteNow, shut, type Vault } from '../sim/vaults';
import { Clay } from './clay';
import { CANVAS, IRON, PLANKS, STONE } from './patterns';

const OAK = '#66482f';
const DARK = '#38322e';
const BRASS = '#b09a52';
const WARM = new THREE.Color('#ffb14a');
const GREEN = new THREE.Color('#74e68c');
const RED = new THREE.Color('#ff3a24');
type At = [number, number, number];
const soft = (from: number, to: number, speed: number, dt: number) => from + (to - from) * (1 - Math.exp(-speed * dt));
const shines = (color: string, rough = 0.5, metal = 0.35) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: WARM.clone(), emissiveIntensity: 0, side: THREE.DoubleSide });

/** Links from one point to the next, lying in a groove or hanging. */
function links(c: Clay, a: At, b: At): void {
  const way = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const long = way.length();
  const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), way.normalize()), 'YXZ');
  const n = Math.round(long / 0.13);
  for (let i = 0; i < n; i++) c.at([a[0] + way.x * long * ((i + 0.5) / n), a[1] + way.y * long * ((i + 0.5) / n), a[2] + way.z * long * ((i + 0.5) / n)], [turn.x, turn.y, turn.z], () => {
    c.box([0, 0, 0], i % 2 ? [0.085, 0.026, 0.165] : [0.026, 0.085, 0.165], { color: BRASS, pattern: IRON, bevel: 0.01 });
  });
}

/** Both feet of somebody who stands there, sunk into the stone. */
function feet(): THREE.Texture {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }).getContext('2d')!;
  c.fillStyle = '#8f8576';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) {
    const r = (n: number) => ((Math.sin(i * n + 3.7) * 43758.5) % 1 + 1) % 1;
    c.fillStyle = r(7.1) < 0.5 ? '#6f665820' : '#b3a99420';
    c.fillRect(r(12.9) * 256, r(78.2) * 256, 3 + r(3.3) * 12, 2 + r(5.7) * 5);
  }
  c.strokeStyle = '#3a332b';
  c.lineWidth = 7;
  c.strokeRect(16, 16, 224, 224);
  c.fillStyle = '#2c261f';
  for (const s of [-1, 1]) {
    c.save();
    c.translate(128 + s * 37, 128);
    c.rotate(s * 0.1);
    c.beginPath();
    c.ellipse(0, -18, 25, 42, 0, 0, 7);
    c.ellipse(-s * 3, 50, 19, 21, 0, 0, 7);
    c.fill();
    c.restore();
  }
  const t = new THREE.CanvasTexture(c.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Mill {
  /** In the house, and what stands outside on it, seen from afar. */
  readonly inside = new THREE.Group();
  readonly sails = new THREE.Group();
  private wheel = new THREE.Group();
  private stone = new THREE.Group();
  private stones: { at: THREE.Group; rim: THREE.MeshStandardMaterial; chain: THREE.Mesh; low: number }[] = [];
  private speed = 0;
  private turned = 0.4;

  constructor(dressed: boolean) {
    const map = feet();
    PLATES.forEach((p, k) => {
      const at = new THREE.Group();
      at.position.set(p.x, 0, p.z);
      const top = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
      const side = new THREE.MeshStandardMaterial({ color: '#6b6256', roughness: 0.95 });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(PLATE.half * 2 - 0.08, 0.2, PLATE.half * 2 - 0.08), [side, side, top, side, side, side]);
      slab.position.y = PLATE.up - 0.1;
      slab.castShadow = slab.receiveShadow = true;
      at.add(slab);
      // The groove round it: brass that lights up under a weight.
      const rim = shines(BRASS);
      for (const s of [-1, 1]) for (const across of [0, 1]) {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(across ? 0.06 : PLATE.half * 2 + 0.1, 0.03, across ? PLATE.half * 2 + 0.1 : 0.06), rim);
        edge.position.set(p.x + (across ? s * (PLATE.half + 0.02) : 0), 0.012, p.z + (across ? 0 : s * (PLATE.half + 0.02)));
        edge.receiveShadow = true;
        this.inside.add(edge);
      }
      this.inside.add(at);
      // A chain from its edge over the floor to the foot of the gate post: whoever sees the plate finds the gate, and the other way round.
      const c = new Clay(90 + k);
      const post: At = [GATE.x - GATE.w / 2 - 0.24 - k * 0.09, 0.03, GATE.z + 0.2];
      const from: At = k ? [p.x + PLATE.half + 0.06, 0.03, p.z + 0.35] : [p.x + PLATE.half + 0.06, 0.03, p.z];
      const corner: At = k ? [post[0], 0.03, from[2]] : [post[0], 0.03, from[2]];
      // Never through the bars: the second goes along before them.
      const way: At[] = k ? [from, [CAGE.left - 0.75, 0.03, from[2]], [CAGE.left - 0.75, 0.03, GATE.z + 0.2], post] : [from, corner, post];
      for (let i = 1; i < way.length; i++) {
        links(c, way[i - 1], way[i]);
        const [a, b] = [way[i - 1], way[i]];
        c.box([(a[0] + b[0]) / 2, 0.004, (a[2] + b[2]) / 2], [Math.abs(a[0] - b[0]) + 0.17, 0.012, Math.abs(a[2] - b[2]) + 0.17], { color: '#1d1916', pattern: STONE, bevel: 0.002 });
      }
      links(c, post, [post[0], HOUSE.h - 0.2, post[2]]);
      const chain = c.mesh();
      this.inside.add(chain);
      this.stones.push({ at, rim, chain, low: 0 });
    });
    if (!dressed) return;
    // Two millstones and the shaft that comes down from the sails.
    const c = new Clay(93);
    c.stones([1.4, 0.2, -2.95], [0.9, 0.4, 0.9], { color: '#7b7063', size: 0.5 });
    c.lathe([1.4, 0.4, -2.95], [[0, 0], [0.46, 0], [0.46, 0.2], [0, 0.2]], 22, { color: '#8f8576', pattern: STONE });
    this.inside.add(c.mesh());
    const r = new Clay(94);
    r.lathe([0, 0.62, 0], [[0, 0], [0.43, 0], [0.43, 0.2], [0.1, 0.2]], 22, { color: '#a09684', pattern: STONE });
    for (let i = 0; i < 6; i++) r.at([0, 0.825, 0], i * 1.047, () => r.box([0.27, 0, 0], [0.36, 0.02, 0.045], { color: '#5d554a', pattern: STONE, bevel: 0.005 }));
    r.tube([[0, 0.7, 0], [0, HOUSE.h, 0]], 0.09, { color: OAK, pattern: PLANKS, sides: 8 });
    r.box([0, 2.5, 0], [0.75, 0.13, 0.13], { color: OAK, pattern: PLANKS });
    this.stone.position.set(1.4, 0, -2.95);
    this.stone.add(r.mesh());
    this.inside.add(this.stone);
    // Four sails of cloth on lattices.
    const s = new Clay(95);
    for (let i = 0; i < 4; i++) s.at([0, 0, 0], [0, 0, (i * Math.PI) / 2], () => {
      s.beam([0, 0.1, 0], [0, 2.95, 0], 0.13, 0.11, { color: OAK, pattern: PLANKS });
      for (let k = 0; k < 7; k++) s.box([0.3, 0.72 + k * 0.36, 0], [0.72, 0.05, 0.045], { color: OAK, pattern: PLANKS, bevel: 0.01 });
      s.box([0.65, 1.8, 0], [0.05, 2.25, 0.045], { color: OAK, pattern: PLANKS, bevel: 0.01 });
      // One of them is torn.
      s.sheet((u, v) => [0.07 + u * 0.57, 0.74 + v * (i === 2 ? 1.25 + 0.2 * Math.sin(u * 9) : 2.12), 0.035 + 0.05 * Math.sin(u * Math.PI) + 0.012 * Math.sin(v * 21)], 5, 14, { color: '#b9ac8c', pattern: CANVAS });
    });
    s.tube([[0, 0, -2.9], [0, 0, 0.22]], 0.13, { color: OAK, pattern: PLANKS, sides: 10 });
    s.lathe([0, 0, 0], [[0, -0.2], [0.2, -0.2], [0.2, 0.2], [0, 0.2]], 12, { color: DARK, pattern: IRON });
    this.wheel.add(s.mesh());
    this.wheel.position.set(0, 5.55, HOUSE.d / 2 + 0.95);
    this.sails.add(this.wheel);
  }

  /** How far one of two plates lifts the gate: a hand's breadth, so that one sees what it is for. */
  get strain(): number { return this.stones.length ? (this.stones[0].low + this.stones[1].low) % 2 * 0.24 : 0; }

  update(v: Vault, dt: number, time: number, near: boolean): void {
    const all = v.open && !v.broken;
    this.speed = soft(this.speed, all ? 0.95 : 0.03, all ? 0.7 : 0.4, dt);
    this.turned += this.speed * dt;
    this.wheel.rotation.z = -this.turned;
    if (!near) return;
    this.stone.rotation.y = this.turned * 2.2;
    this.stones.forEach((s, k) => {
      const down = v.broken ? 1 : Math.min(1, v.down?.[k] ?? 0);
      s.low = soft(s.low, down, 13, dt);
      if (Math.abs(s.low - down) < 0.002) s.low = down;
      s.at.position.y = -s.low * (PLATE.up - 0.012);
      // The free one asks for a weight as soon as the other has one.
      const asks = shut(v) && !down && v.down?.some(Boolean) ? 0.55 + 0.45 * Math.sin(time * 4.2) : 0;
      s.rim.emissiveIntensity = soft(s.rim.emissiveIntensity, v.broken ? 0 : down ? 1.5 : asks, 9, dt);
      s.rim.emissive.copy(v.open ? GREEN : WARM);
      s.chain.position.y = 0.035 * s.low;
    });
  }
}

const SIZE = [0.42, 0.355, 0.295, 0.24];
const PROFILE: [number, number][] = [[0.02, 1.02], [0.34, 1], [0.5, 0.88], [0.56, 0.6], [0.62, 0.3], [0.8, 0.06], [1, -0.12], [0.93, -0.13], [0.72, 0.06], [0.55, 0.3], [0.49, 0.6], [0.42, 0.82], [0.02, 0.9]];

export class Belfry {
  readonly inside = new THREE.Group();
  readonly things: (THREE.Object3D | undefined)[] = [];
  /** Where each bell shines, and how much. */
  readonly lights: { x: number; z: number; on: number; color: THREE.Color }[] = [];
  private bells: { swing: THREE.Group; look: THREE.MeshStandardMaterial; hit: number }[] = [];
  private lamps: THREE.MeshStandardMaterial[] = [];
  private barrel = new THREE.Group();
  private crank = new THREE.Group();
  private brass = shines(BRASS);
  private spin = 0;
  private note = -1;
  private last = -9;

  constructor() {
    BELLS.forEach((b, k) => {
      const at = new THREE.Group();
      at.position.set(b.x, 0, b.z);
      at.rotation.y = b.turn;
      const r = SIZE[k];
      const beam = 2.3;
      const c = new Clay(70 + k);
      const wood = { color: OAK, pattern: PLANKS, bevel: 0.025 };
      for (const s of [-1, 1]) {
        c.box([s * 0.56, beam / 2, -0.05], [0.13, beam, 0.15], wood);
        c.box([s * 0.56, 0.06, -0.05], [0.18, 0.12, 0.62], wood);
        c.beam([s * 0.56, 0.6, -0.05], [s * 0.56, 0.1, 0.22], 0.08, 0.08, wood);
        c.beam([s * 0.54, beam - 0.38, -0.05], [s * 0.2, beam - 0.03, -0.05], 0.07, 0.07, wood);
      }
      c.box([0, beam, -0.05], [1.42, 0.16, 0.18], wood);
      at.add(c.mesh());
      const swing = new THREE.Group();
      swing.position.set(0, beam - 0.08, -0.05);
      const look = shines('#a98a45', 0.42, 0.5);
      const bell = new THREE.Mesh(new THREE.LatheGeometry(PROFILE.map(([x, y]) => new THREE.Vector2(x * r, y * r * 1.25)), 28), look);
      bell.position.y = BELL_Y - beam + 0.08 - r * 0.4;
      bell.castShadow = true;
      const d = new Clay(80 + k);
      const crown = bell.position.y + r * 1.26;
      d.tube([[0, crown - 0.04, 0], [0, 0.04, 0]], 0.035, { color: DARK, pattern: IRON, sides: 8 });
      d.tube([[0, crown - 0.1, 0], [0, bell.position.y - r * 0.12, 0]], 0.018, { color: DARK, pattern: IRON, sides: 6 });
      d.blob([0, bell.position.y - r * 0.16, 0], [r * 0.17, r * 0.17, r * 0.17], { color: DARK, pattern: IRON, lump: 0 });
      // A rope to pull: hands belong there.
      const end = BELL_Y - beam - r - 0.36;
      d.tube([[0, bell.position.y - r * 0.2, 0], [0.012, end + 0.1, 0.02], [0, end, 0.02]], 0.016, { color: '#c0a873', pattern: CANVAS, sides: 6 });
      d.blob([0, end, 0.02], [0.042, 0.05, 0.042], { color: '#a4473b', pattern: CANVAS, lump: 0 });
      swing.add(bell, d.mesh());
      at.add(swing);
      this.inside.add(at);
      this.bells.push({ swing, look, hit: -9 });
      this.lights.push({ x: b.x + Math.sin(b.turn) * 0.75, z: b.z + Math.cos(b.turn) * 0.75, on: 0, color: new THREE.Color() });
      this.things[k] = bell;
    });
    // The music box, on a foot of stone. Its front looks away from the bells: whoever stands before it has all four in sight.
    const box = new THREE.Group();
    box.position.set(CHIME.x, 0, CHIME.z);
    box.rotation.y = Math.PI / 2;
    const c = new Clay(76);
    const wood = { color: '#7a4f31', pattern: PLANKS, bevel: 0.02 };
    c.stones([0, 0.33, 0], [0.56, 0.66, 0.5], { color: '#837a6e', size: 0.5 });
    c.box([0, 0.69, 0], [0.74, 0.07, 0.6], { color: '#8f8576', pattern: STONE, bevel: 0.02 });
    for (const s of [-1, 1]) {
      c.box([s * 0.31, 0.86, 0], [0.04, 0.27, 0.46], wood);
      c.box([0, 0.86, s * 0.22], [0.62, s > 0 ? 0.19 : 0.27, 0.035], wood);
    }
    c.box([0, 0.75, 0], [0.62, 0.04, 0.46], wood);
    c.at([0, 1, -0.23], [-0.95, 0, 0], () => c.box([0, 0.2, 0], [0.66, 0.4, 0.03], wood));
    // The comb.
    for (let i = 0; i < 12; i++) c.box([-0.22 + i * 0.04, 0.96, 0.12], [0.022, 0.012, 0.16 - i * 0.006], { color: '#c9c2ae', pattern: IRON, bevel: 0.003 });
    const body = c.mesh();
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.5, 18), this.brass);
    roll.rotation.z = Math.PI / 2;
    this.barrel.add(roll);
    const pins = new Clay(77);
    for (let i = 0; i < 26; i++) pins.at([-0.21 + (i % 7) * 0.07, 0, 0], [i * 2.4, 0, 0], () => pins.box([0, 0.1, 0], [0.012, 0.022, 0.012], { color: '#e8dca8', pattern: IRON, bevel: 0.002 }));
    this.barrel.add(pins.mesh());
    this.barrel.position.set(0, 0.95, -0.05);
    const handle = new Clay(78);
    handle.tube([[0, 0, 0], [0.12, 0, 0]], 0.018, { color: DARK, pattern: IRON, sides: 6 });
    handle.tube([[0.12, 0, 0], [0.12, 0.17, 0]], 0.018, { color: DARK, pattern: IRON, sides: 6 });
    handle.tube([[0.1, 0.17, 0], [0.24, 0.17, 0]], 0.032, { color: '#a4473b', pattern: PLANKS, sides: 8 });
    this.crank.add(handle.mesh());
    this.crank.position.set(0.33, 0.9, 0);
    box.add(body, this.barrel, this.crank);
    // One lamp for every note that is right.
    for (let i = 0; i < NOTES; i++) {
      const look = shines('#4d4636', 0.35, 0);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), look);
      bulb.position.set((i - (NOTES - 1) / 2) * 0.14, 0.845, 0.245);
      this.lamps.push(look);
      box.add(bulb);
    }
    this.inside.add(box);
    this.things[6] = body;
  }

  /** `hand`: the bell E would ring, or -1. */
  update(v: Vault, now: number, dt: number, time: number, hand: number): void {
    const n = shut(v) ? noteNow(v, now) : -1;
    if (n >= 0 && n !== this.note) this.bells[v.answer[n]].hit = time;
    this.note = n;
    // Rung by hand it swings further.
    if (v.push && v.push[1] > this.last) {
      if (this.last > -9 || now - v.push[1] < 0.5) this.bells[v.push[0]].hit = time + 0.0001;
      this.last = v.push[1];
    }
    const wrong = shut(v) && now - (v.dead ?? -9) < 0.9 && !!v.dead;
    const sung = v.lit && now < v.lit + BEAT * (NOTES + 1);
    // Whoever was helped, or has just begun, sees which one is next.
    const next = v.helps && shut(v) && !sung ? v.answer[v.got ?? 0] : -1;
    this.bells.forEach((b, k) => {
      const since = time - b.hit;
      const byHand = v.push?.[0] === k && now - v.push[1] < 2.2;
      b.swing.rotation.x = Math.sin(since * 7.2) * (byHand ? 0.36 : 0.13) * Math.exp(-since * 1.5);
      const playing = n >= 0 && v.answer[n] === k ? Math.min(1, (BEAT * (n + 2) - (now - v.lit!)) / 0.16) : 0;
      const rung = byHand && now - v.push![1] < 0.75 ? 1 : 0;
      const goal = wrong ? 1.1 : Math.max(playing * 1.9, rung * 1.6, v.open && !v.broken ? 0.3 : 0, next === k ? 0.45 + 0.25 * Math.sin(time * 5) : 0, hand === k ? 0.16 : 0);
      b.look.emissive.copy(wrong ? RED : v.open || (rung && !playing) ? GREEN : WARM);
      b.look.emissiveIntensity = goal > b.look.emissiveIntensity ? goal : soft(b.look.emissiveIntensity, goal, 9, dt);
      this.lights[k].on = wrong ? 0.35 : Math.min(1, Math.max(playing, rung * 0.8, v.open || goal < 0.3 ? 0 : goal * 0.4));
      this.lights[k].color.copy(b.look.emissive);
    });
    this.lamps.forEach((l, i) => {
      const on = v.open || i < (v.got ?? 0);
      l.emissive.copy(wrong ? RED : on ? GREEN : WARM);
      l.emissiveIntensity = wrong ? 1.6 : on ? 1.7 : n === i ? 1.3 : 0.05;
    });
    // Until somebody has set it off it glows and stirs.
    const fresh = shut(v) && !v.lit && (v.push?.[1] ?? 0) < 0 ? 1 : 0;
    this.spin += dt * (sung ? 1.7 : fresh * 0.25 * Math.max(0, Math.sin(time * 1.7)));
    this.barrel.rotation.x = this.spin;
    this.crank.rotation.x = this.spin * 1.4;
    this.brass.emissiveIntensity = soft(this.brass.emissiveIntensity, sung ? 0.8 : fresh * (0.5 + 0.3 * Math.sin(time * 2.4)), 6, dt);
  }

  /** How much the box calls for somebody. */
  get call(): number { return this.brass.emissiveIntensity; }
}
