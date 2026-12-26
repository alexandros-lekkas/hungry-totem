/** What is in the pocket, as everybody sees it: small on the belt, and in the right hand while it is switched on. */
import * as THREE from 'three';
import { isGadget, pocketOf, running, type GadgetKind } from '../sim/gadgets';
import { GONE, ON_GROUND, type Item, type Player, type World } from '../sim/game';
import type { Particles } from './particles';
import type { Person } from './person';
// One import a kind.
import { HIVE_WORN } from './hive';
import { COIN_WORN } from './coin';
import { DRINK_WORN } from './drink';
import { CRACKERS_WORN } from './crackers';
import { WORN as UMBRELLA } from './umbrella';
import { WORN as WALKIE } from './walkie';
import { WORN as MONKEY } from './monkey';
import { WORN as FLARE } from './flare';

export interface OnBelt {
  /** Its model, origin at the bottom, front to +z. */
  make(): THREE.Object3D;
  /** How large it hangs on the belt. 0: not at all. */
  belt: number;
  /** How large it is in the hand, and how it is turned there, against the body. */
  hand?: { size: number; turn?: THREE.Quaternion };
  /** Draws it in its own way while it is switched on. The thing is placed in the world. */
  place?(thing: THREE.Object3D, person: Person, p: Player, dt: number, time: number): void;
  /** Back on the belt after that. */
  rest?(thing: THREE.Object3D): void;
  /** Every picture while it lies or runs on the ground: moves its parts, throws sparks and smoke. */
  play?(item: Item, thing: THREE.Object3D, dots: Particles, camera: THREE.Camera, dt: number, time: number): void;
  /** The light it gives, and how it shows in the mist from far away. */
  light?(item: Item, time: number): { x: number; y: number; z: number; color: THREE.Color; power: number; reach: number; mist: number } | undefined;
}

const all = (): Record<GadgetKind, OnBelt> => ({
  // One line a kind.
  hive: HIVE_WORN,
  coin: COIN_WORN,
  drink: DRINK_WORN,
  crackers: CRACKERS_WORN,
  umbrella: UMBRELLA,
  walkie: WALKIE,
  monkey: MONKEY,
  flare: FLARE,
});
let known: Record<string, OnBelt> | undefined;
export const onBelt = (kind: string): OnBelt | undefined => (known ??= all() as Record<string, OnBelt>)[kind];

/** Too long for a hip: slanted across the back, leaning so much. */
const ACROSS: Record<string, number> = { umbrella: -0.85, rod: -0.35 };
const FISTS = [new THREE.Vector3(), new THREE.Vector3()];

export function wear(world: World, people: readonly (Person | undefined)[], things: readonly (THREE.Object3D | undefined)[], dots: Particles, camera: THREE.Camera, dt: number, time: number): void {
  for (const i of world.items) {
    const thing = things[i.id];
    if (thing && i.holder === ON_GROUND && isGadget(i)) onBelt(i.kind)?.play?.(i, thing, dots, camera, dt, time);
  }
  world.players.forEach((p, n) => {
    const item = pocketOf(world, p);
    const [thing, person] = [item && things[item.id], people[n]];
    const worn = item && onBelt(item.kind);
    if (!item || !thing || !person || !worn || item.holder !== GONE) return;
    thing.visible = p.hiding < 0 && (p.status === 'up' || p.status === 'down') && (p.using > 0 || (!person.first && worn.belt > 0));
    if (!p.using) worn.rest?.(thing);
    if (!thing.visible) return;
    if (!p.using) return person.belt(thing, worn.belt, ACROSS[item.kind]);
    if (worn.place) return worn.place(thing, person, p, dt, time);
    const { size, turn } = worn.hand ?? { size: 0.8 };
    thing.position.copy(person.fists(FISTS)[1]);
    thing.quaternion.copy(person.root.quaternion);
    if (turn) thing.quaternion.multiply(turn);
    thing.scale.setScalar(size);
  });
}

/** What shines of all that runs just now. */
export const shining = (world: World, time: number) => world.items.flatMap((i) => (running(i) && i.holder === ON_GROUND && onBelt(i.kind)?.light?.(i, time)) || []);
