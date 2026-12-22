/** Computer players. They see the same world and press the same buttons as people do. */
import {
  IN_BOAT, ON_GROUND, idleInput, isFood, isPart,
  type Game, type Input, type Item, type Player,
} from './game';
import {
  BOAT, CAMP, DOCK, HELM, HIDING_SPOTS, PIER_SIZE, PLACES,
  alongPier, clamp, clearLine, dist, groundHeight, makeRng, pierPoint, type Vec2,
} from './island';

interface Mind {
  goal: Vec2;
  goalUntil: number;
  /** Where the prey was last seen, and when. */
  seenAt: Vec2;
  seenTime: number;
  suspectSpot: number;
  stuck: number;
  dodge: number;
  dodgeUntil: number;
  last: Vec2;
  nextThrow: number;
}

export class Bots {
  private minds = new Map<number, Mind>();
  private rng: () => number;

  constructor(private game: Game, seed: number) {
    this.rng = makeRng(seed ^ 0x5bd1e995);
  }

  private mind(p: Player): Mind {
    let m = this.minds.get(p.id);
    if (!m) {
      m = {
        goal: { x: p.x, z: p.z }, goalUntil: 0, seenAt: { x: 0, z: 0 }, seenTime: -99, suspectSpot: -1,
        stuck: 0, dodge: 1, dodgeUntil: 0, last: { x: p.x, z: p.z }, nextThrow: 0,
      };
      this.minds.set(p.id, m);
    }
    return m;
  }

  /** The killer hears yells and the boat engine. */
  hear(at: Vec2): void {
    const killer = this.game.killer;
    if (!killer?.bot) return;
    const m = this.mind(killer);
    if (this.game.world.time - m.seenTime < 2) return;
    m.goal = { x: at.x, z: at.z };
    m.goalUntil = this.game.world.time + 14;
  }

  think(p: Player): Input {
    if (p.status === 'down' || p.status === 'escaped' || p.status === 'ghost') return idleInput(p.yaw);
    const input = p.role === 'killer' ? this.hunt(p) : this.survive(p);
    const m = this.mind(p);
    const moved = dist(p, m.last);
    m.last = { x: p.x, z: p.z };
    const trying = Math.hypot(input.mx, input.mz) > 0.3 && p.stun <= 0 && !this.game.frozen(p);
    m.stuck = trying && moved < 0.012 ? m.stuck + 1 : Math.max(0, m.stuck - 2);
    if (m.stuck > 20) {
      m.stuck = 0;
      m.dodge = this.rng() < 0.5 ? 1 : -1;
      m.dodgeUntil = this.game.world.time + 0.6 + this.rng() * 0.5;
    }
    return input;
  }

