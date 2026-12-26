/**
 * The post office (sim/vaults.ts, kind 'slides'): a map of the world over six brass plates, a frame for the photo of each place asked for, and in the
 * back room the projector with its crank and the picture it throws. Between them milky glass. Everything is painted here, and nothing has a name on it.
 */
import { CRANK, winding } from './toil';
import * as THREE from 'three';
import type { World } from '../sim/game';
import { BOARD, DIVIDE, PANE, PICTURE, PLACES_ON_MAP, PROJECTOR, plateX } from '../sim/vaulthouse';
import { paintMask } from './masks';
import { found, out, type Vault } from '../sim/vaults';
import { MAP as MAP_NUMBER, hardOf, maskedOf } from '../sim/island';
import { masksOf, type Mask } from '../sim/masks';
import { Clay } from './clay';
import { IRON, SMOOTH, PLANKS } from './patterns';

type Pen = CanvasRenderingContext2D;
const OAK = '#66482f';
const DARK = '#38322e';
const BRASS = '#b09a52';
/** The lamp of the projector, and the light of everything that is right. */
const WARM = '#ffd08a';
const GREEN = '#74e68c';
const sheet = (w: number, h: number): Pen => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')!;
const luck = (i: number) => ((Math.sin(i * 91.7 + 4.3) * 43758.5453) % 1 + 1) % 1;
const texture = (c: Pen): THREE.CanvasTexture => Object.assign(new THREE.CanvasTexture(c.canvas), { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 });
const area = (c: Pen, color: string, ...points: number[]): void => {
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.fill();
};
const stroke = (c: Pen, wide: number, ...points: number[]): void => {
  c.lineWidth = wide;
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.stroke();
};

