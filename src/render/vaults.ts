/**
 * What is locked and what locks it (sim/vaults.ts): the cage and its gate, three stone drums with carved signs, what hangs over
 * the painting, and the painting itself, which only lantern light brings out. The house round it is drawn by buildings.ts.
 * Everything that moves follows from the times in `world.vaults`, so every screen shows the same without being told more.
 */
import * as THREE from 'three';
import { ON_GROUND, type Player, type World } from '../sim/game';
import { LOCKS, MAP, hardOf } from '../sim/island';
import { BELL_Y, BOARDS, CAGE, CHIME, COVERS, DIVIDE, DRUM, DRUMS, GATE, HOUSE, PANE, PICTURE, SHELF, fromHouse, inCage, inHouse, toHouse, type Frame, type Lock } from '../sim/vaulthouse';
import { DROP, RISE, SIGNS, atLamp, atWorks, bellAt, chimeAt, coverAt, coverOf, fits, headAt, inVain, lampOn, light, out, shut, touchFor, worksAt, type Vault } from '../sim/vaults';
import { Arcs } from './arcs';
import type { Regard } from './camera';
import { Clay } from './clay';
import { crankView } from './crankview';
import { Belfry, Mill } from './millbells';
import { MoonHeads } from './moonheads';
import { CANVAS, IRON, PLANKS, PLASTER, STONE } from './patterns';
import { Slides, milky, postHorn, shaking } from './slides';
import type { Glow } from './post';
import type { Spark } from './twists';

const RUST = '#5d4a3f';
const DARK = '#38322e';
const ROCK = '#837a6e';
const OAK = '#66482f';
const PALE = '#d9e2c4';
/** What the battery throws on the bars round it. */
const VOLT = new THREE.Color('#4fa8ff');

// --- The six signs ---------------------------------------------------------------------------------------------

type Pen = CanvasRenderingContext2D;
/** Scratched as people did it on rocks: few strokes, and no two alike, even upside down or half gone. Within -1 to 1. */
const GLYPHS: ((c: Pen) => void)[] = [
  // Sun
  (c) => {
    ring(c, 0, 0, 0.36);
    for (let i = 0; i < 8; i++) line(c, [Math.sin(i * 0.785) * 0.58, Math.cos(i * 0.785) * 0.58], [Math.sin(i * 0.785) * 0.94, Math.cos(i * 0.785) * 0.94]);
  },
  // Fish
  (c) => {
    c.beginPath();
    c.moveTo(-0.9, 0);
    c.quadraticCurveTo(-0.15, -0.85, 0.5, 0);
    c.quadraticCurveTo(-0.15, 0.85, -0.9, 0);
    c.stroke();
    line(c, [0.5, 0], [0.92, -0.45], [0.92, 0.45], [0.5, 0]);
    dot(c, -0.5, -0.08);
  },
  // Spiral
  (c) => {
    c.beginPath();
    for (let a = 0; a < 16; a += 0.2) c.lineTo(Math.cos(a) * a * 0.057, Math.sin(a) * a * 0.057);
    c.stroke();
  },
  // Hand
  (c) => {
    line(c, [-0.34, 0.9], [-0.42, 0.1], [-0.62, -0.42]);
    line(c, [-0.26, 0.05], [-0.26, -0.8]);
    line(c, [0.06, 0], [0.08, -0.94]);
    line(c, [0.36, 0.08], [0.44, -0.72]);
    line(c, [0.34, 0.9], [0.42, 0.42], [0.86, 0]);
  },
  // Water
  (c) => [-0.55, 0, 0.55].forEach((y) => {
    c.beginPath();
    for (let x = -0.9; x <= 0.91; x += 0.06) c.lineTo(x, y + Math.sin(x * 7) * 0.17);
    c.stroke();
  }),
  // Bird
  (c) => {
    line(c, [-0.95, -0.35], [-0.45, -0.62], [0, 0], [0.45, -0.62], [0.95, -0.35]);
    line(c, [0, 0], [0, 0.55]);
    line(c, [-0.3, 0.9], [0, 0.55], [0.3, 0.9]);
    dot(c, 0, -0.42);
  },
];
function line(c: Pen, ...points: [number, number][]): void {
  c.beginPath();
  points.forEach((p) => c.lineTo(...p));
  c.stroke();
}
function ring(c: Pen, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, 6.3);
  c.stroke();
}
function dot(c: Pen, x: number, y: number): void {
  c.beginPath();
  c.arc(x, y, 0.1, 0, 6.3);
  c.fill();
}
function glyph(c: Pen, sign: number, x: number, y: number, size: number, wide: number, color: string): void {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.lineWidth = wide;
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = c.fillStyle = color;
  GLYPHS[sign](c);
  c.restore();
}
const sheet = (w: number, h: number): Pen => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')!;
/** Always the same luck for the same number. */
const luck = (i: number) => ((Math.sin(i * 127.1 + 11.7) * 43758.5453) % 1 + 1) % 1;

/** Round the drum: six flat fields, each with a sign cut deep into it. The same picture serves as colour and as depth. */
function drumSkin(): [map: THREE.Texture, bump: THREE.Texture] {
  const [w, h] = [SIGNS * 160, 256];
  const [skin, deep] = [sheet(w, h), sheet(w, h)];
  skin.fillStyle = '#8e8474';
  skin.fillRect(0, 0, w, h);
  deep.fillStyle = '#aaa';
  deep.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const [x, y, r] = [luck(i) * w, luck(i + 0.31) * h, 1 + luck(i + 0.77) * 5];
    skin.fillStyle = luck(i + 0.5) < 0.5 ? '#6f665818' : '#b3a99418';
    skin.fillRect(x, y, r * 2, r);
    deep.fillStyle = luck(i + 0.5) < 0.5 ? '#8888881c' : '#cccccc1c';
    deep.fillRect(x, y, r * 2, r);
  }
  for (let k = 0; k < SIGNS; k++) {
    const x = (k + 0.5) * 160;
    // Fields end in a groove, so a turn is seen from the side as well.
    for (const [c, a, b] of [[skin, '#3d372f', '#b8ae9a'], [deep, '#222', '#eee']] as const) {
      c.fillStyle = a;
      c.fillRect(k * 160 - 4, 0, 8, h);
      c.fillStyle = `${b}66`;
      c.fillRect(k * 160 + 4, 0, 3, h);
    }
    glyph(skin, k, x + 2.5, h / 2 + 3, 58, 0.3, '#c9bfa8');
    glyph(skin, k, x, h / 2, 58, 0.27, '#241f1a');
    glyph(deep, k, x, h / 2, 58, 0.27, '#111');
  }
  return [skin, deep].map((c, i) => {
    const t = new THREE.CanvasTexture(c.canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (!i) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }) as THREE.Texture[] as [THREE.Texture, THREE.Texture];
}

/** Only the field that looks out of the front counts, so only that one is plain to see, from wherever you look. The others
 * lie in the shade. Gives back how far this drum is the one your hand is on, 0 to 1. */
function foremost(look: THREE.MeshStandardMaterial, turn: number): { value: number } {
  const out = { value: new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn)) };
  const chosen = { value: 0 };
  look.onBeforeCompile = (shader) => {
    shader.uniforms.vaultOut = out;
    shader.uniforms.vaultChosen = chosen;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 vaultOut;\nvarying float vOut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = dot(normalize(mat3(modelMatrix) * normal), vaultOut);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOut;\nuniform float vaultChosen;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat front = smoothstep(0.80, 0.90, vOut);\ndiffuseColor.rgb *= mix(0.2, 0.8 + 0.55 * vaultChosen, front);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = totalEmissiveRadiance * front + diffuseColor.rgb * vec3(1.0, 0.86, 0.6) * (0.1 + 0.42 * vaultChosen) * front;');
  };
  look.customProgramCacheKey = () => 'vault-drum';
  return chosen;
}

