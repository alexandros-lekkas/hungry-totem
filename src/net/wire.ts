/** Turns the match into small messages and back. */
import type { GameEvent, Input, Item, Mover, Player, Role, World } from '../sim/game';

const round = (v: number, places = 100) => Math.round(v * places) / places;

export type PackedInput = [seq: number, mx: number, mz: number, yaw: number, keys: number];

const KEYS = ['sprint', 'jump', 'use', 'tapUse', 'act', 'feed', 'drop', 'lantern'] as const;

export function packInput(seq: number, i: Input): PackedInput {
  const keys = KEYS.reduce((bits, key, n) => (i[key] ? bits | (1 << n) : bits), 0);
  return [seq, round(i.mx, 1000), round(i.mz, 1000), round(i.yaw, 1000), keys];
}

/** Returns nothing when a message is malformed, so a bad peer cannot break the match. */
export function unpackInput(raw: unknown): { seq: number; input: Input } | undefined {
  if (!Array.isArray(raw) || raw.length !== 5 || !raw.every((v) => Number.isFinite(v))) return undefined;
  const [seq, mx, mz, yaw, keys] = raw as PackedInput;
  const size = Math.max(1, Math.hypot(mx, mz));
  const input = { mx: mx / size, mz: mz / size, yaw } as Input;
  KEYS.forEach((key, n) => (input[key] = (keys & (1 << n)) !== 0));
  return { seq, input };
}

export interface Snapshot {
  t: 'snap';
  ack: number;
  world: Omit<World, 'players' | 'items' | 'belly' | 'hunger'>;
  players: Player[];
  /** Left out when nothing about the items changed. */
  items?: Item[];
  events: GameEvent[];
}

export function visibleRole(p: Player, viewer: Player | undefined, over: boolean): Role {
  if (over || p === viewer || p.role === 'killer') return p.role;
  return 'survivor';
}

export function packWorld(world: World, viewerId: number, ack: number, items: boolean, events: GameEvent[]): Snapshot {
  const over = world.phase === 'over';
  const viewer = world.players[viewerId];
  const { map, phase, time, killerLook, killerWait, bloodMoon, engine, sailing } = world;
  return {
    t: 'snap', ack,
    world: { map, phase, time: round(time), killerLook, killerWait: round(killerWait), bloodMoon, engine: round(engine), sailing: round(sailing) },
    players: world.players.map((p) => ({
      ...p,
      role: visibleRole(p, viewer, over),
      x: round(p.x, 1000), y: round(p.y, 1000), z: round(p.z, 1000),
      vx: round(p.vx, 1000), vy: round(p.vy, 1000), vz: round(p.vz, 1000),
      yaw: round(p.yaw, 1000), speed: round(p.speed), stamina: round(p.stamina), stun: round(p.stun, 1000),
      safe: round(p.safe), windup: round(p.windup), cooldown: round(p.cooldown), bleed: round(p.bleed), hold: round(p.hold),
    })),
    items: items
      ? world.items.map((i) => ({
        ...i, x: round(i.x), y: round(i.y), z: round(i.z), vx: 0, vy: 0, vz: 0, lost: round(i.lost, 1),
      }))
      : undefined,
    events: events.filter((e) => e.type !== 'tip' || e.to === viewerId)
      .filter((e) => e.type !== 'ping' || e.why !== 'reveal' || viewer?.role === 'killer'),
  };
}

const MOVER_KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'stamina', 'tired', 'speed', 'stun', 'status', 'hiding', 'carry', 'role'] as const;

export function copyMover(from: Mover, to: Mover): void {
  for (const key of MOVER_KEYS) (to[key] as unknown) = from[key];
}