/** From west to east, as on the map: where each is, its sign on the plate (within -1 to 1), and its picture (400 x 284). */
const PLACES: { at: [lon: number, lat: number]; sign: (c: Pen) => void; view: (c: Pen) => void }[] = [
  { // Rio: the statue on its mountain over the bay
    at: [-43, -23],
    sign: (c) => { stroke(c, 0.3, 0, -0.5, 0, 0.9); stroke(c, 0.24, -0.92, -0.3, 0.92, -0.3); c.beginPath(); c.arc(0, -0.76, 0.2, 0, 7); c.fill(); },
    view: (c) => {
      sky(c, '#5f7f8a', '#e0b98a', 190);
      area(c, '#5a7d84', 0, 188, 400, 188, 400, 284, 0, 284);
      area(c, '#3f5a52', 250, 196, 292, 120, 318, 112, 340, 140, 372, 196);
      area(c, '#4b6a60', 0, 200, 60, 164, 120, 196, 170, 204);
      area(c, '#2c3d33', 40, 284, 122, 196, 158, 176, 196, 190, 290, 284);
      c.fillStyle = '#efe7d2';
      c.beginPath(); c.arc(158, 58, 10, 0, 7); c.fill();
      area(c, '#efe7d2', 146, 70, 170, 70, 176, 176, 140, 176);
      area(c, '#efe7d2', 66, 80, 146, 72, 170, 72, 250, 80, 250, 90, 172, 98, 144, 98, 66, 90);
      area(c, '#bfb49b', 162, 70, 170, 70, 176, 176, 164, 176);
      area(c, '#8f8670', 134, 176, 182, 176, 182, 190, 134, 190);
    },
  },
  { // Stonehenge
    at: [-2, 51],
    sign: (c) => { for (let i = 0; i < 8; i++) { c.save(); c.rotate(i * 0.785); c.fillRect(-0.16, -0.95, 0.32, 0.3); c.restore(); } c.beginPath(); c.arc(0, 0, 0.17, 0, 7); c.fill(); },
    view: (c) => {
      sky(c, '#6d7679', '#d6c9a8', 180);
      area(c, '#5d6b43', 0, 176, 400, 170, 400, 284, 0, 284);
      const stone = (x: number, y: number, w: number, h: number, dark: boolean) => { area(c, dark ? '#565349' : '#8b8577', x, y - h, x + w * 0.94, y - h - 3, x + w, y, x - 3, y); area(c, dark ? '#403e37' : '#676255', x + w * 0.66, y - h, x + w * 0.94, y - h - 3, x + w, y, x + w * 0.62, y); };
      for (const x of [104, 146, 190, 236, 276]) stone(x, 188, 18, 62, true);
      area(c, '#4b483f', 100, 116, 216, 114, 216, 128, 100, 130);
      for (const [x, h] of [[42, 104], [110, 108], [246, 110], [318, 100]]) stone(x, 236, 32, h, false);
      area(c, '#9a9484', 34, 118, 150, 114, 152, 134, 36, 138);
      area(c, '#9a9484', 238, 112, 358, 120, 356, 140, 238, 132);
      stone(186, 254, 46, 24, false);
    },
  },
  { // Athens: the Parthenon on its rock
    at: [24, 38],
    sign: (c) => { area(c, '#fff', -0.95, -0.32, 0, -0.92, 0.95, -0.32); for (const x of [-0.72, -0.24, 0.24, 0.72]) c.fillRect(x - 0.11, -0.22, 0.22, 0.82); c.fillRect(-0.95, 0.66, 1.9, 0.24); },
    view: (c) => {
      sky(c, '#5d8296', '#f0cf9a', 170);
      area(c, '#8e7a5c', 0, 284, 0, 236, 46, 196, 366, 190, 400, 224, 400, 284);
      for (let i = 0; i < 40; i++) { c.fillStyle = luck(i) < 0.5 ? '#76644a' : '#a08a68'; c.fillRect(luck(i + 0.2) * 390, 206 + luck(i + 0.5) * 74, 8 + luck(i) * 30, 4); }
      area(c, '#d9c8a2', 60, 190, 350, 186, 350, 196, 56, 200);
      for (let i = 0; i < 9; i++) { const x = 74 + i * 31.5; c.fillStyle = '#efe0bc'; c.fillRect(x, 102, 13, 88); c.fillStyle = '#a8946c'; c.fillRect(x + 9, 102, 5, 88); }
      area(c, '#e6d5ae', 64, 86, 344, 84, 344, 103, 64, 104);
      // The gable has a gap in it.
      area(c, '#dccaa0', 62, 86, 172, 48, 186, 52, 190, 86);
      area(c, '#dccaa0', 262, 85, 270, 66, 346, 84);
    },
  },
  { // Giza: three pyramids in the sand, one side of each in the sun
    at: [31, 30],
    sign: (c) => { for (const [x, half] of [[-0.74, 0.25], [-0.02, 0.45], [0.73, 0.28]]) area(c, '#fff', x - half, 0.52, x, 0.52 - half * 2.2, x + half, 0.52); },
    view: (c) => {
      sky(c, '#5f93ad', '#f3e2b6', 200);
      c.fillStyle = '#fff3cf';
      c.beginPath(); c.arc(342, 46, 17, 0, 7); c.fill();
      area(c, '#d9ae6a', 0, 206, 400, 200, 400, 284, 0, 284);
      const peak = (x: number, half: number, high: number, foot: number) => {
        area(c, '#b98d50', x - half, foot, x - half * 1.5, foot + half * 0.2, x + half * 0.2, foot + half * 0.2, x + half * 0.3, foot);
        area(c, '#e9c583', x + half, foot, x, foot - high, x - half * 0.25, foot + 5);
        area(c, '#85633a', x - half, foot, x, foot - high, x - half * 0.25, foot + 5);
      };
      peak(196, 118, 158, 206);
      peak(318, 76, 98, 218);
      peak(74, 62, 78, 222);
      for (let i = 0; i < 26; i++) { c.fillStyle = luck(i) < 0.5 ? '#c79a57' : '#e6c287'; c.fillRect(luck(i + 0.3) * 380, 246 + luck(i + 0.6) * 34, 14 + luck(i) * 40, 2); }
    },
  },
  { // Agra: the dome between its towers, and the long water before it
    at: [78, 27],
    sign: (c) => { c.beginPath(); c.moveTo(-0.5, 0.35); c.bezierCurveTo(-0.85, -0.35, -0.1, -0.5, 0, -0.95); c.bezierCurveTo(0.1, -0.5, 0.85, -0.35, 0.5, 0.35); c.fill(); c.fillRect(-0.95, 0.45, 1.9, 0.42); for (const x of [-0.9, 0.9]) c.fillRect(x - 0.08, -0.45, 0.16, 1.2); },
    view: (c) => {
      sky(c, '#8297a8', '#efc7b0', 170);
      area(c, '#55694a', 0, 178, 400, 178, 400, 284, 0, 284);
      area(c, '#8fa6ae', 186, 184, 214, 184, 262, 284, 138, 284);
      for (const x of [62, 330]) { c.fillStyle = '#e9e2d4'; c.fillRect(x, 74, 10, 104); c.beginPath(); c.arc(x + 5, 72, 8, 3.1, 6.3); c.fill(); }
      c.fillStyle = '#f3ecdf'; c.fillRect(126, 112, 148, 66); c.fillStyle = '#c9bda9'; c.fillRect(244, 112, 30, 66);
      c.fillStyle = '#f3ecdf';
      c.beginPath(); c.moveTo(166, 114); c.bezierCurveTo(138, 66, 192, 52, 200, 24); c.bezierCurveTo(208, 52, 262, 66, 234, 114); c.fill();
      for (const x of [142, 250]) { c.beginPath(); c.arc(x + 4, 108, 14, 3.1, 6.3); c.fill(); }
      c.fillStyle = '#7b6e60'; c.beginPath(); c.moveTo(184, 178); c.lineTo(184, 142); c.quadraticCurveTo(186, 128, 200, 122); c.quadraticCurveTo(214, 128, 216, 142); c.lineTo(216, 178); c.fill();
    },
  },
  { // Fuji: the cone with snow on it over a lake
    at: [138, 35],
    sign: (c) => { area(c, '#fff', -0.98, 0.82, -0.24, -0.62, 0.24, -0.62, 0.98, 0.82); c.globalCompositeOperation = 'destination-out'; stroke(c, 0.17, -0.66, 0.14, -0.3, -0.08, -0.08, 0.2, 0.16, -0.08, 0.36, 0.2, 0.68, 0.08); c.globalCompositeOperation = 'source-over'; },
    view: (c) => {
      sky(c, '#5b6f92', '#eab8a0', 186);
      area(c, '#4d6075', 10, 196, 92, 150, 160, 74, 184, 56, 222, 54, 246, 74, 316, 150, 396, 196);
      area(c, '#f4eee6', 126, 112, 160, 74, 184, 56, 222, 54, 246, 74, 282, 114, 258, 104, 244, 126, 222, 104, 204, 130, 186, 106, 164, 124, 150, 104);
      area(c, '#71869a', 0, 194, 400, 194, 400, 284, 0, 284);
      area(c, '#5f738a', 60, 196, 186, 250, 222, 250, 340, 196);
      stroke2(c, '#2b2a28', 7, 400, 60, 330, 44, 290, 52, 262, 42);
      for (let i = 0; i < 70; i++) { c.fillStyle = luck(i) < 0.6 ? '#f0b9bd' : '#d98f98'; c.beginPath(); c.arc(262 + luck(i + 0.4) * 138, 30 + luck(i + 0.7) * 44, 3 + luck(i) * 5, 0, 7); c.fill(); }
    },
  },
];
function stroke2(c: Pen, color: string, wide: number, ...points: number[]): void {
  c.strokeStyle = color;
  stroke(c, wide, ...points);
}
function sky(c: Pen, from: string, to: string, down: number): void {
  const g = c.createLinearGradient(0, 0, 0, down);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  c.fillStyle = g;
  c.fillRect(0, 0, 400, 284);
}

