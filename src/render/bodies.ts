/** Everybody's finished shapes and materials, loaded from the files tools/people.mjs makes. */
import * as THREE from 'three';
import type { KillerLook } from '../sim/game';
import { VIEW, outfitFor, type Mould } from './mould';
import { KILLERS, LOOKS, type Outfit } from './outfits';
import { unpack } from './pack';
import { skinned } from './skin';
import { slim } from './thrift';

const FILES = import.meta.glob<string>('../people/*.bin', { query: '?url', import: 'default', eager: true });

export interface Body {
  key: string;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  weapon?: THREE.BufferGeometry;
  outfit: Outfit;
  ready: boolean;
}

/** For weapons. */
export const HELD = skinned(new THREE.MeshStandardMaterial({ vertexColors: true }));

const made = new Map<string, Body>();
let waiting = 0;

function fill(g: THREE.BufferGeometry, m: Mould): void {
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 4], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4]] as const) {
    const data = m[name];
    if (data) g.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
}

export function makeBody(key: string, _fine?: number): Body {
  const old = made.get(key);
  if (old) return old;
  const outfit = outfitFor(key);
  const shape = () => {
    const g = new THREE.BufferGeometry();
    g.userData.keep = true;
    return g;
  };
  const body: Body = {
    key, outfit, ready: false, geometry: shape(), weapon: outfit.weapon && shape(),
    material: skinned(new THREE.MeshStandardMaterial({ vertexColors: true, map: paint(outfit) }), outfit.eyes.glow),
  };
  made.set(key, body);
  waiting++;
  void load(key).then((m) => {
    fill(body.geometry, m.body);
    slim(body.geometry);
    if (body.weapon) {
      fill(body.weapon, m.weapon);
      slim(body.weapon);
    }
    body.ready = true;
    waiting--;
  });
  return body;
}

async function load(key: string): Promise<Record<string, Mould>> {
  for (let wait = 500; ; wait = Math.min(8000, wait * 2)) {
    try {
      const file = await fetch(FILES[`../people/${key}.bin`]);
      if (!file.ok) throw new Error(`${file.status}`);
      return unpack(new Uint8Array(await new Response(file.body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
    } catch {
      // A bad connection: try again rather than leaving somebody invisible.
      await new Promise((done) => setTimeout(done, wait));
    }
  }
}

/** For the model pages in tools/. */
export const bodiesReady = () => waiting === 0;

/** Fetch everybody while the player is still in the menu, a look at a time, so matches start sooner. */
export function sculptAhead(_fine?: number): void {
  const keys = [...Object.keys(KILLERS), ...Array.from({ length: LOOKS }, (_, i) => String(i))];
  const next = () => {
    const key = keys.shift();
    if (key === undefined) return;
    makeBody(key);
    setTimeout(next, 60);
  };
  setTimeout(next, 300);
}
export const lookKey = (p: { role: string; look: number }, killer: KillerLook) => (p.role === 'killer' ? killer : String(((p.look % LOOKS) + LOOKS) % LOOKS));

function paint(o: Outfit): THREE.Texture | null {
  if (!o.paint) return null;
  const size = o.eyes.glow ? 1024 : 768;
  const canvas = document.createElement('canvas');
  canvas.width = size * 2;
  canvas.height = size;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  for (const back of [false, true]) {
    c.save();
    c.beginPath();
    c.rect(back ? size : 0, 0, size, size);
    c.clip();
    c.translate(back ? size * 1.5 : size / 2, size);
    c.scale(size / VIEW, -size / VIEW);
    o.paint(c, back);
    c.restore();
  }
  c.fillStyle = '#fff';
  c.fillRect(0, 0, size * 0.02, size * 0.01);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