/** Where the sign of each drum hangs. Hard ones hang out of order: then only the dabs say which drum it is for. The same sign first and last is never just turned round, or it would read as before. */
export const paintOrder = (answer: number[], hard: boolean): number[] => (hard ? [[1, 2, 0], [2, 0, 1], [2, 1, 0]][answer[0] === answer[2] ? answer[1] % 2 : (answer[0] + answer[2]) % 3] : [0, 1, 2]);

/** Three signs with a wide brush, in the order of the drums or in `order`, and what has run down since. */
function paintOver(c: Pen, signs: number[], wrong: number[], order: number[]): void {
  const { width: w, height: h } = c.canvas;
  c.clearRect(0, 0, w, h);
  signs.forEach((s, k) => {
    const x = (order[k] + 0.5) * (w / 3);
    if (wrong[k] !== s) {
      // Somebody was here: the old sign shows under a rubbed patch.
      c.globalAlpha = 0.24;
      glyph(c, wrong[k], x + 5, h * 0.46 - 4, 60, 0.42, '#fff');
      c.globalAlpha = 1;
    }
    glyph(c, s, x, h * 0.46, 62, 0.25, '#fff');
    // One, two, three dabs: which drum it is for, from whatever side it is read.
    c.fillStyle = '#fff';
    for (let i = 0; i <= k; i++) {
      c.beginPath();
      c.ellipse(x + (i - k / 2) * 26, 26 + luck(i + k * 3) * 4, 8.5, 7.5, 0.4, 0, 7);
      c.fill();
    }
    glyph(c, s, x + 2, h * 0.46 + 2, 61, 0.17, '#fff');
    for (let i = 0; i < 3; i++) {
      const [dx, long] = [(luck(k * 7 + i + s) - 0.5) * 90, 20 + luck(k + i * 3 + s) * 46];
      c.globalAlpha = 0.6;
      c.fillStyle = '#fff';
      c.fillRect(x + dx, h * 0.46 + 38, 3.5, long);
      c.globalAlpha = 1;
    }
  });
  // Bristles and bare stone.
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) {
    c.globalAlpha = 0.35 * luck(i + 0.2);
    c.fillRect(luck(i) * w, luck(i + 0.4) * h, 2 + luck(i + 0.6) * 9, 1.6);
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
}

