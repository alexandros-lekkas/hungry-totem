/** What stands on the island: scenery, buildings, the pier and the boat. Loose things and the totem are in things.ts. */
import type * as THREE from 'three';
import type { DecorKind } from '../sim/island';
import { makeBuildings } from './buildings';
import { clayed } from './clay';
import { MADE, makeWonders, placedPier } from './landmarks';
import { NOOK_MODELS } from './nooks';
import { palm, perch, tree, jungle, dead, bush, fern, flower, reeds, rock, boulder, stump, shroom } from './plants';
import { ancient, barrel, bonfire, idol, makeNote, strewn, tiki } from './things';

export { makeBoat } from './landmarks';
export { makeItem, makeLantern, makeProp, makeTotem, showStuck, stuff, thingsReady, type Totem } from './things';
import { stand } from './stands';

export interface Scenery {
  near: () => THREE.BufferGeometry;
  far?: () => THREE.BufferGeometry;
  /** Seen from far away. */
  big?: boolean;
  material?: THREE.Material;
}
const made = (near: () => THREE.BufferGeometry, big = false): Scenery => ({ near, big, material: clayed });

/** What each kind of scenery looks like up close, and from far away where that is worth it. */
export const SCENERY: Record<DecorKind, Scenery> = {
  palm: { near: palm }, tree: { near: tree, far: () => tree(0.75) }, jungle: { near: jungle, far: () => jungle(1.1), big: true }, dead: { near: dead },
  bush: { near: bush }, fern: { near: fern }, flower: { near: flower }, rock: { near: rock }, boulder: { near: boulder, big: true }, stump: { near: stump }, shroom: { near: shroom },
  reeds: { near: reeds }, barrel: { near: barrel, material: strewn }, tiki: { near: tiki, big: true, material: ancient }, bonfire: { near: bonfire, material: strewn },
  locker: made(MADE.locker), tent: made(MADE.tent), lamp: made(MADE.lamp), torch: made(MADE.torch), lighthouse: made(MADE.lighthouse, true), mast: made(MADE.mast, true),
  bigtop: made(MADE.bigtop, true), pillar: made(MADE.pillar, true), umbrella: made(MADE.umbrella), lounger: made(MADE.lounger), rowboat: made(MADE.rowboat), wreck: made(MADE.wreck, true),
  trampoline: made(MADE.trampoline), sign: made(MADE.sign), note: { near: makeNote, material: strewn },
  idol: { near: idol, material: ancient }, perch: { near: perch },
  suitcase: made(NOOK_MODELS.suitcase), grave: made(NOOK_MODELS.grave), hammock: made(NOOK_MODELS.hammock), cart: made(NOOK_MODELS.cart), arch: made(MADE.arch, true), plane: made(NOOK_MODELS.plane, true),
  rack: made(NOOK_MODELS.rack), dummy: made(NOOK_MODELS.dummy), fallen: made(NOOK_MODELS.fallen), well: made(NOOK_MODELS.well), bones: made(NOOK_MODELS.bones), stand: made(stand),
};

/** Everything built on the island: houses, the pier, and the big lights you can see from far away. */
export function* buildPlaces(): Generator<void, THREE.Object3D[]> {
  const list: THREE.Object3D[] = yield* makeBuildings();
  yield;
  list.push(placedPier());
  yield;
  return [...list, ...makeWonders()];
}
