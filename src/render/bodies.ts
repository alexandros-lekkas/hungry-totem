/** Everybody's finished shapes and materials, loaded from the files tools/people.mjs makes. */
import * as THREE from 'three';
import type { KillerLook } from '../sim/game';
import { clothesOf } from './clothes';
import { outfitFor, type Mould } from './mould';
import { KILLERS, LOOKS, type Outfit } from './outfits';
import { shapes } from './shapes';
import { heldBy } from './locks';
import { LEVEL, quality } from './quality';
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
export const HELD = skinned(new THREE.MeshStandardMaterial({ vertexColors: true }), false, true);
/** The killer's weapon: the same shader, but it goes into the dark with him. */
export const ARMED = skinned(new THREE.MeshStandardMaterial({ vertexColors: true }), false, true);

/** A page that began on low has no loose hair at all: everybody has the bones they had before there was any. */
export const LOOSE = LEVEL !== 'low';
let version = -1;
let low = false;
/** Whether hair moves now. Low can also be chosen while playing. */
export function sways(): boolean {
  if (version !== quality.version) { version = quality.version; low = quality.about.level === 'low'; }
  return LOOSE && !low;
}
/** Which bones the points of a shape follow: with the locks, or with what those hang on instead. The weights are the same. */
const joints = new WeakMap<THREE.BufferGeometry, { loose: THREE.BufferAttribute; tight: THREE.BufferAttribute }>();
export function untie(g: THREE.BufferGeometry, loose: boolean): void {
  const now = g.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  if (!now) return;
  let both = joints.get(g);
  if (!both) {
    if (loose) return;
    joints.set(g, (both = { loose: now, tight: new THREE.BufferAttribute((now.array as Uint16Array).map(heldBy), 4) }));
  }
  const to = loose ? both.loose : both.tight;
  if (now !== to) g.setAttribute('skinIndex', to);
}

const made = new Map<string, Body>();
let waiting = 0;

function fill(g: THREE.BufferGeometry, m: Mould): void {
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 4], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4]] as const) {
    const data = m[name];
    if (data) g.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
}

export function makeBody(key: string, _fine?: number, later = false): Body {
  const old = made.get(key);
  if (old) return old;
  const outfit = outfitFor(key);
  const shape = () => {
    const g = new THREE.BufferGeometry();
    g.userData.keep = true;
    return g;
  };
  const [map, painted] = clothesOf(key, outfit);
  const body: Body = {
    key, outfit, ready: false, geometry: shape(), weapon: outfit.weapon && shape(),
    // The Hermit's rags are open where his hair hides it, until it swings: one sees their inside, not through him.
    material: skinned(new THREE.MeshStandardMaterial({ vertexColors: true, map, side: LOOSE && key === 'hermit' ? THREE.DoubleSide : THREE.FrontSide }), outfit.eyes.glow),
  };
  made.set(key, body);
  waiting++;
  void Promise.all([shapes('moulds', FILES[`../people/${key}.bin`], later, LOOSE && !outfit.hook ? key : undefined), painted]).then(([m]) => {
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

/** For the model pages in tools/. */
export const bodiesReady = () => waiting === 0;

/**
 * Fetch everybody while the player is still in the menu, so matches start sooner: `first` those who stand there already,
 * then, a look at a time and after everything else, the others.
 */
export function sculptAhead(first: readonly string[] = []): void {
  const now = first.map((key) => makeBody(key));
  const keys = [...Array.from({ length: LOOKS }, (_, i) => String(i)), ...Object.keys(KILLERS)].filter((key) => !made.has(key));
  const next = () => {
    if (now.some((body) => !body.ready)) return void setTimeout(next, 100);
    const key = keys.shift();
    if (key === undefined) return;
    now[0] = makeBody(key, undefined, true);
    setTimeout(next, 60);
  };
  setTimeout(next, 300);
}
export const lookKey = (p: { role: string; look: number }, killer: KillerLook) => (p.role === 'killer' ? killer : String(((p.look % LOOKS) + LOOKS) % LOOKS));