/** The picture on the wall: the bay under the moon, as somebody saw it who liked it here. */
function seascape(): THREE.Texture {
  const c = sheet(256, 160);
  const sky = c.createLinearGradient(0, 0, 0, 100);
  sky.addColorStop(0, '#1f2f3c');
  sky.addColorStop(1, '#5d6a62');
  c.fillStyle = sky;
  c.fillRect(0, 0, 256, 160);
  c.fillStyle = '#2b4147';
  c.fillRect(0, 98, 256, 62);
  c.fillStyle = '#c9c2a0';
  c.beginPath();
  c.arc(182, 44, 15, 0, 7);
  c.fill();
  for (let i = 0; i < 26; i++) c.fillRect(166 + luck(i) * 34 - i * 0.2, 102 + i * 2.1, 6 + luck(i + 9) * 16, 1.4);
  c.fillStyle = '#17201f';
  c.beginPath();
  c.moveTo(0, 104);
  c.lineTo(0, 74);
  c.quadraticCurveTo(48, 60, 92, 102);
  c.fill();
  c.fillStyle = '#2a211b';
  c.beginPath();
  c.moveTo(98, 112);
  c.lineTo(158, 112);
  c.lineTo(148, 126);
  c.lineTo(106, 126);
  c.fill();
  c.fillStyle = '#9a8c6c';
  c.beginPath();
  c.moveTo(126, 110);
  c.lineTo(126, 58);
  c.lineTo(152, 106);
  c.fill();
  c.globalAlpha = 0.25;
  for (let i = 0; i < 500; i++) {
    c.fillStyle = luck(i) < 0.5 ? '#0c1210' : '#8b8a70';
    c.fillRect(luck(i + 0.3) * 256, luck(i + 0.6) * 160, 3 + luck(i + 0.1) * 6, 1.2);
  }
  const t = new THREE.CanvasTexture(c.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
/** The three bolts across the gate, each on the chain of its drum: the nearest drum has the lowest, so no two cross. */
const BOLTS = [2.02, 1.88, 1.74];
/** How far a bolt draws back. */
const DRAWN = 0.36;
const SPAN = 1.42;
const TALL = 0.74;

/** One house. All in its own turned space, with the floor at 0. */
class Cage {
  readonly root = new THREE.Group();
  private gate: THREE.Mesh;
  private drums: THREE.Mesh[] = [];
  private stones: THREE.MeshStandardMaterial[] = [];
  private spins: number[] = [];
  private gears: THREE.Mesh[] = [];
  private covers: THREE.Object3D[] = [];
  private slides?: Slides;
  private mill?: Mill;
  belfry?: Belfry;
  heads?: MoonHeads;
  private paint?: { mesh: THREE.Mesh; look: THREE.MeshStandardMaterial; pen: Pen; map: THREE.CanvasTexture };
  private hint?: THREE.Mesh;
  private peek?: THREE.Mesh;
  /** Under every cover alike the ends of a brush show, so that somebody lifts it. Which one is right they do not say. */
  private ends: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>[] = [];
  private planks: THREE.Mesh[] = [];
  private arrows: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>[] = [];
  private chosen: { value: number }[] = [];
  private wall = new THREE.Group();
  private under = -1;
  private was = '';
  private far = 0;
  /** Seen from further off than the rest: the sails of the mill. */
  private outside?: THREE.Group;
  private ties: THREE.Mesh[] = [];
  private slid = [0, 0, 0];
  private trail?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** Blows on the gate that got nowhere, as seen from here, and the last one. */
  private vain = 0;
  private struck?: number;
  /** The gate as it was made, and how far it is bent in the picture. */
  private rest: Float32Array;
  private bow = 0;
  /** How brightly the drums ask to be looked at. */
  call = 0;
  /** What interact.ts lights up: drums, covers, painting, gate. */
  things: (THREE.Object3D | undefined)[] = [];

  constructor(l: Lock, v: Vault) {
    const cage = this.stand(l.cage);
    cage.add(this.bars(), (this.gate = this.makeGate()));
    this.rest = Float32Array.from(this.gate.geometry.attributes.position.array);
    const beside = l.kind === 'wheels' && Math.hypot(l.cage.x - l.works.x, l.cage.z - l.works.z) < 0.01;
    BOLTS.forEach((y, k) => cage.add((this.ties[k] = tie(k, y, beside))));
    if (l.kind === 'wheels') {
      const under = COVERS[v.under];
      const own = (f: Frame, [x, z]: number[]): [number, number] => { const q = toHouse(l, fromHouse(f, x, z)); return [q.x, q.z]; };
      this.stand(l).add((this.trail = drops(own(l.works, [DRUMS[0].x + 0.1, -0.5]), own(l.covers[v.under], under.is === 'mat' ? [under.x + SPAN / 2 + 0.28, under.z] : [under.x + Math.sin(under.out) * 0.2, under.z + Math.cos(under.out) * 0.2]))));
    }
    this.boardUp(cage);
    if (l.dressed) {
      if (l.kind === 'wheels') this.stand(l).add(this.winch(l.house === 'boathouse'));
      if (l.house === 'post office') this.stand(l).add(postHorn());
      if (l.house === 'post office' && l.kind === 'wheels') {
        // The signs are in the room behind the wall: a lamp burns there, and the glass shows it to whoever stands at the drums.
        const { root, look } = milky();
        this.pane = look;
        this.stand(l).add(root, wallLamp());
      }
    }
    if (l.kind === 'wheels') this.wheels(l, v);
    else if (l.kind === 'plates') {
      this.mill = new Mill(l.dressed);
      this.stand(l.works).add(this.mill.inside);
      this.outside = this.stand(l);
      this.outside.add(this.mill.sails);
      this.things[7] = this.things[8] = this.gate;
      this.ties[2].visible = false;
    } else if (l.kind === 'heads') {
      this.heads = new MoonHeads(v);
      this.stand(l.works).add(this.heads.inside);
      this.outside = this.stand(l);
      this.outside.add(this.heads.above);
      this.things = [...this.heads.things];
      this.things[7] = this.things[8] = this.gate;
    } else if (l.kind === 'bells') {
      this.belfry = new Belfry();
      this.stand(l.works).add(this.belfry.inside);
      this.things = [...this.belfry.things];
      this.things[7] = this.things[8] = this.gate;
    } else {
      this.slides = new Slides();
      this.stand(l.works).add(this.slides.map);
      if (l.dressed) this.stand(l).add(this.slides.glass);
      this.stand(l.lamp).add(this.slides.lamp);
      this.things = [...this.slides.things, this.gate, this.gate];
    }
  }

  /** The space of one piece: everything in it is measured as in the boathouse. */
  private stand(f: Frame): THREE.Group {
    const g = new THREE.Group();
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = f.turn;
    this.root.add(g);
    return g;
  }

  private wheels(l: Lock, v: Vault): void {
    const root = this.stand(l.works);
    root.add(this.bench());
    const [map, bump] = drumSkin();
    DRUMS.forEach((d, k) => {
      const look = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 5, roughness: 0.95, emissive: '#ffb14a', emissiveIntensity: 0, emissiveMap: bump });
      this.chosen.push(foremost(look, l.works.turn));
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(DRUM.r, DRUM.r, DRUM.y1 - DRUM.y0, 36, 1, false), [look, plainStone, plainStone]);
      drum.position.set(d.x, (DRUM.y0 + DRUM.y1) / 2, d.z);
      drum.castShadow = drum.receiveShadow = true;
      this.spins.push(-((v.drums[k] + 0.5) / SIGNS) * Math.PI * 2);
      drum.rotation.y = this.spins[k];
      this.stones.push(look);
      this.drums.push(drum);
      root.add(drum);
      const gold = new THREE.MeshStandardMaterial({ color: '#b09a52', roughness: 0.5, metalness: 0.35, emissive: '#ffb14a', emissiveIntensity: 0 });
      const arrow = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.07), gold);
      arrow.position.set(d.x, 1.53, -0.755);
      arrow.rotation.z = Math.PI / 4;
      arrow.castShadow = true;
      this.arrows.push(arrow);
      root.add(arrow);
    });
    for (const [x, y, r] of [[0.55, 1.45, 0.42], [1.2, 1.72, 0.3]] as const) {
      const c = new Clay(9 + r * 10);
      c.lathe([0, 0, 0], [[0, -0.05], [r, -0.05], [r, 0.05], [0, 0.05]], 20, { color: RUST, pattern: IRON });
      for (let i = 0; i < 12; i++) c.at([0, 0, 0], (i / 12) * Math.PI * 2, () => c.box([r + 0.03, 0, 0], [0.09, 0.09, 0.08], { color: RUST, pattern: IRON, bevel: 0.015 }));
      for (let i = 0; i < 4; i++) c.at([0, 0, 0], (i / 4) * Math.PI * 2 + 0.4, () => c.box([r * 0.55, 0.055, 0], [r * 0.7, 0.04, 0.08], { color: DARK, pattern: IRON, bevel: 0.012 }));
      const pivot = new THREE.Group();
      const gear = c.mesh();
      pivot.position.set(x, y, -1.62);
      pivot.rotation.x = Math.PI / 2;
      pivot.add(gear);
      this.gears.push(gear);
      root.add(pivot);
    }
    // What hangs over it.
    COVERS.forEach((o, k) => {
      const is = coverOf(v, k);
      const cover = is === 'cloth' ? cloth() : is === 'picture' ? framed() : mat();
      const at = new THREE.Group();
      at.position.set(o.x, o.y, o.z);
      at.rotation.y = o.out;
      at.add(cover);
      const own = this.stand(l.covers[k]);
      own.add(at);
      if (k === v.under) own.add(this.wall);
      this.covers[k] = cover;
    });
    const pen = sheet(512, 266);
    const over = new THREE.CanvasTexture(pen.canvas);
    over.anisotropy = 4;
    // Lamps in the room leave it dark: it only comes out for a lantern held up to it.
    const look = new THREE.MeshStandardMaterial({ color: PALE, alphaMap: undefined, map: over, transparent: true, depthWrite: false, roughness: 1, emissive: PALE, emissiveIntensity: 0.05, emissiveMap: over, polygonOffset: true, polygonOffsetFactor: -2 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, TALL), look);
    this.paint = { mesh, look, pen, map: over };
    // Where the brush ran out under the turned corner: seen before anything is lifted.
    const run = sheet(128, 128);
    run.strokeStyle = '#fff';
    run.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      run.globalAlpha = 0.45 + luck(i + 3) * 0.5;
      run.lineWidth = 5 + luck(i + 5) * 6;
      run.beginPath();
      run.moveTo(4 + luck(i) * 20, 26 + i * 8);
      run.quadraticCurveTo(60, 20 + i * 8, 74 + luck(i + 1) * 46, 34 + i * 8.5);
      run.stroke();
    }
    this.peek = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshStandardMaterial({ color: PALE, map: new THREE.CanvasTexture(run.canvas), transparent: true, depthWrite: false, roughness: 1, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.wall.add(this.peek);
    COVERS.forEach((o, k) => {
      const flat = o.is === 'mat';
      const map = (this.peek!.material as THREE.MeshStandardMaterial).map;
      const end = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshStandardMaterial({ color: PALE, map, transparent: true, depthWrite: false, roughness: 1, opacity: 0.75, emissive: PALE, emissiveMap: map, emissiveIntensity: 0.22, polygonOffset: true, polygonOffsetFactor: -2 }));
      end.position.set(SPAN / 2 - 0.06, flat ? 0 : -TALL / 2 - 0.02, flat ? TALL / 2 + 0.02 : 0.03);
      if (flat) end.rotation.x = -Math.PI / 2;
      const at = new THREE.Group();
      at.position.set(o.x, flat ? 0.012 : o.y, o.z);
      at.rotation.y = o.out;
      at.add(end);
      this.stand(l.covers[k]).add(at);
      this.ends[k] = end;
    });
    // A few pale fingermarks beside the right one, for whoever holds the light close.
    const spots = sheet(96, 96);
    spots.fillStyle = '#fff';
    for (let i = 0; i < 4; i++) {
      spots.globalAlpha = 0.55 + luck(i) * 0.4;
      spots.beginPath();
      spots.ellipse(20 + i * 18, 34 + Math.abs(i - 1.4) * 9, 6.5, 13, (i - 1.5) * 0.14, 0, 7);
      spots.fill();
      spots.fillRect(18 + i * 18, 44 + Math.abs(i - 1.4) * 9, 3, 12 + luck(i + 3) * 26);
    }
    const marks = new THREE.CanvasTexture(spots.canvas);
    this.hint = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), new THREE.MeshStandardMaterial({ color: PALE, map: marks, transparent: true, depthWrite: false, roughness: 1, emissive: PALE, emissiveIntensity: 0.1, emissiveMap: marks, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.wall.add(mesh, this.hint);
    this.things = [...this.drums, ...this.covers, mesh, this.gate, this.gate];
  }

  private boardUp(root: THREE.Object3D): void {
    for (let i = 0; i < 4; i++) {
      const c = new Clay(40 + i);
      c.box([0, 0, 0], [0.09, 0.34, BOARDS.w + 0.3], { color: '#7d6042', pattern: PLANKS, rough: 0.012 });
      for (const z of [-0.62, 0.62]) c.box([-0.05, 0.03, z], [0.03, 0.045, 0.045], { color: DARK, pattern: IRON, bevel: 0.01 });
      const plank = c.mesh();
      plank.position.set(BOARDS.x - 0.2, 0.3 + i * 0.48, BOARDS.z);
      plank.rotation.x = (luck(i + 2) - 0.5) * 0.16;
      this.planks.push(plank);
      root.add(plank);
    }
  }

  /** Bars, posts and the stone the part lies on. */
  private bars(): THREE.Mesh {
    const c = new Clay(77);
    const iron = { color: RUST, pattern: IRON };
    const dark = { color: DARK, pattern: IRON };
    const top = HOUSE.h - HOUSE.floor;
    const { left, right, front, back } = CAGE;
    const bar = (x: number, z: number, from = 0) => c.tube([[x, from, z], [x, top, z]], 0.032, { ...iron, sides: 6 });
    const rail = (a: [number, number], b: [number, number], y: number) => c.box([(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2], [Math.abs(a[0] - b[0]) + 0.09, 0.09, Math.abs(a[1] - b[1]) + 0.09], { ...dark, bevel: 0.02 });
    const [gl, gr] = [GATE.x - GATE.w / 2, GATE.x + GATE.w / 2];
    for (let z = back + 0.35; z < front - 0.1; z += 0.21) bar(left, z);
    for (let x = left + 0.2; x < gl - 0.05; x += 0.2) bar(x, front);
    for (let x = gr + 0.2; x < right - 0.15; x += 0.2) bar(x, front);
    for (let x = gl + 0.15; x < gr; x += 0.2) bar(x, front - 0.13, GATE.h + 0.1);
    for (const y of [0.05, 1.1, GATE.h + 0.05]) {
      rail([left, back + 0.2], [left, front], y);
      if (y < 2) for (const [a, b] of [[left, gl], [gr, right - 0.1]]) rail([a, front], [b, front], y);
    }
    rail([left, front - 0.13], [right - 0.1, front - 0.13], GATE.h + 0.05);
    // The posts the gate runs in.
    for (const x of [gl - 0.06, gr + 0.06]) c.box([x, top / 2, front], [0.13, top, 0.2], { ...dark, bevel: 0.02 });
    c.box([left, top / 2, front], [0.14, top, 0.14], { ...dark, bevel: 0.02 });
    // The rings the bolts lie in.
    for (const y of BOLTS) c.box([gl - 0.06, y, front + 0.135], [0.07, 0.1, 0.09], { ...dark, bevel: 0.015 });
    // The stone it lies on.
    c.stones([SHELF.x, SHELF.h / 2, SHELF.z], [0.85, SHELF.h, 0.6], { color: ROCK, size: 0.6 });
    return c.mesh();
  }

  /** The stone the drums stand in. */
  private bench(): THREE.Mesh {
    const c = new Clay(78);
    const dark = { color: DARK, pattern: IRON };
    // The stone of the drums, with a hood and a notch over each: this is the side that counts.
    c.stones([0.95, 0.425, -1], [1.75, 0.85, 0.56], { color: ROCK, size: 0.62 });
    c.box([0.95, 0.92, -1], [1.84, 0.15, 0.64], { color: '#8f8576', pattern: PLASTER, bevel: 0.03 });
    c.box([0.95, 1.6, -1.05], [1.84, 0.17, 0.52], { color: '#8f8576', pattern: PLASTER, bevel: 0.03 });
    for (const x of [0.12, 1.78]) c.box([x, 1.25, -1.1], [0.16, 0.6, 0.36], { color: ROCK, pattern: STONE, bevel: 0.03 });
    for (const d of DRUMS) {
      // One, two, three studs, as under the paint: so the order is plain from every side.
      const at = DRUMS.indexOf(d);
      for (let i = 0; i <= at; i++) c.box([d.x + (i - at / 2) * 0.062, 1.648, -0.785], [0.036, 0.036, 0.03], { color: '#d9c98e', pattern: IRON, bevel: 0.012 });
      // A frame of brass round the one sign that counts.
      const brass = { color: '#b09a52', pattern: IRON, bevel: 0.008 };
      for (const s of [-1, 1]) c.box([d.x + s * 0.132, 1.25, -0.752], [0.026, 0.5, 0.05], brass);
      c.box([d.x, 1.013, -0.752], [0.29, 0.026, 0.05], brass);
      c.tube([[d.x, 0.95, d.z], [d.x, 1.6, d.z]], 0.05, dark);
    }
    // Over each drum the wheel its chain runs on, to the bolts of the gate.
    DRUMS.forEach((d, k) => {
      c.box([d.x, (1.68 + BOLTS[k]) / 2, -0.9], [0.05, BOLTS[k] - 1.68, 0.05], dark);
      c.at([d.x, BOLTS[k] - 0.045, -0.86], [Math.PI / 2, 0, 0], () => c.lathe([0, 0, 0], [[0, -0.03], [0.05, -0.03], [0.05, 0.03], [0, 0.03]], 12, { color: '#b09a52', pattern: IRON }));
    });
    return c.mesh();
  }

  /** What only the boathouse has about: the winch, oars, nets. */
  /** What the drums pull at, and if it is their own house, what belongs into it. */
  private winch(boathouse: boolean): THREE.Mesh {
    const c = new Clay(79);
    const dark = { color: DARK, pattern: IRON };
    const top = HOUSE.h - HOUSE.floor;
    // The winch: a frame, a barrel, and the chain over the ceiling to the gate.
    for (const x of [0.1, 1.72]) for (const z of [-1.55, -3.1]) c.box([x, 1, z], [0.16, 2, 0.16], { color: OAK, pattern: PLANKS, rough: 0.01 });
    for (const y of [0.35, 1.98]) for (const z of [-1.55, -3.1]) c.box([0.91, y, z], [1.8, 0.14, 0.14], { color: OAK, pattern: PLANKS });
    c.tube([[0.12, 1.45, -2.35], [1.72, 1.45, -2.35]], 0.3, { color: OAK, pattern: PLANKS, sides: 12 });
    for (let x = 0.4; x < 1.5; x += 0.13) c.tube(Array.from({ length: 9 }, (_, i): [number, number, number] => [x + i * 0.012, 1.45 + Math.cos(i * 0.785) * 0.32, -2.35 + Math.sin(i * 0.785) * 0.32]), 0.03, { ...dark, sides: 5, steps: 12 });
    chain(c, [1.2, 1.7, -2.2], [1.2, top - 0.12, -1.7]);
    chain(c, [1.2, top - 0.12, -1.7], [GATE.x, top - 0.12, CAGE.front - 0.05]);
    if (!boathouse) return c.mesh();
    // A boathouse: oars on the back wall, nets, floats, a coil of rope.
    for (const [x, t] of [[-3.75, 0.05], [-3.5, -0.04]]) c.at([x, 0, -3.18], [0.08, 0, t], () => {
      c.tube([[0, 0.1, 0], [0, 2.2, 0]], 0.028, { color: '#8a7150', pattern: PLANKS });
      c.box([0, 2.45, 0], [0.17, 0.62, 0.035], { color: '#7c3a33', pattern: PLANKS, bevel: 0.015 });
    });
    c.net((u, w) => [-4.3 + 0.05 * Math.sin(w * 9), 2.75 - w * 1.5 - 0.25 * Math.sin(u * 3.1), -2.6 + u * 1.7], 9, 7, 0.018);
    for (const [z, y] of [[-2.3, 1.35], [-1.7, 1.2], [-1.25, 1.5]]) c.blob([-4.18, y, z], [0.11, 0.14, 0.11], { color: '#a4573b', pattern: CANVAS });
    for (let i = 0; i < 4; i++) c.lathe([-3.5, 0.05 + i * 0.065, 1.95], [[0.2, 0], [0.27, 0.035], [0.2, 0.07]], 14, { color: '#8f7d57', pattern: CANVAS });
    // Outside, over the front door: two crossed oars and a float, to know it by.
    for (const t of [-1, 1]) c.at([1.2, 2.98, 3.9 + t * 0.04], [0, 0, t * 1.12], () => {
      c.tube([[0, -1.05, 0], [0, 0.8, 0]], 0.035, { color: '#a98d62', pattern: PLANKS });
      c.box([0, 1.12, 0], [0.24, 0.75, 0.05], { color: '#a5473a', pattern: PLANKS, bevel: 0.02 });
    });
    c.tube(Array.from({ length: 17 }, (_, i): [number, number, number] => [1.2 + Math.cos(i * 0.3927) * 0.31, 2.98 + Math.sin(i * 0.3927) * 0.31, 4]), 0.09, { color: '#d8cdb2', pattern: CANVAS, sides: 8, steps: 24 });
    return c.mesh();
  }

  private makeGate(): THREE.Mesh {
    const c = new Clay(5);
    const iron = { color: '#6b5546', pattern: IRON };
    for (let i = 0; i < 8; i++) {
      const x = -GATE.w / 2 + 0.09 + (i * (GATE.w - 0.18)) / 7;
      // In many pieces, so that it can bend.
      c.tube([[x, 0.14, 0], [x, GATE.h, 0]], 0.034, { ...iron, sides: 6, steps: 12 });
      // Points that sink into the sill.
      c.tube([[x, 0.16, 0], [x, 0, 0]], (t) => 0.036 * (1 - t) + 0.004, { ...iron, sides: 6 });
    }
    for (const y of [0.28, GATE.h - 0.06]) c.box([0, y, 0], [GATE.w, 0.1, 0.075], { ...iron, bevel: 0.018 });
    c.tube([[-GATE.w / 2, 1.15, 0], [GATE.w / 2, 1.15, 0]], 0.05, { ...iron, sides: 6, steps: 12 });
    for (const y of [0.28, 1.15]) for (let i = 0; i < 8; i += 1) c.box([-GATE.w / 2 + 0.09 + (i * (GATE.w - 0.18)) / 7, y, 0.045], [0.05, 0.05, 0.03], { color: DARK, pattern: IRON, bevel: 0.01 });
    const gate = c.mesh();
    gate.position.set(GATE.x, 0, GATE.z);
    return gate;
  }

  /** Light from the projector, where its picture falls. */
  get glow(): number { return this.slides?.glow ?? 0; }
  /** The glass to the back room, where drums stand in front of it. */
  private pane?: THREE.MeshStandardMaterial;
  /** How brightly the lamp behind it burns. */
  lamp = 0;

  owns(o: THREE.Object3D): boolean {
    return this.arrows.some((a) => a === o);
  }

  /** Bars bow inwards and apart where they were hit. */
  private bend(to: number): void {
    if (Math.abs(to - this.bow) < 0.004) return;
    this.bow = to;
    const p = this.gate.geometry.attributes.position as THREE.BufferAttribute;
    const { rest } = this;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]];
      const side = Math.min(1, Math.abs(x) / (GATE.w / 2));
      const k = to * Math.exp(-(((y - 1.25) / 0.6) ** 2)) * (1 - side * side);
      p.setXYZ(i, x + Math.sign(x) * 0.17 * k * (1 - side), y, z - 0.42 * k);
    }
    p.needsUpdate = true;
  }

  /** `hand`: the drum E would turn for whoever looks, or -1. */
  update(v: Vault, l: Lock, world: World, camera: THREE.Camera, dt: number, time: number, hand: number): void {
    const { root, gate } = this;
    this.far = Math.hypot(camera.position.x - l.x, camera.position.z - l.z);
    const near = this.far < 48;
    root.visible = near || (!!this.outside && this.far < 120);
    if (this.outside) for (const o of root.children) o.visible = near || o === this.outside;
    this.mill?.update(v, dt, time, near);
    this.heads?.update(v, dt, time, near, hand);
    if (!near) return;
    const now = world.time;
    if (this.pane) this.pane.emissiveIntensity = 0.5 * (this.lamp = 0.92 + 0.08 * Math.sin(time * 7.3) * Math.sin(time * 3.1));
    // Up with a heave and a click at every tooth, down like a stone.
    const t = (now - v.since) / (v.open ? RISE : DROP);
    const up = v.open ? ease(t) : 1 - Math.min(1, Math.max(0, t)) ** 2;
    // A blow that gets nowhere leaves the gate still. The chains take it to the drums, and those answer.
    if (this.struck !== undefined && v.hit > this.struck && inVain(v)) this.vain++;
    this.struck = v.hit;
    const answer = inVain(v) && this.vain ? now - v.hit : 9;
    const jolt = (inVain(v) ? 0 : Math.max(0, 1 - (now - v.hit) * 5)) + (!v.open && t > 1 ? Math.max(0, 1 - (t - 1) * 1.4) * 0.6 : 0);
    if (v.broken) {
      // Off its rails and hanging by one side.
      const k = ease((now - v.since) * 2.5);
      gate.scale.y = 1;
      gate.position.set(GATE.x - GATE.w / 2 + 0.08, 0.03, GATE.z);
      gate.rotation.set(0.05 * k, 1.5 * k, 0.07 * k);
      gate.position.x += Math.cos(1.5 * k) * GATE.w * 0.5;
      gate.position.z -= Math.sin(1.5 * k) * GATE.w * 0.5;
    } else {
      // Up there it folds together, or its top would come out of the roof.
      gate.scale.y = 1 - 0.25 * up;
      gate.position.set(GATE.x + Math.sin(time * 71) * 0.012 * jolt, Math.max(up * 2.56, this.mill?.strain ?? 0) + (v.bent / 8) * 0.12 + Math.abs(Math.sin(time * 60)) * 0.02 * jolt, GATE.z - 0.004 * v.bent + Math.sin(time * 63) * 0.02 * jolt);
      gate.rotation.set(-0.006 * v.bent, 0, 0.004 * v.bent);
    }
    if (v.bent || this.bow) this.bend(this.bow + (v.bent / 8 - this.bow) * (1 - Math.exp(-22 * dt)));
    this.ties.forEach((o, k) => {
      const back = v.open || v.broken || (v.down ? !!v.down[k] : l.kind === 'heads' ? k < light(v).length - 2 : v.got !== undefined ? k < v.got : v.helps && fits(v, k)) ? 1 : 0;
      this.slid[k] += (back - this.slid[k]) * (1 - Math.exp(-9 * dt));
      const jerk = Math.max(0, 1 - answer * 3.5);
      o.position.set(-DRAWN * this.slid[k] - 0.02 * jerk * Math.abs(Math.sin(time * 40 + k)), 0.012 * jerk * Math.sin(time * 57 + k * 2), 0);
    });
    // Until somebody has turned one they breathe, and after a blow for nothing they flare up, a moment later than the gate.
    const rattle = Math.max(0, Math.min(1, (answer - 0.1) * 14)) * Math.max(0, 1 - (answer - 0.1) * 1.3);
    const fresh = shutTight(v) && (v.push ? v.push[1] < 0 : v.turned.every((t) => t < 0)) ? 0.3 + 0.12 * Math.sin(time * 2.4) : 0;
    this.call = shutTight(v) ? Math.max(rattle, fresh) : 0;
    const moving = !v.broken && t > 0 && t < 1;
    this.gears.forEach((g, i) => (g.rotation.y = (i ? -1.4 : 1) * up * 7));
    this.drums.forEach((d, k) => {
      const goal = -((v.drums[k] + 0.5) / SIGNS) * Math.PI * 2;
      // Always onwards, the way a hand pushes it, with a little too far and back at the end.
      const left = ((((this.spins[k] - goal) % (Math.PI * 2)) + Math.PI * 2 + 0.05) % (Math.PI * 2)) - 0.05;
      this.spins[k] -= left * (1 - Math.exp(-13 * dt));
      const since = now - v.turned[k];
      d.rotation.y = this.spins[k] + (since > 0 && since < 0.6 ? Math.sin(since * 34) * 0.02 * Math.exp(-since * 9) : 0) + Math.sin(time * 47 + k * 2) * 0.05 * rattle;
      const lit = v.broken ? 0 : v.open ? 0.55 : v.helps && fits(v, k) ? 0.4 + 0.12 * Math.sin(time * 2.2 + k) : 0;
      // The one your hand is on comes forward and lights up, its arrow with it. The other two stay plain.
      const on = this.chosen[k];
      on.value += ((hand === k ? 1 : hand < 0 ? this.call : 0) - on.value) * (1 - Math.exp(-18 * dt));
      d.position.z = DRUMS[k].z + 0.034 * on.value;
      const arrow = this.arrows[k];
      arrow.position.z = -0.755 + 0.04 * on.value;
      arrow.scale.setScalar(1 + 0.3 * on.value);
      arrow.material.emissiveIntensity = 1.5 * on.value;
      this.stones[k].emissiveIntensity += (lit - this.stones[k].emissiveIntensity) * (1 - Math.exp(-5 * dt));
    });
    this.slides?.update(v, world, dt, time, hand, toHouse(l.works, camera.position), lampOn(world, v, l));
    this.belfry?.update(v, now, dt, time, hand);
    if (l.kind === 'wheels') COVERS.forEach((o, k) => {
      const cover = this.covers[k];
      const gone = v.off[k] ? ease((now - v.off[k]) / 0.55) : 0;
      const end = this.ends[k];
      end.material.opacity = 0.75 * (1 - gone);
      end.visible = gone < 1;
      const is = coverOf(v, k);
      if (is === 'cloth') {
        // Off its nails: it slides down the wall and lies there.
        cover.position.y = -gone * (o.y - 0.16);
        cover.scale.set(1 - gone * 0.18, 1 - gone * 0.84, 1 + gone * 5);
        cover.rotation.z = gone * 0.05;
      } else if (is === 'picture') {
        // It hangs askew on its one nail, and a hand's breadth off the wall below.
        cover.position.set(gone * 0.25, -gone * (o.y - 0.42), 0.03 + gone * 0.11);
        cover.rotation.set(-0.05 - gone * 0.15, 0, 0.09 + gone * 0.03);
      } else {
        cover.position.set(gone * 1.45, gone * 0.04, gone * 0.5);
        cover.rotation.y = -gone * 0.55;
        cover.scale.x = 1 - gone * 0.35;
      }
    });
    this.painted(v, l, world, dt);
    // Whoever has hit the gate three times for nothing sees drops of the same paint, from the drums to where it was used.
    const shown = this.vain < 3 ? 0 : v.off[v.under] || !shutTight(v) ? 0.3 : 1;
    const look = this.trail?.material;
    if (look) {
      look.opacity += (shown - look.opacity) * (1 - Math.exp(-3 * dt));
      this.trail!.visible = look.opacity > 0.01;
      look.emissiveIntensity = 0.5 * Math.max(0, look.opacity - 0.45);
    }
    this.planks.forEach((p, i) => (p.visible = i < v.boards));
    if (moving) gate.updateMatrix();
  }

  /** It takes a lantern, and some steps closer. */
  private painted(v: Vault, l: Lock, world: World, dt: number): void {
    const { paint, hint, peek } = this;
    if (!paint || !hint || !peek) return;
    const key = v.paint.join();
    if (key !== this.was) {
      this.was = key;
      paintOver(paint.pen, v.paint, v.answer, paintOrder(v.answer, hardOf(MAP)));
      paint.map.needsUpdate = true;
    }
    const o = COVERS[v.under];
    if (this.under !== v.under) {
      this.under = v.under;
      const flat = o.is === 'mat';
      this.wall.position.set(o.x, flat ? 0.012 : o.y, o.z);
      this.wall.rotation.y = o.out;
      for (const [m, dx, dy] of [[paint.mesh, 0, 0], [hint, 0.92, -0.28], [peek, SPAN / 2 - 0.06, -TALL / 2 - 0.02]] as const) {
        m.rotation.x = flat ? -Math.PI / 2 : 0;
        m.position.set(dx, flat ? 0 : dy, flat ? -dy : 0.03);
        m.receiveShadow = true;
      }
    }
    const at = coverAt(l, v.under);
    let light = 0;
    for (const p of world.players) if (p.lantern && p.role !== 'killer' && (p.status === 'up' || p.status === 'down') && p.hiding < 0) light = Math.max(light, 1 - (Math.hypot(p.x - at.x, p.z - at.z) - 2.4) / 2.6);
    light = Math.min(1, Math.max(0, light));
    const k = 1 - Math.exp(-4 * dt);
    paint.look.opacity += (light * 0.94 - paint.look.opacity) * k;
    paint.mesh.visible = paint.look.opacity > 0.01 && !!v.off[v.under] && world.time > v.off[v.under] + 0.12;
    const mark = hint.material as THREE.MeshStandardMaterial;
    // They only say that something is under there. Once it is bare they would be read as a part of it.
    mark.opacity += ((v.off[v.under] ? 0 : light * 0.62) - mark.opacity) * k;
    hint.visible = mark.opacity > 0.01;
    const run = peek.material as THREE.MeshStandardMaterial;
    run.opacity = mark.opacity * 1.3;
    peek.visible = hint.visible;
  }
}