  private walk(p: Player, to: Vec2, sprint: boolean, stopAt = 0.6): Input {
    const input = idleInput(p.yaw);
    let target = to;
    // Past the dock the only safe way is along the middle of the pier.
    const end = alongPier(to);
    const here = alongPier(p);
    if (end.out > 1.5 && Math.abs(end.side) < 5) {
      const lined = Math.abs(here.side) < 1 && here.out > -3;
      target = here.out < 0.5 && !lined ? pierPoint(-1) : pierPoint(Math.min(end.out, PIER_SIZE.length - 1));
    } else if (here.out > 3 && Math.abs(here.side) < 3) target = pierPoint(-1);
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < stopAt) return input;
    let angle = Math.atan2(dx, dz);
    const m = this.mind(p);
    if (this.game.world.time < m.dodgeUntil) angle += m.dodge * 1.25;
    input.mx = Math.sin(angle);
    input.mz = Math.cos(angle);
    input.yaw = turnTo(p.yaw, angle, 0.16);
    input.sprint = sprint;
    return input;
  }

  // --- Killer -------------------------------------------------------------------

  private sees(killer: Player, q: Player): boolean {
    if (q.hiding >= 0 || q.status !== 'up') return false;
    const d = dist(killer, q);
    if (d < 4) return true;
    const range = (q.lantern ? 21 : 12) + (q.speed > 4.5 ? 4 : 0);
    if (d > range) return false;
    const facing = (Math.sin(killer.yaw) * (q.x - killer.x) + Math.cos(killer.yaw) * (q.z - killer.z)) / d;
    return facing > 0.15 && clearLine(killer, q);
  }

  private hunt(p: Player): Input {
    const { world } = this.game;
    const m = this.mind(p);
    const prey = world.players
      .filter((q) => q.role !== 'killer' && this.sees(p, q))
      .sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (prey) {
      m.seenAt = { x: prey.x + prey.vx * 0.25, z: prey.z + prey.vz * 0.25 };
      m.seenTime = world.time;
      m.suspectSpot = -1;
      const d = dist(p, prey);
      const input = this.walk(p, m.seenAt, d > 5, 0.9);
      if (d < 2.3) {
        input.yaw = Math.atan2(prey.x - p.x, prey.z - p.z);
        input.act = p.cooldown <= 0;
      }
      return input;
    }
    const lostFor = world.time - m.seenTime;
    if (lostFor < 12) {
      if (dist(p, m.seenAt) > 1.5 && lostFor < 6 && m.suspectSpot < 0) return this.walk(p, m.seenAt, lostFor < 2.5);
      if (m.suspectSpot < 0) {
        const near = HIDING_SPOTS.map((h, i) => ({ i, d: dist(h, p) })).filter((h) => h.d < 9).sort((a, b) => a.d - b.d);
        m.suspectSpot = near.length && this.rng() < 0.55 ? near[0].i : 999;
      }
      const spot = HIDING_SPOTS[m.suspectSpot];
      if (spot) {
        const input = this.walk(p, spot, false, 1.3);
        if (dist(p, spot) < 1.7) {
          input.tapUse = input.use = true;
          m.suspectSpot = 999;
        }
        return input;
      }
    }
    if (world.time > m.goalUntil || dist(p, m.goal) < 2) {
      const next = this.pickPlace(p);
      m.goal = next;
      m.goalUntil = world.time + 30;
    }
    return this.walk(p, m.goal, false);
  }

  private pickPlace(p: Player): Vec2 {
    const far = PLACES.filter((q) => dist(q, p) > 8);
    const place = far[Math.floor(this.rng() * far.length)];
    if (place === DOCK) return pierPoint(0, (this.rng() - 0.5) * 6);
    return { x: place.x + (this.rng() - 0.5) * 6, z: place.z + (this.rng() - 0.5) * 6 };
  }

  // --- Survivors ------------------------------------------------------------------

  private survive(p: Player): Input {
    const { game } = this;
    const { world } = game;
    const m = this.mind(p);
    const killer = game.killer;
    const awake = killer && world.killerWait <= 0;
    const danger = awake && p.role !== 'traitor' ? dist(killer, p) : 99;

    if (p.hiding >= 0) {
      const input = idleInput(p.yaw);
      input.tapUse = danger > 16 || (this.rng() < 0.001);
      return input;
    }
    if (killer && danger < 13 && killer.stun < 0.6) {
      const seen = clearLine(killer, p);
      const spot = HIDING_SPOTS.find((h) => dist(h, p) < 1.6);
      if (!seen && danger > 7 && spot && p.carry < 0) {
        const input = idleInput(p.yaw);
        input.tapUse = true;
        return input;
      }
      if (danger < 7 && (p.food > 0 || p.carry >= 0) && seen && world.time > m.nextThrow) {
        m.nextThrow = world.time + 1.6;
        const input = idleInput(Math.atan2(killer.x - p.x, killer.z - p.z));
        input.act = true;
        return input;
      }
      if (danger < 10 || seen) return this.walk(p, this.escapeFrom(p, killer), danger < 9, 0);
    }

    const friend = world.players.find((q) => q.status === 'down' && dist(q, p) < 25);
    if (friend && p.role === 'survivor' && killer && dist(killer, friend) > 12) {
      const input = this.walk(p, friend, true, 1.4);
      input.use = dist(p, friend) < 2;
      return input;
    }
    if (world.sailing > 0 || game.boatReady()) {
      const input = this.walk(p, HELM, true, 0.8);
      input.use = dist(p, BOAT) < 3.9 && p.role === 'survivor';
      return input;
    }
    if (p.carry >= 0 && isPart(world.items[p.carry])) {
      const input = this.walk(p, HELM, false, 0.8);
      input.tapUse = dist(p, BOAT) < 3.9;
      return input;
    }
    const wanted = this.nearestThing(p);
    if (wanted) {
      const input = this.walk(p, wanted, false, 0.7);
      input.tapUse = dist(p, wanted) < 1.8;
      return input;
    }
    if (p.role === 'traitor' && world.items.some((i) => i.holder === IN_BOAT) && this.rng() < 0.0004) m.goal = BOAT;
    if (m.goal === BOAT) {
      const input = this.walk(p, BOAT, false, 0.8);
      if (dist(p, BOAT) < 3.9) {
        input.feed = true;
        m.goal = CAMP;
      }
      return input;
    }
    if (world.time > m.goalUntil || dist(p, m.goal) < 2.5) {
      m.goal = this.pickPlace(p);
      m.goalUntil = world.time + 35;
    }
    return this.walk(p, m.goal, false);
  }

  /** Bots only notice things they are close to, so people still have to explore. */
  private nearestThing(p: Player): Item | undefined {
    const useful = (i: Item) => i.holder === ON_GROUND && i.lost <= 0 && !i.flying
      && this.game.canTake(p, i)
      && (isPart(i) ? p.role === 'survivor' && dist(i, p) < 9 : (isFood(i) || i.kind === 'bandage') && dist(i, p) < 7);
    return this.game.world.items.filter(useful).sort((a, b) => dist(a, p) - dist(b, p))[0];
  }

  private escapeFrom(p: Player, killer: Player): Vec2 {
    let best: Vec2 = { x: 0, z: 0 };
    let bestScore = -Infinity;
    const away = Math.atan2(p.x - killer.x, p.z - killer.z);
    for (let i = -3; i <= 3; i++) {
      const a = away + i * 0.5;
      const to = { x: p.x + Math.sin(a) * 9, z: p.z + Math.cos(a) * 9 };
      const wet = groundHeight(to.x, to.z) < 0.2 ? -14 : 0;
      const score = dist(to, killer) + wet - Math.abs(i) * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = to;
      }
    }
    return best;
  }
}

export function turnTo(from: number, to: number, share: number): number {
  const diff = ((((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return from + diff * clamp(share, 0, 1);
}