/** Where each of the three stands in the picture: middle and size. Faces are tall and stand in a row. */
const SPOTS = [[103, 211], [200, 74], [297, 211]].map(([x, y]) => ({ x, y, w: 186, h: 132, size: 0.465 }));
/** The plate's sign in the corner of its picture. */
const BADGE = 58;
const ROW = [68, 200, 332].map((x) => ({ x, y: 142, w: 124, h: 240, size: 0.86 }));
/** All that is asked for, from left to right as on the board, and what is found green. As an old slide throws it: faded, soft at the edge, with dust on it. */
function slide(c: Pen, places: number[], done: number[], masks?: Mask[]): void {
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  c.fillStyle = done.length === places.length ? '#e9dcb6' : '#17130d';
  c.fillRect(0, 0, 400, 284);
  if (done.length < places.length) places.forEach((place, n) => {
    const { x, y, w, h, size } = (masks ? ROW : SPOTS)[n];
    c.save();
    c.beginPath();
    c.rect(x - w / 2, y - h / 2, w, h);
    c.clip();
    c.translate(x, y);
    c.scale(size, size);
    c.translate(-200, -142);
    if (masks) maskView(c, masks[place]);
    else PLACES[place].view(c);
    c.restore();
    // It is the plate itself that hangs there: its brass all round, and its sign.
    if (!masks) {
      c.strokeStyle = '#c2aa5e';
      c.lineWidth = 8;
      c.strokeRect(x - w / 2 + 4, y - h / 2 + 4, w - 8, h - 8);
      c.drawImage(plateSkin(place).image as HTMLCanvasElement, x - w / 2, y - h / 2, BADGE, BADGE);
    }
    if (!done.includes(place)) return;
    c.globalAlpha = 0.72;
    c.fillStyle = '#1f3f28';
    c.fillRect(x - w / 2, y - h / 2, w, h);
    c.globalAlpha = 1;
    c.strokeStyle = GREEN;
    c.lineWidth = 7;
    c.strokeRect(x - w / 2 + 4, y - h / 2 + 4, w - 8, h - 8);
  });
  c.globalAlpha = 0.16;
  c.fillStyle = '#c98f4a';
  c.fillRect(0, 0, 400, 284);
  for (let i = 0; i < 60; i++) {
    c.globalAlpha = 0.25 * luck(i);
    c.fillStyle = luck(i + 0.5) < 0.5 ? '#1c1712' : '#fff3d0';
    c.fillRect(luck(i + 0.1) * 400, luck(i + 0.2) * 284, 1.5, 1.5 + luck(i + 0.3) * 14);
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'destination-in';
  const g = c.createRadialGradient(200, 142, 90, 200, 142, 236);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.72, 'rgba(255,255,255,0.82)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 400, 284);
  c.globalCompositeOperation = 'source-over';
}

/** Coasts as somebody drew them from memory, in degrees. */
const LANDS: number[][] = [
  [-166, 66, -140, 70, -95, 72, -80, 63, -92, 57, -80, 52, -62, 57, -54, 48, -70, 43, -81, 31, -81, 25, -90, 29, -97, 26, -96, 19, -88, 21, -83, 10, -79, 8, -95, 16, -106, 23, -117, 33, -124, 42, -124, 49, -140, 59, -158, 56],
  [-78, 8, -62, 10, -50, 0, -35, -7, -40, -22, -48, -28, -57, -37, -65, -43, -68, -54, -74, -50, -71, -30, -71, -18, -81, -5],
  [-10, 37, -9, 43, -1, 44, -4, 48, 3, 51, 9, 54, 11, 59, 5, 60, 14, 68, 28, 71, 60, 69, 80, 73, 105, 77, 140, 72, 178, 68, 162, 60, 156, 52, 142, 59, 135, 54, 141, 46, 129, 42, 126, 35, 121, 39, 122, 30, 108, 20, 105, 9, 100, 13, 103, 2, 98, 9, 92, 22, 80, 15, 77, 8, 72, 20, 60, 25, 50, 30, 57, 23, 44, 13, 35, 29, 36, 36, 27, 37, 23, 37, 19, 42, 13, 45, 18, 40, 15, 38, 8, 44, 0, 40, -5, 36],
  [-6, 35, 10, 37, 20, 32, 32, 31, 43, 12, 51, 11, 40, -5, 40, -16, 33, -27, 26, -34, 18, -34, 12, -17, 9, 1, 5, 5, -8, 5, -17, 14, -16, 23],
  [114, -22, 130, -12, 137, -12, 141, -17, 143, -11, 153, -26, 150, -37, 140, -38, 131, -32, 116, -34],
  [-5, 50, 1, 52, -3, 58, -6, 56, -3, 53], [131, 32, 140, 36, 142, 43, 145, 44, 139, 40, 135, 35], [-55, 60, -40, 60, -22, 71, -30, 82, -60, 78], [44, -25, 50, -16, 48, -24], [96, 5, 106, -6, 114, -8, 104, -4], [109, 1, 118, 5, 116, -4], [131, -1, 147, -6, 150, -10, 138, -8],
];
const MAP = { w: 2.16, h: 1.02, y: 1.98 };
const across = ([lon, lat]: [number, number], w: number, h: number): [number, number] => [((lon + 168) / 348) * w, ((78 - lat) / 136) * h];
function atlas(): THREE.CanvasTexture {
  const [w, h] = [1024, 484];
  const c = sheet(w, h);
  c.fillStyle = '#7f8f86';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#6d7d75';
  for (let i = 1; i < 12; i++) stroke(c, 1.5, (i * w) / 12, 0, (i * w) / 12, h);
  for (let i = 1; i < 6; i++) stroke(c, 1.5, 0, (i * h) / 6, w, (i * h) / 6);
  c.lineJoin = 'round';
  for (const l of LANDS) {
    c.beginPath();
    for (let i = 0; i < l.length; i += 2) c.lineTo(...across([l[i], l[i + 1]], w, h));
    c.closePath();
    c.strokeStyle = '#5a5138';
    c.lineWidth = 6;
    c.stroke();
    c.fillStyle = '#c2ac79';
    c.fill();
  }
  // A thread from every place down to its plate.
  c.strokeStyle = '#8c2f28';
  c.fillStyle = '#c33f33';
  PLACES.forEach((p, k) => {
    const [x, y] = across(p.at, w, h);
    stroke(c, 4, x, y, ((plateX(k) - BOARD.x) / MAP.w + 0.5) * w, h);
    c.beginPath();
    c.arc(x, y, 9, 0, 7);
    c.fill();
  });
  // Damp, dust and folds.
  for (let i = 0; i < 500; i++) {
    c.globalAlpha = 0.1;
    c.fillStyle = luck(i) < 0.6 ? '#2e2a1e' : '#e8dcb4';
    c.fillRect(luck(i + 0.3) * w, luck(i + 0.6) * h, 3 + luck(i) * 22, 2 + luck(i + 0.8) * 4);
  }
  c.globalAlpha = 0.3;
  c.fillStyle = '#4b4331';
  for (const x of [w * 0.25, w * 0.5, w * 0.75]) c.fillRect(x, 0, 2.5, h);
  c.globalAlpha = 1;
  return texture(c);
}

/** All six signs, each on its own piece of brass. */
function plateSkin(k: number): THREE.CanvasTexture {
  const c = sheet(128, 128);
  c.translate(64, 64);
  c.scale(44, 44);
  c.lineCap = 'butt';
  c.lineJoin = 'miter';
  c.strokeStyle = c.fillStyle = '#fff';
  PLACES[k].sign(c);
  c.setTransform(1, 0, 0, 1, 0, 0);
  // Dark sign on brass.
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = '#1d1811';
  c.fillRect(0, 0, 128, 128);
  c.globalCompositeOperation = 'destination-over';
  c.fillStyle = '#c2aa5e';
  c.fillRect(0, 0, 128, 128);
  c.globalCompositeOperation = 'source-over';
  return texture(c);
}

/** A mask on dark boards. */
function maskSkin(mask: Mask): THREE.CanvasTexture {
  const c = sheet(160, 288);
  c.fillStyle = '#4d3b2a';
  c.fillRect(0, 0, 160, 288);
  c.translate(80, 146);
  c.scale(76, 76);
  paintMask(c, mask);
  return texture(c);
}
/** A mask on a slide. */
function maskView(c: Pen, mask: Mask): void {
  sky(c, '#36433f', '#6b5c42', 284);
  c.save();
  c.translate(200, 146);
  c.scale(79, 79);
  paintMask(c, mask);
  c.restore();
}
/** Taller than the brass, and at the height of the eyes. */
const MASK = { w: 0.33, h: 0.594, y: 1.36 };

const DIM = new THREE.Color('#75684c');
const LIT = new THREE.Color('#ffffff');
const FOUND = new THREE.Color('#7f9a72');
const TINT = new THREE.Color(GREEN);

/** The masks say no. So long the camera stays with them, though the lamp is out. */
export const shaking = (v: Vault, now: number): boolean => maskedOf(MAP_NUMBER) && now < v.dead! && now >= v.push![1] && now < v.push![1] + 0.9;

/** Milky glass in the wall between the two rooms of the post office, seen from the front: a frame with bars, and light behind it. It says that there is another room. */
export function milky(): { root: THREE.Group; look: THREE.MeshStandardMaterial } {
  const look = new THREE.MeshStandardMaterial({ color: '#5d6a66', roughness: 0.6, emissive: WARM, emissiveIntensity: 0 });
  const root = new THREE.Group();
  const wood = { color: OAK, pattern: PLANKS, bevel: 0.02 };
  const f = new Clay(35);
  const wall = DIVIDE.x + 0.14;
  for (const s of [-1, 1]) {
    f.box([wall + 0.03, PANE.y + (s * PANE.h) / 2, PANE.z], [0.09, 0.1, PANE.w + 0.16], wood);
    f.box([wall + 0.03, PANE.y, PANE.z + (s * PANE.w) / 2], [0.09, PANE.h, 0.1], wood);
  }
  for (const k of [-1, 0, 1]) f.box([wall + 0.035, PANE.y, PANE.z + (k * PANE.w) / 4], [0.045, PANE.h, 0.035], wood);
  f.box([wall + 0.035, PANE.y, PANE.z], [0.045, 0.035, PANE.w], wood);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(PANE.w, PANE.h), look);
  glass.position.set(wall + 0.012, PANE.y, PANE.z);
  glass.rotation.y = Math.PI / 2;
  root.add(f.mesh(), glass);
  return { root, look };
}