/** On the back of the wall with the glass: a tin lamp on a hook. */
function wallLamp(): THREE.Object3D {
  const c = new Clay(36);
  const [x, y] = [DIVIDE.x - 0.36, PANE.y];
  c.tube([[DIVIDE.x - 0.14, y + 0.3, PANE.z], [x, y + 0.34, PANE.z], [x, y + 0.2, PANE.z]], 0.018, { color: DARK, pattern: IRON, sides: 6 });
  c.lathe([x, y, PANE.z], [[0, 0.2], [0.1, 0.13], [0.085, 0.11]], 12, { color: RUST, pattern: IRON });
  c.lathe([x, y, PANE.z], [[0, -0.16], [0.1, -0.16], [0.1, -0.09], [0, -0.09]], 12, { color: RUST, pattern: IRON });
  const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.2, 12), new THREE.MeshStandardMaterial({ color: '#7a5a2c', roughness: 0.4, emissive: '#ffd08a', emissiveIntensity: 1.6 }));
  flame.position.set(x, y + 0.01, PANE.z);
  return new THREE.Group().add(c.mesh(), flame);
}

const shutTight = (v: Vault) => !v.open && !v.broken;

/** A bolt across the gate and its chain, as long as the way to its drum. */
function tie(k: number, y: number, near: boolean): THREE.Mesh {
  const c = new Clay(60 + k);
  const [post, z] = [GATE.x - GATE.w / 2, GATE.z + 0.135];
  const brass = { color: '#b09a52', pattern: IRON };
  c.tube([[post - 0.2, y, z], [post + 0.26, y, z]], 0.03, { ...brass, sides: 8 });
  c.box([post - 0.2, y, z], [0.05, 0.095, 0.095], { ...brass, bevel: 0.015 });
  // To its drum beside it, or up under the roof and away to whatever opens this one.
  if (near) chain(c, [DRUMS[k].x, y, -0.8], [post - 0.22, y, z]);
  else chain(c, [post - 0.24 - k * 0.09, y, z], [post - 0.24 - k * 0.09, 3, z]);
  return c.mesh();
}

