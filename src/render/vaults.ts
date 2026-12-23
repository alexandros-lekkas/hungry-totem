/**
 * What is locked and what locks it (sim/vaults.ts): the cage and its gate, three stone drums with carved signs, what hangs over
 * the painting, and the painting itself, which only lantern light brings out. The house round it is drawn by buildings.ts.
 * Everything that moves follows from the times in `world.vaults`, so every screen shows the same without being told more.
 */
import * as THREE from 'three';
import type { Player, World } from '../sim/game';
import { LOCKS } from '../sim/island';
import { BOARDS, CAGE, COVERS, DRUM, DRUMS, GATE, HOUSE, SHELF, inCage, inHouse, type Lock } from '../sim/vaulthouse';
import { DROP, RISE, SIGNS, coverAt, drumAt, coverOf, fits, touchFor, type Vault } from '../sim/vaults';
import { Clay } from './clay';
import { CANVAS, IRON, PLANKS, PLASTER, STONE } from './patterns';
import type { Spark } from './twists';

const RUST = '#5d4a3f';
const DARK = '#38322e';
const ROCK = '#837a6e';
const OAK = '#66482f';
const PALE = '#d9e2c4';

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

/** Three signs with a wide brush, in the order of the drums, and what has run down since. */
function paintOver(c: Pen, signs: number[], wrong: number[]): void {
  const { width: w, height: h } = c.canvas;
  c.clearRect(0, 0, w, h);
  signs.forEach((s, k) => {
    const x = (k + 0.5) * (w / 3);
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
  private paint: { mesh: THREE.Mesh; look: THREE.MeshStandardMaterial; pen: Pen; map: THREE.CanvasTexture };
  private hint: THREE.Mesh;
  private readonly peek: THREE.Mesh;
  private planks: THREE.Mesh[] = [];
  private arrows: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>[] = [];
  private chosen: { value: number }[] = [];
  private wall = new THREE.Group();
  private under = -1;
  private was = '';
  private far = 0;
  /** What interact.ts lights up: drums, covers, painting, gate. */
  readonly things: (THREE.Object3D | undefined)[];

  constructor(l: Lock, v: Vault) {
    const { root } = this;
    root.position.set(l.x, l.y, l.z);
    root.rotation.y = l.turn;
    root.add(this.still(), (this.gate = this.makeGate()));
    const [map, bump] = drumSkin();
    DRUMS.forEach((d, k) => {
      const look = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 5, roughness: 0.95, emissive: '#ffb14a', emissiveIntensity: 0, emissiveMap: bump });
      this.chosen.push(foremost(look, l.turn));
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
      root.add(at);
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
    root.add(this.wall);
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
    this.things = [...this.drums, ...this.covers, mesh, this.gate, this.gate];
  }

  /** What never moves: bars, frame, the stones, the winch, and what a boathouse has about. */
  private still(): THREE.Mesh {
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
    // The stone it lies on.
    c.stones([SHELF.x, SHELF.h / 2, SHELF.z], [0.85, SHELF.h, 0.6], { color: ROCK, size: 0.6 });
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
    // The winch: a frame, a barrel, and the chain over the ceiling to the gate.
    for (const x of [0.1, 1.72]) for (const z of [-1.55, -3.1]) c.box([x, 1, z], [0.16, 2, 0.16], { color: OAK, pattern: PLANKS, rough: 0.01 });
    for (const y of [0.35, 1.98]) for (const z of [-1.55, -3.1]) c.box([0.91, y, z], [1.8, 0.14, 0.14], { color: OAK, pattern: PLANKS });
    c.tube([[0.12, 1.45, -2.35], [1.72, 1.45, -2.35]], 0.3, { color: OAK, pattern: PLANKS, sides: 12 });
    for (let x = 0.4; x < 1.5; x += 0.13) c.tube(Array.from({ length: 9 }, (_, i): [number, number, number] => [x + i * 0.012, 1.45 + Math.cos(i * 0.785) * 0.32, -2.35 + Math.sin(i * 0.785) * 0.32]), 0.03, { ...dark, sides: 5, steps: 12 });
    chain(c, [1.2, 1.7, -2.2], [1.2, top - 0.12, -1.7]);
    chain(c, [1.2, top - 0.12, -1.7], [GATE.x, top - 0.12, front - 0.05]);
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
      c.tube([[x, 0.14, 0], [x, GATE.h, 0]], 0.034, { ...iron, sides: 6 });
      // Points that sink into the sill.
      c.tube([[x, 0.16, 0], [x, 0, 0]], (t) => 0.036 * (1 - t) + 0.004, { ...iron, sides: 6 });
    }
    for (const y of [0.28, 1.15, GATE.h - 0.06]) c.box([0, y, 0], [GATE.w, 0.1, 0.075], { ...iron, bevel: 0.018 });
    for (const y of [0.28, 1.15]) for (let i = 0; i < 8; i += 1) c.box([-GATE.w / 2 + 0.09 + (i * (GATE.w - 0.18)) / 7, y, 0.045], [0.05, 0.05, 0.03], { color: DARK, pattern: IRON, bevel: 0.01 });
    const gate = c.mesh();
    gate.position.set(GATE.x, 0, GATE.z);
    return gate;
  }

  owns(o: THREE.Object3D): boolean {
    return this.arrows.some((a) => a === o);
  }

  /** `hand`: the drum E would turn for whoever looks, or -1. */
  update(v: Vault, l: Lock, world: World, camera: THREE.Camera, dt: number, time: number, hand: number): void {
    const { root, gate } = this;
    this.far = Math.hypot(camera.position.x - l.x, camera.position.z - l.z);
    root.visible = this.far < 48;
    if (!root.visible) return;
    const now = world.time;
    // Up with a heave and a click at every tooth, down like a stone.
    const t = (now - v.since) / (v.open ? RISE : DROP);
    const up = v.open ? ease(t) : 1 - Math.min(1, Math.max(0, t)) ** 2;
    const jolt = Math.max(0, 1 - (now - v.hit) * 5) + (!v.open && t > 1 ? Math.max(0, 1 - (t - 1) * 1.4) * 0.6 : 0);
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
      gate.position.set(GATE.x + Math.sin(time * 71) * 0.012 * jolt, up * 2.56 + (v.bent / 8) * 0.12 + Math.abs(Math.sin(time * 60)) * 0.02 * jolt, GATE.z - 0.004 * v.bent + Math.sin(time * 63) * 0.02 * jolt);
      gate.rotation.set(-0.016 * v.bent, 0, 0.012 * v.bent * (v.bent % 2 ? 1 : 0.6));
    }
    const moving = !v.broken && t > 0 && t < 1;
    this.gears.forEach((g, i) => (g.rotation.y = (i ? -1.4 : 1) * up * 7));
    this.drums.forEach((d, k) => {
      const goal = -((v.drums[k] + 0.5) / SIGNS) * Math.PI * 2;
      // Always onwards, the way a hand pushes it, with a little too far and back at the end.
      const left = ((((this.spins[k] - goal) % (Math.PI * 2)) + Math.PI * 2 + 0.05) % (Math.PI * 2)) - 0.05;
      this.spins[k] -= left * (1 - Math.exp(-13 * dt));
      const since = now - v.turned[k];
      d.rotation.y = this.spins[k] + (since > 0 && since < 0.6 ? Math.sin(since * 34) * 0.02 * Math.exp(-since * 9) : 0);
      const lit = v.broken ? 0 : v.open ? 0.55 : v.helps && fits(v, k) ? 0.4 + 0.12 * Math.sin(time * 2.2 + k) : 0;
      // The one your hand is on comes forward and lights up, its arrow with it. The other two stay plain.
      const on = this.chosen[k];
      on.value += ((hand === k ? 1 : 0) - on.value) * (1 - Math.exp(-18 * dt));
      d.position.z = DRUMS[k].z + 0.034 * on.value;
      const arrow = this.arrows[k];
      arrow.position.z = -0.755 + 0.04 * on.value;
      arrow.scale.setScalar(1 + 0.3 * on.value);
      arrow.material.emissiveIntensity = 1.5 * on.value;
      this.stones[k].emissiveIntensity += (lit - this.stones[k].emissiveIntensity) * (1 - Math.exp(-5 * dt));
    });
    COVERS.forEach((o, k) => {
      const cover = this.covers[k];
      const gone = v.off[k] ? ease((now - v.off[k]) / 0.55) : 0;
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
    this.planks.forEach((p, i) => (p.visible = i < v.boards));
    if (moving) gate.updateMatrix();
  }

  /** It takes a lantern, and some steps closer. */
  private painted(v: Vault, l: Lock, world: World, dt: number): void {
    const { paint, hint } = this;
    const key = v.paint.join();
    if (key !== this.was) {
      this.was = key;
      paintOver(paint.pen, v.paint, v.answer);
      paint.map.needsUpdate = true;
    }
    const o = COVERS[v.under];
    if (this.under !== v.under) {
      this.under = v.under;
      const flat = o.is === 'mat';
      this.wall.position.set(o.x, flat ? 0.012 : o.y, o.z);
      this.wall.rotation.y = o.out;
      for (const [m, dx, dy] of [[paint.mesh, 0, 0], [hint, 0.92, -0.28], [this.peek, SPAN / 2 - 0.06, -TALL / 2 - 0.02]] as const) {
        m.rotation.x = flat ? -Math.PI / 2 : 0;
        m.position.set(dx, flat ? 0 : dy, flat ? -dy : 0.03);
        m.receiveShadow = true;
      }
    }
    const [s, c] = [Math.sin(l.turn), Math.cos(l.turn)];
    const at = { x: l.x + o.x * c + o.z * s, z: l.z - o.x * s + o.z * c };
    let light = 0;
    for (const p of world.players) if (p.lantern && p.role !== 'killer' && (p.status === 'up' || p.status === 'down') && p.hiding < 0) light = Math.max(light, 1 - (Math.hypot(p.x - at.x, p.z - at.z) - 2.4) / 2.6);
    light = Math.min(1, Math.max(0, light));
    const k = 1 - Math.exp(-4 * dt);
    paint.look.opacity += (light * 0.94 - paint.look.opacity) * k;
    paint.mesh.visible = paint.look.opacity > 0.01 && !!v.off[v.under] && world.time > v.off[v.under] + 0.12;
    const mark = hint.material as THREE.MeshStandardMaterial;
    mark.opacity += (light * 0.62 - mark.opacity) * k;
    hint.visible = mark.opacity > 0.01;
    const run = this.peek.material as THREE.MeshStandardMaterial;
    run.opacity = mark.opacity * 1.3;
    this.peek.visible = hint.visible;
  }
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

/** All the locks of a match. */
export class VaultScene {
  readonly root = new THREE.Group();
  /** The lamp in a cage that stands open. */
  readonly sparks: Spark[] = [];
  private cages: Cage[] = [];

  constructor(world: World) {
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
  regard(world: World, p: Player): { x: number; y: number; z: number; turn?: number } | undefined {
    for (const [i, v] of (world.vaults ?? []).entries()) {
      const l = LOCKS[i];
      if (!l || p.status !== 'up' || p.role === 'killer' || !inHouse(l, p) || inCage(l, p) || Math.hypot(p.x - l.x, p.z - l.z) > 9) continue;
      const touch = touchFor(world, p);
      if (touch?.do === 'turn') return { ...drumAt(l, 1), turn: l.turn };
      const at = coverAt(l, v.under);
      if (v.off[v.under] && Math.hypot(p.x - at.x, p.z - at.z) < 2.6) return at;
    }
    return undefined;
  }

  update(world: World, camera: THREE.Camera, dt: number, time: number, me: number): void {
    this.sparks.length = 0;
    const mine = world.players[me];
    const touch = mine?.status === 'up' && mine.limp <= 0 ? touchFor(world, mine) : undefined;
    this.cages.forEach((cage, i) => {
      const [v, l] = [world.vaults?.[i], LOCKS[i]];
      if (!v || !l) return;
      cage.update(v, l, world, camera, dt, time, touch?.do === 'turn' && touch.vault === i ? touch.drum : -1);
      const on = v.open ? ease((world.time - v.since - 0.2) / 0.5) : 0;
      const [s, c] = [Math.sin(l.turn), Math.cos(l.turn)];
      const [x, z] = [SHELF.x, SHELF.z + 0.3];
      // Always a little, so that what lies there is seen from the door.
      this.sparks.push({ x: l.x + x * c + z * s, y: l.y + 2.3, z: l.z - x * s + z * c, power: 3 + 8 * on });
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