/** They hang on the edge of the counter, clear of the plates. */
const FRAME = { w: 0.268, h: 0.19, y: 0.925, z: -0.815, lean: -0.1, step: 0.3 };
/** So long a photo takes from its plate into the frame, and so long a wrong one hangs there before it falls. */
const [DROPS, HANGS] = [0.45, 1];

/** Photos on one sheet beside each other, a margin round each so that they do not run together from afar. */
const PHOTO = { w: 268, h: 190, gap: 16 };
const filmed = (film: THREE.Texture) => new THREE.MeshStandardMaterial({ map: film, color: '#8f8f8f', emissiveMap: film, emissive: '#ffffff', emissiveIntensity: 0.12, roughness: 0.9, transparent: true });
/** Some of the three photos, all of them in one draw. */
class Hung {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private which = -1;
  constructor(film: THREE.Texture) {
    const at: number[] = [], uv: number[] = [], wide = PHOTO.w + 2 * PHOTO.gap;
    for (let k = 0; k < 3; k++) for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      at.push((k - 1) * FRAME.step + (x - 0.5) * (FRAME.w - 0.016), (y - 0.5) * (FRAME.h - 0.016), 0.004);
      uv.push((k * wide + PHOTO.gap + x * PHOTO.w) / (3 * wide), y);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(18), 1));
    this.mesh = new THREE.Mesh(g, filmed(film));
  }
  /** `which`: a bit for each photo. */
  show(which: number, lit: number, glow: number): void {
    this.mesh.visible = which > 0;
    this.mesh.material.opacity = lit;
    this.mesh.material.emissiveIntensity = glow;
    if (which === this.which || !which) return;
    this.which = which;
    const g = this.mesh.geometry, index = g.index!;
    let n = 0;
    for (let k = 0; k < 3; k++) if (which & (1 << k)) for (const i of [0, 1, 2, 0, 2, 3]) index.setX(n++, 4 * k + i);
    index.needsUpdate = true;
    g.setDrawRange(0, n);
  }
}