/** Drops of paint on the floor, one after the other, as they fall from a brush somebody carries. */
function drops(from: [number, number], to: [number, number]): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const pen = sheet(64, 64);
  pen.fillStyle = '#fff';
  for (const [x, y, r] of [[32, 32, 15], [25, 38, 10], [40, 27, 9], [52, 18, 4], [13, 47, 5], [47, 47, 3]]) {
    pen.beginPath();
    pen.arc(x, y, r, 0, 7);
    pen.fill();
  }
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const long = Math.hypot(dx, dz);
  const [pos, uv, nor, index]: number[][] = [[], [], [], []];
  const n = Math.round(long / 0.24);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const aside = Math.sin(t * 7) * 0.1 * Math.sin(t * Math.PI) + (luck(i + 0.3) - 0.5) * 0.12;
    const [x, z] = [from[0] + dx * t - (dz / long) * aside, from[1] + dz * t + (dx / long) * aside];
    const [r, a] = [0.045 + luck(i + 0.6) * 0.05, luck(i) * 6.28];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, w]) => {
      pos.push(x + (u * Math.cos(a) - w * Math.sin(a)) * r, 0.013, z + (u * Math.sin(a) + w * Math.cos(a)) * r);
      nor.push(0, 1, 0);
      uv.push((u + 1) / 2, (w + 1) / 2);
    });
    const at = i * 4;
    index.push(at, at + 2, at + 1, at, at + 3, at + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setIndex(index);
  const map = new THREE.CanvasTexture(pen.canvas);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: PALE, map, transparent: true, opacity: 0, depthWrite: false, roughness: 1, emissive: PALE, emissiveMap: map, emissiveIntensity: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }));
  mesh.receiveShadow = true;
  return mesh;
}

