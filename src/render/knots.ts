/** What holds a part that wants thinking (sim/knots.ts): crossed logs over the propeller, and three pointers round the fuel can. */
import * as THREE from 'three';
import type { Item, World } from '../sim/game';
import { LOGS, isKnot, logsOn, orderOf, sidesOf, turnsOf } from '../sim/knots';
import { Clay } from './clay';
import { GLOW, IRON, PLANKS, STONE } from './patterns';

/** From the top one down, ever darker, so that the one to pull is the palest that still lies there. */
const BARK = ['#e6cda0', '#b98f5e', '#8d673f', '#694a2d'];
/** From the pointer's own middle. The can is this far off. */
const AWAY = 0.82;

function log(k: number): THREE.Mesh {
  const c = new Clay(500 + k);
  c.beam([0, 0, 0], [0, 0, 1.72], 0.17, 0.17, { color: BARK[k], bevel: 0.07 });
  // The pale cut end, and a rope to pull at.
  c.beam([0, 0, 1.7], [0, 0, 1.76], 0.15, 0.15, { color: '#d8bd8c', bevel: 0.05 });
  for (const z of [1.42, 1.49]) c.box([0, 0, z], [0.21, 0.21, 0.05], { color: '#c9b183', bevel: 0.02 });
  return c.mesh();
}
function arrow(): THREE.Mesh {
  const c = new Clay(520);
  c.box([0, 0, -0.06], [0.13, 0.1, 0.5], { color: '#8a6a45', pattern: PLANKS, bevel: 0.025 });
  // A broad head, so that it reads from above in the dark.
  for (const s of [-1, 1]) c.beam([s * 0.2, 0, 0.12], [0, 0, 0.42], 0.13, 0.11, { color: '#d9c08a', bevel: 0.025 });
  c.box([0, 0, 0.2], [0.2, 0.1, 0.16], { color: '#d9c08a', bevel: 0.025 });
  return c.mesh();
}
function post(): THREE.Mesh {
  const c = new Clay(521);
  c.lathe([0, -0.1, 0], [[0.24, 0], [0.24, 0.14], [0.17, 0.2], [0, 0.2]], 10, { color: '#7d7468', pattern: STONE });
  c.beam([0, 0.05, 0], [0, 0.52, 0], 0.09, 0.09, { color: '#4f5450', pattern: IRON });
  return c.mesh();
}
/** Burns on the head of a pointer that looks at the can. */
function ember(): THREE.Mesh {
  const c = new Clay(522);
  c.blob([0, 0.09, 0.2], [0.075, 0.06, 0.12], { color: '#ffc766', pattern: GLOW, lump: 0, fine: 7 });
  return c.mesh();
}

interface Mine { kind: string; at: string; sides: number[]; order: number[]; moving: THREE.Object3D[]; lights: THREE.Object3D[]; now: number[]; jolt: number; wrong: number; tries: number; stuck: number; time: number }
const NEAR = new THREE.Quaternion();

/** Puts them round `obj`, or takes them away. True while they are what holds it. */
export function showKnot(obj: THREE.Object3D, item: Item, world: World, time: number): boolean {
  const old = obj.userData.knot as THREE.Group | undefined;
  if (!isKnot(item)) {
    if (old) old.visible = false;
    return false;
  }
  const at = `${item.kind} ${world.map} ${item.x.toFixed(1)} ${item.z.toFixed(1)} ${sidesOf(item).join()}`;
  let group = old;
  if (!group || (group.userData as Mine).at !== at) {
    group?.removeFromParent();
    group = new THREE.Group();
    const [sides, order] = [sidesOf(item), orderOf(world, item)];
    const mine: Mine = { kind: item.kind, at, sides, order, moving: [], lights: [], now: [], jolt: -9, wrong: -9, tries: 0, stuck: item.stuck, time };
    group.userData = mine;
    sides.forEach((a, k) => {
      const holder = new THREE.Group();
      holder.rotation.y = a;
      if (item.kind === 'propeller') holder.add(log(order.indexOf(k)));
      else {
        const foot = post();
        const [turning, light] = [arrow(), ember()];
        turning.add(light);
        turning.position.y = 0.56;
        const stand = new THREE.Group().add(foot, turning);
        stand.position.z = AWAY;
        holder.add(stand);
        mine.lights.push(light);
      }
      mine.moving.push(item.kind === 'propeller' ? holder.children[0] : (holder.children[0] as THREE.Group).children[1]);
      group!.add(holder);
    });
    obj.add(group);
    obj.userData.knot = group;
  }
  const mine = group.userData as Mine;
  const dt = Math.min(0.1, Math.max(0, time - mine.time));
  mine.time = time;
  if (item.stuck !== mine.stuck) {
    mine.jolt = time;
    if (item.kind === 'propeller' && logsOn(item.stuck) === logsOn(mine.stuck)) [mine.wrong, mine.tries] = [time, mine.tries + 1];
    else mine.tries = 0;
  }
  mine.stuck = item.stuck;
  group.visible = true;
  // The part may lie askew. What stands round it does not.
  group.quaternion.copy(NEAR.copy(obj.quaternion).invert());
  const shake = Math.max(0, 1 - (time - mine.jolt) / 0.3) * 0.05;
  if (item.kind === 'propeller') {
    const gone = LOGS - logsOn(item.stuck);
    // After a wrong pull the one on top hops twice: that is the one which lies loose.
    // From the third in a row on it hops higher and three times, for whoever has not seen it yet.
    const plain = mine.tries > 2, since = (time - mine.wrong) / (plain ? 1.6 : 0.9);
    const hop = since < 1 ? Math.abs(Math.sin(since * Math.PI * (plain ? 3 : 2))) * (1 - since) * (plain ? 0.65 : 0.3) : 0;
    mine.moving.forEach((o, k) => {
      const rank = mine.order.indexOf(k), off = rank < gone ? 1 : 0;
      const t = (mine.now[k] = mine.now[k] === undefined ? off : mine.now[k] + Math.sign(off - mine.now[k]) * Math.min(Math.abs(off - mine.now[k]), dt * 2.6));
      // Its inner end lies on the ones below it. Taken off it slides out and lies flat.
      const high = 0.36 + (LOGS - 1 - rank) * 0.16, ease = t * t * (3 - 2 * t);
      o.position.set(ease * 0.45, high * (1 - ease) + 0.09, -0.42 * (1 - ease) + ease * 0.55);
      if (rank === gone) o.position.y += hop;
      o.rotation.set((1 - ease) * Math.atan2(high, 1.72) + shake * Math.sin(time * 50 + k), ease * 0.9, 0);
    });
  } else {
    const turns = turnsOf(item.stuck);
    mine.moving.forEach((o, k) => {
      // Always onwards, never back round.
      const goal = turns[k];
      let now = mine.now[k] ?? goal;
      const left = (((goal - now) % 4) + 4) % 4;
      now = left > 3.99 ? goal : now + Math.min(left, dt * 5);
      mine.now[k] = now % 4;
      o.rotation.y = Math.PI + now * (Math.PI / 2);
      mine.lights[k].visible = left < 0.05 && goal === 0;
    });
  }
  return true;
}

/** Log or pointer `k` of this part, as it stands now. */
export const handleOf = (obj: THREE.Object3D | undefined, k: number): THREE.Object3D | undefined => {
  const group = obj?.userData.knot as THREE.Group | undefined;
  return group?.visible ? (group.userData as Mine).moving[k] : undefined;
};