/** What the three frames under the plates hold: while the lamp burns the photos that are wanted, as on the slide in the back room, and what is found for good. A wrong one shakes and falls out. */
class Frames {
  readonly root = new THREE.Group();
  private readonly pen = sheet(3 * (PHOTO.w + 2 * PHOTO.gap), PHOTO.h);
  private readonly film = texture(this.pen);
  private readonly wanted = new Hung(this.film);
  private readonly found = new Hung(this.film);
  /** The one on its way between plate and frame, or falling. */
  private readonly loose: { pen: Pen; film: THREE.Texture; shown: string; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> };
  /** What each frame holds, whether it hangs or moves. */
  private readonly photos = [0, 1, 2].map(() => ({ drawn: '', shown: '', seen: false }));
  private row: number[] = [];
  private asked = '';

  constructor() {
    const pen = sheet(PHOTO.w, PHOTO.h), film = texture(pen);
    this.loose = { pen, film, shown: '', mesh: new THREE.Mesh(new THREE.PlaneGeometry(FRAME.w - 0.016, FRAME.h - 0.016), filmed(film)) };
    this.root.position.set(BOARD.x, FRAME.y, FRAME.z);
    this.root.rotation.x = FRAME.lean;
    this.root.add(this.wanted.mesh, this.found.mesh, this.loose.mesh);
  }

  /** `light`: how bright the lamp burns. `far`: nobody could make them out from here. */
  update(v: Vault, now: number, light: number, far = false): void {
    this.root.visible = !far;
    if (far) return;
    const [pushed, at] = v.push!;
    const since = now - at;
    const got = v.open ? 3 : v.got!;
    // Each keeps its frame, from left to right as on the slide, whatever is found first.
    const asked = `${v.answer}/${got}`;
    if (asked !== this.asked) [this.asked, this.row] = [asked, [...v.answer].sort((a, b) => a - b)];
    const { row, loose } = this;
    const free = row.findIndex((place) => v.answer.indexOf(place) >= got);
    let wanted = 0, found = 0, fresh = false;
    loose.mesh.visible = false;
    for (let k = 0; k < 3; k++) {
      const p = this.photos[k];
      const right = v.answer.indexOf(row[k]) < got;
      const wrong = k === free && now < v.dead! && since >= 0 && since < HANGS + DROPS;
      const place = wrong ? pushed : row[k];
      const lit = right || wrong ? 1 : v.broken ? 0 : light;
      p.seen = lit > 0.02;
      if (!p.seen) continue;
      const edge = right ? GREEN : wrong ? '#d8352a' : '';
      p.shown = place + edge;
      if (wrong || (right && place === pushed && since >= 0 && since < DROPS)) {
        if (loose.shown !== p.shown) {
          loose.shown = p.shown;
          photo(loose.pen, place, edge);
          loose.film.needsUpdate = true;
        }
        const drop = since < DROPS ? 1 - since / DROPS : 0;
        const fall = wrong ? Math.max(0, (since - HANGS) / DROPS) : 0;
        // Out of the plate that was pushed, and down into the frame.
        const off = drop * drop * (3 - 2 * drop), home = (k - 1) * FRAME.step;
        loose.mesh.visible = true;
        loose.mesh.position.set(home + off * (plateX(place) - BOARD.x - home), off * (BOARD.y - FRAME.y) - 0.3 * fall * fall, 0.006 + 0.05 * Math.min(1, 4 * fall));
        loose.mesh.scale.setScalar(1 - 0.3 * off);
        loose.mesh.rotation.z = wrong && !drop ? Math.sin(since * 24) * 0.07 * (1 - fall) - 0.5 * fall : 0;
        loose.mesh.material.opacity = Math.min(1, 6 * (1 - drop), 1.6 * (1 - fall));
        continue;
      }
      if (p.drawn !== p.shown) {
        p.drawn = p.shown;
        this.hang(k, place, edge);
        fresh = true;
      }
      if (right) found |= 1 << k;
      else wanted |= 1 << k;
    }
    if (fresh) this.film.needsUpdate = true;
    this.wanted.show(wanted, light, 0.35 * light);
    this.found.show(found, 1, 0.12);
  }

  /** Onto the sheet, its outermost lines drawn out over the margin. */
  private hang(k: number, place: number, edge: string): void {
    const { pen: c } = this, { w, h, gap } = PHOTO, x = k * (w + 2 * gap) + gap;
    c.save();
    c.beginPath();
    c.rect(x, 0, w, h);
    c.clip();
    c.translate(x, 0);
    photo(c, place, edge);
    c.restore();
    c.drawImage(c.canvas, x, 0, 1, h, x - gap, 0, gap, h);
    c.drawImage(c.canvas, x + w - 1, 0, 1, h, x + w, 0, gap, h);
  }
}
/** The photo of a place. Only one that has been pushed carries the sign of its plate, and an edge that says whether it was right: with the sign on what is wanted there would be nothing to think about. */
function photo(c: Pen, place: number, edge: string): void {
  c.save();
  // On a hard night the slides are in the wrong way up.
  if (!edge && hardOf(MAP_NUMBER)) { c.translate(268, 190); c.rotate(Math.PI); }
  c.scale(0.67, 0.67);
  PLACES[place].view(c);
  c.restore();
  if (!edge) return;
  c.drawImage(plateSkin(place).image as HTMLCanvasElement, 0, 0, 84, 84);
  c.strokeStyle = edge;
  c.lineWidth = 12;
  c.strokeRect(5, 5, 258, 180);
}