/** How much of a corner is turned back. */
const FOLD = 0.62;

function chain(c: Clay, a: [number, number, number], b: [number, number, number]): void {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.round(long / 0.13);
  const way = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), way), 'YXZ');
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    c.at([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], [turn.x, turn.y, turn.z], () => {
      c.box([0, 0, 0], i % 2 ? [0.075, 0.022, 0.16] : [0.022, 0.075, 0.16], { color: DARK, pattern: IRON, bevel: 0.01 });
    });
  }
}

/** Turns the near right corner back over itself, so that a sheet looks like something to lift. x and y from its middle, y up. */
function folded(x: number, y: number, w: number, h: number, f: number): [number, number, number] {
  const e = (x - y - (w / 2 + h / 2 - f)) / 2;
  // What is nearly on the crease goes onto it, or the edge has teeth.
  if (Math.abs(e) < 0.017) return [x - e, y + e, 0.012];
  if (e <= 0) return [x, y, 0];
  return [x - 2 * e * 0.9, y + 2 * e * 0.9, 0.035 + 0.05 * Math.sin(Math.min(1, e / (f / 2)) * Math.PI * 0.6)];
}

/** Sailcloth on two nails. */
function cloth(): THREE.Object3D {
  const c = new Clay(21);
  const [w, h] = [SPAN + 0.16, TALL + 0.4];
  c.sheet((u, v) => {
    const [x, y, z] = folded((u - 0.5) * w, h / 2 - v * h, w, h, FOLD);
    return [x * (1 - 0.05 * v), y - 0.1 * Math.sin(u * Math.PI) * (1 - v), z + 0.05 + 0.028 * Math.sin(u * 19 + v * 2) * (0.35 + v) + 0.02 * Math.sin(v * 7)];
  }, 52, 26, { color: '#8f8a70', pattern: CANVAS });
  for (const s of [-1, 1]) c.box([s * (w / 2 - 0.04), h / 2 - 0.02, 0.05], [0.05, 0.05, 0.08], { color: DARK, pattern: IRON, bevel: 0.01 });
  return c.mesh();
}

