/** Things that ended up on a roof or a big rock, where nobody can get to them. */
import { BLOCKED, CAMP, EDGE, GRID, fits, gapTo, landHeight, solidsAt, type Vec2 } from './island';
import { reach } from './move';

/** How high a jump goes, and with the step at the end of it. */
const JUMP = 1.3;
const UP = 1.8;
/** From one thing onto the next only a plain jump: the way from a barrel up onto a boulder is one hardly anybody finds. */
const HOP = 1.35;
const AROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

let built: Uint8Array | undefined;
let main = new Uint8Array(0);

/** Ground one can walk to from the campfire. Not the top of a cliff, for one. */
export function joined(x: number, z: number): boolean {
  if (built !== BLOCKED) {
    built = BLOCKED;
    main = new Uint8Array(BLOCKED.length);
    let first = Math.round(CAMP.z + EDGE) * GRID + Math.round(CAMP.x + EDGE);
    while (BLOCKED[first]) first++;
    main[first] = 1;
    const list = [first];
    for (let c = list.pop(); c !== undefined; c = list.pop()) {
      for (const to of [c + 1, c - 1, c + GRID, c - GRID]) {
        if (to < 0 || to >= main.length || main[to] || BLOCKED[to]) continue;
        main[to] = 1;
        list.push(to);
      }
    }
  }
  const [i, j] = [Math.round(x + EDGE), Math.round(z + EDGE)];
  return i >= 0 && j >= 0 && i < GRID && j < GRID && main[j * GRID + i] === 1;
}

/**
 * Goes back from the thing, down over whatever can be jumped up, until it meets ground people walk on. In doubt it says no,
 * so that nothing vanishes from an upper floor. A few thousandths of a second: ask once, when the thing has come to rest.
 */
export function stranded(at: Vec2 & { y: number }, arm: number): boolean {
  const seen = new Set<number>();
  const list: (Vec2 & { y: number })[] = [];
  const visit = (x: number, z: number, y: number, from: number) => {
    if (y < from) return;
    const key = (Math.round((x - at.x) * 2) + 500) * 1e6 + (Math.round((z - at.z) * 2) + 500) * 1e3 + Math.round(y * 2) + 100;
    if (seen.has(key)) return;
    seen.add(key);
    // Not inside a rock or a wall.
    if (fits({ x, z, y }, 0.3, 1.2)) list.push({ x, z, y });
  };
  /** Everything one could stand on at this point: the ground, and the top of each solid. */
  const add = (x: number, z: number, from: number) => {
    const land = landHeight(x, z);
    visit(x, z, land, from);
    for (const o of solidsAt(x, z)) if (o.y1 > land && gapTo(o, x, z) < 0.2) visit(x, z, o.y1, from + UP - HOP);
  };
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) add(at.x + i / 2, at.z + j / 2, -Infinity);
  list.splice(0, list.length, ...list.filter((p) => reach({ ...p, y: Math.max(p.y, Math.min(p.y + JUMP, at.y)) }, at) < arm));
  for (let k = 0; k < list.length; k++) {
    const p = list[k];
    if (k > 300 || (joined(p.x, p.z) && p.y < landHeight(p.x, p.z) + 0.3)) return false;
    for (const [i, j] of AROUND) for (const far of [0.5, 1.5]) add(p.x + i * far, p.z + j * far, p.y - UP);
  }
  return true;
}