export class Slides {
  /** The map with its plates, and the projector with its picture: they need not stand in one room. */
  readonly map = new THREE.Group();
  readonly lamp = new THREE.Group();
  readonly things: THREE.Object3D[] = [];
  private plates: { mesh: THREE.Mesh; look: THREE.MeshStandardMaterial; on: number; up: number }[] = [];
  private lamps: THREE.MeshStandardMaterial[] = [];
  /** The milky glass in the wall between the rooms, seen from the front. */
  private pane = milky();
  readonly glass = this.pane.root;
  private pen = sheet(400, 284);
  private film = texture(this.pen);
  private picture: THREE.MeshBasicMaterial;
  private beam: THREE.MeshBasicMaterial;
  private eye = new THREE.MeshStandardMaterial({ color: '#2a2620', roughness: 0.3, emissive: '#ffd79a', emissiveIntensity: 0 });
  private crank = new THREE.Group();
  private shown = '';
  private light = 0;
  private spin = 0;
  /** How fast the crank turns, and whether it has been let go. */
  private swing = 0;
  private loose = false;
  /** Round the mask in reach. */
  private readonly edge = new THREE.Mesh(border(), new THREE.MeshBasicMaterial({ color: '#ffb45e', transparent: true }));
  private readonly masks = maskedOf(MAP_NUMBER) ? masksOf(MAP_NUMBER) : undefined;
  private readonly frames = this.masks ? undefined : new Frames();