function framed(): THREE.Object3D {
  const c = new Clay(22);
  const [w, h] = [SPAN + 0.02, TALL + 0.06];
  const wood = { color: '#6b4a2c', pattern: PLANKS, bevel: 0.03 };
  for (const s of [-1, 1]) {
    c.box([0, (s * h) / 2, 0.05], [w + 0.14, 0.12, 0.09], wood);
    c.box([(s * w) / 2, 0, 0.05], [0.12, h + 0.06, 0.09], wood);
  }
  c.box([0, 0, 0.03], [w, h, 0.03], { color: OAK, pattern: PLANKS });
  const mesh = c.mesh();
  const view = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, h - 0.1), new THREE.MeshStandardMaterial({ map: seascape(), roughness: 0.8 }));
  view.position.z = 0.05;
  view.receiveShadow = true;
  mesh.add(view);
  return mesh;
}

/** Woven of palm leaves, with a frayed edge. */
function mat(): THREE.Object3D {
  const c = new Clay(23);
  const [w, d] = [SPAN + 0.35, TALL + 0.4];
  const lay = (from: number, to: number, up: number, color: string) => c.sheet((u, v) => {
    const [x, y, z] = folded((u - 0.5) * w, d / 2 - (from + (to - from) * v) * d, w, d, FOLD);
    // What lay on top lies below once it is turned.
    return [x, 0.012 + z + (z ? -up : up), -y];
  }, 52, Math.max(2, Math.round((to - from) * 26)), { color, pattern: CANVAS });
  lay(0, 1, 0, '#7f6c42');
  for (let i = 0; i < 7; i++) lay((i + 0.3) / 7, (i + 0.7) / 7, 0.008, i % 2 ? '#7a3a30' : '#94804f');
  for (let i = 0; i < 22; i++) for (const s of [-1, 1]) {
    const z = ((i + 0.5) / 22 - 0.5) * d;
    if (s < 0 || z < d / 2 - FOLD) c.box([s * (w / 2 + 0.04), 0.012, z], [0.1, 0.008, 0.02], { color: '#94804f', pattern: CANVAS, bevel: 0.002, turn: [0, c.rand(-0.4, 0.4), 0] });
  }
  const mesh = c.mesh();
  mesh.position.y = 0.01;
  return mesh;
}
const plainStone = new THREE.MeshStandardMaterial({ color: '#7d7365', roughness: 0.95 });

