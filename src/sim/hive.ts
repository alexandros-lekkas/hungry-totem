/**
 * The bees' nest from the swamp and the palm grove. Thrown, it breaks, and for six seconds the bees are after whoever is nearest: a friend, himself, or whoever threw it.
 * They are quicker than anybody walks and slower than anybody runs, and they stay out of the water. In the middle of them nobody hits and nobody carries. They hurt nobody.
 * It buzzes in the pocket, too. Pure logic.
 */
import { atan2, cos, hypot, sin } from './exact';
import { ON_GROUND, type Game, type Item, type Player, type World } from './game';
import { numberOf, type Use } from './gadgets';
import { clamp, clearLine, dist, floorHeight, landHeight, type Vec2 } from './island';
import { Pose, type Input } from './move';

/** Seconds of bees, and the longest the nest flies before. */
export const SWARM = 6;
const FLIES = 1.8;
/** Metres a second: walking is 4.4, with a part on the arms one runs 5.7. */
export const BEES = 5.2;
/** This near they are upon you. */
export const UPON = 1.25;
const SMELL = 24;
/** Over somebody's feet. */
const HIGH = 1.25;
/** Metres a nest in the pocket is heard. */
const HUMS = 16;

export const swarming = (i: Item): boolean => i.kind === 'hive' && i.holder === ON_GROUND && i.stuck > 0 && i.stuck <= SWARM;
/** Whom bees can get at. */
const bare = (p: Player): boolean => p.status === 'up' && p.hiding < 0 && !p.seat && p.under <= 0 && p.pose !== Pose.swim;
/** They are all over them: hands and arms are busy. Everybody's page can tell. */
export const pestered = (w: Pick<World, 'items'>, p: Player): boolean => bare(p) && w.items.some((i) => swarming(i) && i.stuck < SWARM - 0.25 && dist(i, p) < UPON && Math.abs(i.y - HIGH - p.y) < 1.6);
/** What a nest in the pocket gives away of somebody. */
export const hums = (w: Pick<World, 'items'>, p: Player): number => (w.items[p.gadget]?.kind === 'hive' ? HUMS : 0);

/** Whom each swarm is after, and how long it has seen nobody. Only the host knows. */
const after = (game: Game) => game.gadgets.after as Map<number, { id: number; fast: number }>;
const reaches = (i: Item, p: Player): boolean => bare(p) && dist(i, p) < SMELL && Math.abs(p.y + HIGH - i.y) < 6
  && clearLine({ x: i.x, z: i.z, y: i.y - 0.6 }, { x: p.x, z: p.z, y: p.y + 0.6 });

export const HIVE: Use = {
  name: 'bees\u2019 nest',
  deed: 'Throw',
  aims: true,
  // R holds it out at arm's length, letting go throws it. Hit meanwhile, it stays in the pocket.
  held(game, p, i, input, down, able) {
    const out = p.using === numberOf('hive');
    if (!out && !(down && able)) return;
    if (!out && p.carry < 0 && p.grip < 0) return game.gadgets.turn(p, true);
    p.face = Math.max(p.face, 0.2);
    if (!able) return game.gadgets.turn(p, false);
    if (out && down) return;
    p.face = 0.45;
    game.gadgets.toss(p, cos(input.pitch) * 12, 3.6 - sin(input.pitch) * 12, SWARM + FLIES);
    // It breaks on whoever it meets, and knocks nobody over.
    i.hot = 0;
  },
  step(game, i, dt) {
    const w = game.world;
    if (i.stuck > SWARM) {
      i.stuck = Math.max(SWARM, i.stuck - dt);
      const flown = SWARM + FLIES - i.stuck;
      const met = flown > 0.12 && w.players.some((p) => p.status === 'up' && p.hiding < 0 && dist(p, i) < 0.8 && i.y > p.y && i.y < p.y + 2.4 && (flown > 0.35 || p.id !== i.thrower));
      const lies = flown > 0.12 && i.y < floorHeight(i.x, i.z, i.y + 0.2, 0.1) + 0.3;
      const v = game.physics.itemVelocity(i.id);
      if (!met && !lies && !(flown > 0.3 && hypot(v.x, v.z) < 4)) return;
      i.stuck = SWARM;
      game.sound('hivebreak', i);
      after(game).set(i.id, { id: -1, fast: 0 });
      return;
    }
    i.stuck = Math.max(0, i.stuck - dt);
    if (i.stuck <= 0) return game.gadgets.end(i);
    let go = after(game).get(i.id);
    if (!go) after(game).set(i.id, (go = { id: -1, fast: 0 }));
    // The nearest. Somebody else has to be clearly nearer before they turn round.
    let best: Player | undefined;
    let least = Infinity;
    for (const p of w.players) if (reaches(i, p)) { const d = dist(i, p) - (p.id === go.id ? 1.5 : 0); if (d < least) [best, least] = [p, d]; }
    go.id = best?.id ?? -1;
    go.fast = clamp(go.fast + dt * (best ? 9 : -9), 0, BEES);
    let { x, y, z } = i;
    if (best) {
      const [dx, dz] = [best.x - x, best.z - z];
      const d = hypot(dx, dz);
      const by = Math.min(d, go.fast * dt);
      if (d > 0.05) { x += (dx / d) * by; z += (dz / d) * by; }
      y += clamp(best.y + HIGH - y, -4 * dt, 4 * dt);
    } else y += clamp(Math.max(landHeight(x, z), 0) + 1.6 - y, -2 * dt, 2 * dt);
    i.lost = 0;
    game.physics.placeItem(i.id, x, y, z);
    for (const p of w.players) {
      if (!pestered(w, p)) continue;
      p.windup = p.hold = 0;
      p.emote = 0;
      if (p.carry >= 0 || p.grip >= 0) game.dropAll(p);
    }
  },
  bot: (_w, _p, { near, unseen, chance }) => near > 0.4 && unseen < 2 && chance(0.12),
};

/** What computers do about it: away, as fast as they can, and round whatever is in the way as well as they can. */
export function flees(w: World, p: Player, input: Input): Input {
  if (!bare(p) || p.stun > 0) return input;
  const i = w.items.find((o) => swarming(o) && dist(o, p) < 6 && Math.abs(o.y - HIGH - p.y) < 3);
  if (!i) return input;
  const from = atan2(p.x - i.x, p.z - i.z);
  const clear = (a: number): boolean => {
    const to: Vec2 = { x: p.x + sin(a) * 4, z: p.z + cos(a) * 4 };
    return clearLine({ x: p.x, z: p.z, y: p.y + 0.6 }, { ...to, y: p.y + 0.6 }) && Math.abs(landHeight(to.x, to.z) - p.y) < 2.5;
  };
  const way = [0, 0.7, -0.7, 1.3, -1.3].map((a) => from + a).find(clear) ?? from;
  return { ...input, mx: sin(way), mz: cos(way), sprint: true, act: false, use: false, tapUse: false };
}