  constructor() {
    const c = new Clay(31);
    const wood = { color: OAK, pattern: PLANKS, bevel: 0.02 };
    const iron = { color: DARK, pattern: IRON, bevel: 0.015 };
    // The counter, the frame round the map.
    c.box([BOARD.x, 0.46, -1.1], [2.3, 0.92, 0.32], { ...wood, rough: 0.006 });
    c.box([BOARD.x, 0.94, -1.06], [2.38, 0.07, 0.44], wood);
    c.box([BOARD.x, 1.75, -1.18], [2.3, 1.62, 0.1], wood);
    for (const y of [...(this.masks ? [MASK.y + MASK.h / 2 + 0.08] : [MAP.y - MAP.h / 2 - 0.02]), MAP.y + MAP.h / 2 + 0.03]) c.box([BOARD.x, y, -1.1], [2.3, 0.07, 0.09], wood);
    for (const s of [-1, 1]) c.box([BOARD.x + s * 1.115, 1.76, -1.1], [0.075, 1.6, 0.1], wood);
    if (this.masks) for (let k = 0; k < 3; k++) c.tube([[BOARD.x + (k - 1) * 0.3, 0.97, -0.92], [BOARD.x + (k - 1) * 0.3, 0.995, -0.92]], 0.045, { ...iron, sides: 10 });
    else for (let k = 0; k < 3; k++) c.at([BOARD.x + (k - 1) * FRAME.step, FRAME.y, FRAME.z], [FRAME.lean, 0, 0], () => {
      c.box([0, 0, -0.012], [FRAME.w, FRAME.h, 0.008], { color: '#221c15', pattern: SMOOTH });
      for (const s of [-1, 1]) {
        c.box([0, (s * FRAME.h) / 2, 0], [FRAME.w + 0.032, 0.018, 0.024], { color: '#8d7a43', pattern: SMOOTH, bevel: 0.004 });
        c.box([(s * FRAME.w) / 2, 0, 0], [0.018, FRAME.h, 0.024], { color: '#8d7a43', pattern: SMOOTH, bevel: 0.004 });
      }
    });
    // The cable that lets the gate go.
    c.tube([[BOARD.x + 0.6, 2.56, -1.12], [1.7, 2.85, -1.12], [2.35, 2.9, -1.0]], 0.022, { ...iron, sides: 6 });
    const board = c.mesh();
    this.map.add(board);
    const m = new Clay(33);
    // The projector on its stand: a box with a chimney, a lens towards the picture and a wheel of slides on top.
    const { x, y, z } = PROJECTOR;
    for (const dx of [-0.24, 0.24]) for (const dz of [-0.15, 0.15]) m.tube([[x + dx * 1.15, 0, z + dz * 1.2], [x + dx, 0.86, z + dz]], 0.038, { ...wood, sides: 6 });
    m.box([x, 0.88, z], [0.64, 0.06, 0.44], wood);
    m.box([x + 0.03, y, z], [0.42, 0.34, 0.27], { color: '#497972', pattern: SMOOTH, bevel: 0.05 });
    m.tube([[x + 0.12, y + 0.16, z], [x + 0.12, y + 0.33, z]], 0.07, { ...iron, sides: 12 });
    const brass = { color: '#e0ab53', pattern: SMOOTH };
    // A flared lens hood around the glass. Leave the light path clear.
    m.at([x - 0.345, y + 0.03, z], [0, 0, -Math.PI / 2], () => {
      m.lathe([0, 0, 0], [[0.066, 0], [0.104, 0], [0.104, 0.04], [0.075, 0.07], [0.075, 0.19]], 14, brass);
    });
    // The open reel sits just behind the three signal lamps.
    m.at([x - 0.06, y + 0.27, z], [Math.PI / 2, 0, 0], () => {
      m.lathe([0, 0, 0], [[0.135, -0.035], [0.175, -0.035], [0.175, 0.035], [0.135, 0.035], [0.135, -0.035]], 18, brass);
      for (let i = 0; i < 3; i++) m.at([0, 0, 0], i * Math.PI / 3, () => m.tube([[-0.15, 0, 0], [0.15, 0, 0]], 0.021, { ...brass, sides: 5 }));
      m.tube([[0, -0.05, 0], [0, 0.05, 0]], 0.047, { ...iron, sides: 10 });
      m.tube([[0, -0.046, 0], [0, -0.046, 0.13]], 0.022, { ...iron, sides: 6 });
    });
    // The crank sits on the edge of the desk, and a strap goes up from it: two wheels and the two halves between them.
    m.tube([[x + CRANK.x, y - 0.04, z + 0.12], [x + CRANK.x, y - 0.04, z + CRANK.z + 0.13]], 0.016, { ...iron, sides: 6 });
    m.tube([[x + CRANK.x, y - 0.04, z + CRANK.z + 0.106], [x + CRANK.x, y - 0.04, z + CRANK.z + 0.128]], 0.058, { ...iron, sides: 16 });
    for (const k of [-1, 1]) m.tube([[x + CRANK.x + k * 0.038, y + CRANK.y, z + CRANK.z + 0.117], [x + CRANK.x + k * 0.06, y - 0.04, z + CRANK.z + 0.117]], 0.008, { ...iron, sides: 6 });
    this.lamp.add(m.mesh());
    if (!this.masks) {
      const atlasMesh = new THREE.Mesh(new THREE.PlaneGeometry(MAP.w, MAP.h), new THREE.MeshStandardMaterial({ map: atlas(), roughness: 0.95 }));
      atlasMesh.position.set(BOARD.x, MAP.y, -1.12);
      atlasMesh.receiveShadow = true;
      this.map.add(atlasMesh);
    }
    for (let k = 0; k < PLACES_ON_MAP; k++) {
      const skin = this.masks ? maskSkin(this.masks[k]) : plateSkin(k);
      const look = new THREE.MeshStandardMaterial({ map: skin, color: '#75684c', roughness: 1, metalness: 0, emissive: '#ffdf9c', emissiveMap: skin, emissiveIntensity: 0.08 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(this.masks ? MASK.w : 0.27, this.masks ? MASK.h : 0.27, 0.07), look);
      mesh.position.set(plateX(k), this.masks ? MASK.y : BOARD.y, BOARD.z - 0.14);
      // Only the front is painted: the edges are the dark boards of its corner.
      if (this.masks) for (let i = 0, uv = mesh.geometry.getAttribute('uv'); i < 16; i++) uv.setXY(i, 0.02, 0.02);
      mesh.castShadow = true;
      this.plates.push({ mesh, look, on: 0, up: 0 });
      this.things.push(mesh);
      this.map.add(mesh);
    }
    if (this.masks) {
      this.edge.visible = false;
      this.map.add(this.edge);
    }
    for (let k = 0; k < 3; k++) {
      const look = new THREE.MeshStandardMaterial({ color: '#5a5342', roughness: 0.35, emissive: '#ffb14a', emissiveIntensity: 0 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 10), look);
      bulb.position.set(BOARD.x + (k - 1) * 0.3, 1.02, -0.92);
      this.lamps.push(look);
      if (this.masks) this.map.add(bulb);
      // The same three on the projector.
      const twin = new THREE.Mesh(bulb.geometry, look);
      twin.position.set(x + 0.03 + (k - 1) * 0.12, y + 0.2, z + 0.1);
      this.lamp.add(twin);
    }
    if (this.frames) this.map.add(this.frames.root);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.066, 18), this.eye);
    lens.position.set(x - 0.345, y + 0.03, z);
    lens.rotation.y = -Math.PI / 2;
    const arm = new Clay(32);
    // Its axle goes through under the desk, to a second handle on the other side.
    for (const k of [1, -1]) {
      const to = (z: number) => k * (CRANK.z + z) - CRANK.z;
      arm.tube([[0, 0, -CRANK.z], [0, 0, to(0.16)], [0, CRANK.r, to(0.16)], [0, CRANK.r, to(0.24)]], 0.018, { ...iron, sides: 6 });
      arm.tube([[0, CRANK.r, to(CRANK.out - 0.055)], [0, CRANK.r, to(CRANK.out + 0.055)]], 0.032, { ...wood, sides: 8 });
    }
    arm.tube([[0, 0, 0.106], [0, 0, 0.128]], 0.036, { ...iron, sides: 14 });
    this.crank.add(arm.mesh());
    this.crank.position.set(x + CRANK.x, y + CRANK.y, z + CRANK.z);
    // The picture, and the light on its way there with dust in it.
    this.picture = new THREE.MeshBasicMaterial({ map: this.film, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
    const shown = new THREE.Mesh(new THREE.PlaneGeometry(PICTURE.w, PICTURE.h), this.picture);
    shown.position.set(PICTURE.x + 0.02, PICTURE.y, PICTURE.z);
    shown.rotation.y = Math.PI / 2;
    this.beam = new THREE.MeshBasicMaterial({ color: '#ffe2ab', transparent: true, depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.lamp.add(lens, this.crank, shown, new THREE.Mesh(rays(), this.beam));
    this.things.push(this.lamp);
  }

  /** `hand`: the plate E would push, or -1. `eye`: whoever looks at this screen, in the frame of the map. `on`: the lamp burns. */
  update(v: Vault, world: World, dt: number, time: number, hand: number, eye?: { x: number; z: number }, on = world.time < v.lit!): void {
    const now = world.time;
    const soon = 1 - Math.exp(-14 * dt);
    const [pushed, at] = v.push!;
    const ready = out(v, now) && !v.broken;
    // The last three seconds: it goes down once and evenly, and with it all plates alike. Whoever stands there sees neither lamp nor ring.
    const left = v.lit! - now;
    const sink = left > 0 && left < 3 ? 0.25 + 0.25 * left : 1;
    const dim = v.open || v.helps ? 1 : sink;
    // Everything right is green for a moment, in both rooms.
    const cheer = v.got! > 0 && !(now < v.dead!) && now >= at ? Math.max(0, 1 - (now - at) / 1.6) : 0;
    // After a wrong push the masks shake their heads, all of them.
    const since = now - at;
    const no = this.masks && shaking(v, now);
    // A mask in reach has only a warm edge and comes a little forward: a face that shines looked like the answer.
    this.plates.forEach((p, k) => {
      p.on += ((hand === k ? 1 : 0) - p.on) * soon;
      const is = found(v, k);
      // They jump out one after the other as the lamp comes on, and sink together when it goes out.
      const want = is ? 0.35 : ready || no ? 1 : 0;
      p.up += (want - p.up) * (1 - Math.exp(-(want > p.up ? 16 - k * 1.6 : 9) * dt));
      const dip = pushed === k && now >= at && now < at + 0.35 ? Math.sin(((now - at) / 0.35) * Math.PI) : 0;
      // Whoever has tried for long enough sees the right one tremble.
      const hint = v.helps && !v.open && !v.broken && v.answer[v.got!] === k ? 1 : 0;
      p.mesh.position.z = BOARD.z - 0.205 + 0.085 * p.up + (this.masks ? 0.055 : 0.03) * p.on - 0.05 * dip;
      p.mesh.position.x = plateX(k) + hint * Math.sin(time * 47) * 0.004 * Math.max(0, Math.sin(time * 2));
      // Each on its own peg: they turn after whoever goes past. Every screen shows them looking at its own person.
      if (this.masks) {
        const turn = is ? 0 : no ? Math.sin(since * 21) * 0.24 * (1 - since / 0.9) : eye && ready ? Math.max(-0.2, Math.min(0.2, 0.4 * Math.atan2(eye.x - plateX(k), Math.max(0.3, eye.z - BOARD.z)))) : 0;
        p.mesh.rotation.y += (turn - p.mesh.rotation.y) * (1 - Math.exp(-(no ? 40 : 5) * dt));
      }
      p.look.color.copy(is ? FOUND : DIM).lerp(LIT, this.masks ? 0 : p.on).multiplyScalar(is ? 1 : (0.45 + 0.55 * p.up) * dim);
      p.look.emissive.set(is ? GREEN : '#ffdf9c');
      p.look.emissiveIntensity = is ? 0.32 + (pushed === k ? cheer : 0) : (0.14 * p.up + (this.masks ? 0 : 0.5) * p.on) * dim + hint * 0.25 * (1 + Math.sin(time * 3));
    });
    // One frame for all: it goes at once to the next, and out with the hand.
    const held = this.masks ? this.plates[hand] : undefined;
    this.edge.visible = !!held;
    if (held) {
      this.edge.position.copy(held.mesh.position);
      this.edge.rotation.copy(held.mesh.rotation);
      (this.edge.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.65 * held.on;
    }
    const wrong = now < v.dead!;
    this.lamps.forEach((l, k) => {
      const green = v.open || k < v.got!;
      l.emissive.set(green ? GREEN : '#d8352a');
      l.emissiveIntensity += ((green ? 1.9 + (k === v.got! - 1 ? 3 * cheer : 0) : wrong ? (Math.sin(time * 24) > 0 ? 1.8 : 0.3) : 0) - l.emissiveIntensity) * soon;
    });
    this.frames?.update(v, now, this.light, !!eye && Math.hypot(eye.x - BOARD.x, eye.z - BOARD.z) > 30);
    const goal = on ? dim * (0.94 + 0.06 * Math.sin(time * 37) * Math.sin(time * 13)) : 0;
    this.light += (goal - this.light) * (1 - Math.exp(-(goal < this.light ? 9 : 5) * dt));
    const want = `${v.answer} ${v.got}`;
    if (want !== this.shown) {
      this.shown = want;
      this.pen.clearRect(0, 0, 400, 284);
      this.pen.save();
      // Somebody put them in the wrong way up.
      if (hardOf(MAP_NUMBER)) { this.pen.translate(400, 284); this.pen.rotate(Math.PI); }
      slide(this.pen, [...v.answer].sort((a, b) => a - b), v.answer.slice(0, v.got), this.masks);
      this.pen.restore();
      this.film.needsUpdate = true;
    }
    this.picture.opacity = this.light;
    this.beam.opacity = 0.055 * this.light;
    this.eye.emissiveIntensity = 3 * this.light;
    this.pane.look.emissive.set(WARM).lerp(TINT, 0.85 * cheer);
    this.pane.look.emissiveIntensity = 0.02 + this.light * (0.62 + 0.7 * cheer);
    // It runs down like a clock.
    const speed = 7 * Math.min(1, Math.max(0, left / 6));
    if (!v.helps) [winding.step, this.swing] = [dt * speed, speed];
    else {
      // Nobody has to wind any more: it flies out of their hands, swings and hangs still, the handle down.
      if (this.swing > 1 && !this.loose) this.swing = 13;
      const step = Math.min(dt, 0.04);
      this.swing += step * (34 * Math.sin(this.spin) - 2.6 * this.swing);
      if (Math.abs(this.swing) < 0.02 && Math.cos(this.spin) < -0.999) this.swing = 0;
      winding.step = this.swing && step * this.swing;
    }
    this.loose = v.helps;
    this.spin += winding.step;
    this.crank.rotation.z = -this.spin;
    winding.spin = this.spin;
  }
  /** How bright the back room is from it. */
  get glow(): number { return this.light; }
}

/** A thin frame, a little larger than a mask. */
function border(): THREE.BufferGeometry {
  const [w, h, t] = [MASK.w / 2 + 0.004, MASK.h / 2 + 0.004, 0.012];
  const box = (o: THREE.Path, x: number, y: number) => { o.moveTo(-x, -y); o.lineTo(x, -y); o.lineTo(x, y); o.lineTo(-x, y); o.closePath(); };
  const frame = new THREE.Shape(), hole = new THREE.Path();
  box(frame, w, h);
  box(hole, w - t, h - t);
  frame.holes.push(hole);
  return new THREE.ShapeGeometry(frame).translate(0, 0, 0.038);
}

/** Four sides from the lens to the edges of the picture. */
function rays(): THREE.BufferGeometry {
  const from = [PROJECTOR.x - 0.35, PROJECTOR.y + 0.03, PROJECTOR.z];
  const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [PICTURE.x + 0.04, PICTURE.y + (b * PICTURE.h * 0.9) / 2, PICTURE.z + (a * PICTURE.w * 0.9) / 2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corner.flatMap((p, i) => [...from, ...p, ...corner[(i + 1) % 4]]), 3));
  return g;
}

/** Over the door of the post office. */
export function postHorn(): THREE.Mesh {
  const c = new Clay(34);
    c.tube(Array.from({ length: 15 }, (_, i): [number, number, number] => [1.2 + Math.cos(i * 0.45) * 0.24, 2.98 + Math.sin(i * 0.45) * 0.24, 3.9]), 0.05, { color: BRASS, pattern: IRON, sides: 8, steps: 22 });
    c.tube([[1.43, 2.92, 3.9], [1.72, 2.8, 3.92], [1.92, 2.78, 3.94]], (t) => 0.045 + 0.13 * t * t, { color: BRASS, pattern: IRON, sides: 10 });
  return c.mesh();
}