const worksLight = (l: Lock) => { const [s, c] = [Math.sin(l.turn), Math.cos(l.turn)]; return { x: l.x + 0.95 * c - 0.35 * s, y: l.y + 1.75, z: l.z - 0.95 * s - 0.35 * c }; };
/** All the locks of a match. */
export class VaultScene {
  readonly root = new THREE.Group();
  /** The lamp in a cage that stands open. */
  readonly sparks: Spark[] = [];
  /** What glows in the air by itself. */
  readonly glows: Glow[] = [];
  private cages: Cage[] = [];

  private arcs = new Arcs();

  constructor(world: World) {
    this.root.add(this.arcs.mesh);
    world.vaults?.forEach((v, i) => {
      if (!LOCKS[i]) return;
      const cage = new Cage(LOCKS[i], v);
      this.cages.push(cage);
      this.root.add(cage.root);
    });
  }

  thing(id: number): THREE.Object3D | undefined {
    return this.cages[Math.floor(id / 10)]?.things[id % 10];
  }

  /** What the camera should lean in at: all three drums from in front of them, or bare paint. */
  regard(world: World, p: Player): Regard | undefined {
    for (const [i, v] of (world.vaults ?? []).entries()) {
      const l = LOCKS[i];
      if (!l || p.status !== 'up' || p.role === 'killer' || !inHouse(l, p) || inCage(l, p) || Math.hypot(p.x - l.x, p.z - l.z) > l.r) continue;
      const touch = touchFor(world, p);
      // No fixed view of a whole panel here. Look through your own eyes at the part in reach.
      if (touch?.do === 'face') return headAt(l, touch.head);
      if (touch?.do === 'ring') return bellAt(l, touch.bell);
      if (touch?.do === 'play') return chimeAt(l);
      if (touch?.do === 'pull' || touch?.do === 'smear') return coverAt(l, touch.do === 'pull' ? touch.cover : v.under);
      // Before the map it stays, also between two plates and on one that is found already, until the lamp goes out.
      if (touch?.do === 'turn' || touch?.do === 'push' || (l.kind === 'slides' && !v.open && !v.broken && (out(v, world.time) || world.time < v.lit! || shaking(v, world.time)) && touch?.do !== 'wind' && atWorks(p))) return { ...worksAt(l), turn: l.works.turn };
      // Let go by the crank they go on seeing the picture, and that one in it is still missing.
      if (touch?.do === 'wind' || (l.kind === 'slides' && v.helps && shut(v) && atLamp(p, l))) return crankView(l, p);
      if (l.kind !== 'wheels') continue;
      const at = coverAt(l, v.under);
      if (v.off[v.under] && Math.hypot(p.x - at.x, p.z - at.z) < 2.6) return at;
    }
    return undefined;
  }

  update(world: World, camera: THREE.Camera, dt: number, time: number, me: number): void {
    this.sparks.length = this.glows.length = 0;
    this.arcs.mesh.visible = false;
    const mine = world.players[me];
    const touch = mine?.status === 'up' && mine.limp <= 0 ? touchFor(world, mine) : undefined;
    this.cages.forEach((cage, i) => {
      const [v, l] = [world.vaults?.[i], LOCKS[i]];
      if (!v || !l) return;
      cage.update(v, l, world, camera, dt, time, touch?.vault !== i ? -1 : touch.do === 'turn' ? touch.drum : touch.do === 'push' ? touch.place : touch.do === 'ring' ? touch.bell : touch.do === 'face' ? touch.head : -1);
      if (cage.glow > 0.02) this.sparks.push({ ...fromHouse(l.lamp, PICTURE.x + 1, PICTURE.z), y: l.y + PICTURE.y, power: 5 * cage.glow });
      // Through the glass, into the front room.
      if (cage.glow > 0.02 && l.dressed) this.sparks.push({ ...fromHouse(l, DIVIDE.x + 0.75, PANE.z), y: l.y + PANE.y, power: 3 * cage.glow });
      // The same from the lamp behind the drums, on the side one stands on.
      if (cage.lamp) this.sparks.push({ ...fromHouse(l, DIVIDE.x + (toHouse(l, camera.position).x > DIVIDE.x ? 0.75 : -0.75), PANE.z), y: l.y + PANE.y, power: 3 * cage.lamp });
      const on = v.open ? ease((world.time - v.since - 0.2) / 0.5) : 0;
      // And on the drums, as long as they are what counts.
      if (cage.call > 0.02 && (l.kind === 'wheels' || l.kind === 'slides')) this.sparks.push({ ...worksLight(l), power: 7 * cage.call });
      for (const b of cage.heads?.lights ?? []) if (b.on > 0.03) this.sparks.push({ ...fromHouse(l.works, b.x, b.z), y: l.y + b.y, power: 5 * b.on, color: b.color });
      if (cage.belfry) {
        for (const b of cage.belfry.lights) if (b.on > 0.03) {
          const at = { ...fromHouse(l.works, b.x, b.z), y: l.y + BELL_Y };
          this.sparks.push({ ...at, power: 9 * b.on, color: b.color });
          this.glows.push({ ...at, color: b.color, tight: 1.5, power: 0.05 * b.on });
        }
        if (cage.belfry.call > 0.05) this.sparks.push({ ...fromHouse(l.works, CHIME.x + 0.45, CHIME.z), y: l.y + 1.35, power: 5 * cage.belfry.call });
      }
      // Always a little, so that what lies there is seen from the door.
      this.sparks.push({ ...fromHouse(l.cage, SHELF.x, SHELF.z + 0.3), y: l.y + 2.3, power: 3 + 8 * on });
      // A battery is a dark box behind dark bars, so while it lies there it lights its cage itself.
      const part = world.items[v.item];
      if (part.kind === 'battery' && part.holder === ON_GROUND && inCage(l, part)) {
        // The same sparks that show a battery's place in the jungle, between its two poles, and their light with them.
        const beat = this.arcs.crackle(part, l.y + SHELF.h, camera, time);
        this.sparks.push({ x: part.x + (camera.position.x - part.x) * 0.12, y: l.y + SHELF.h + 0.95, z: part.z + (camera.position.z - part.z) * 0.12, power: 9 + 9 * beat, color: VOLT });
        this.glows.push({ x: part.x, y: l.y + SHELF.h + 0.5, z: part.z, color: VOLT, tight: 1.6, power: (0.02 + 0.03 * beat) * Math.min(1, Math.max(0, (14 - Math.hypot(camera.position.x - part.x, camera.position.z - part.z)) / 5)) });
      }
    });
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      if (this.cages.some((c) => c.owns(o))) o.material.dispose();
      for (const m of [o.material].flat()) if (m.map) { m.map.dispose(); m.bumpMap?.dispose(); m.dispose(); }
    });
  }
}
