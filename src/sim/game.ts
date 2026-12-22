/**
 * The rules of a match. Pure logic: no rendering, no network, no clock.
 * The host's browser runs this and sends the result to everyone else.
 */
import {
  BOAT, CAMP, DOCK, HIDING_SPOTS, PLACES, WADE_DEPTH,
  buildIsland, clamp, dist, groundHeight, makeRng, moveBody, nearestPlace,
  type Place, type Vec2,
} from './island';

export const TICK = 1 / 60;
export const MAX_PLAYERS = 8;
export const PART_KINDS = ['fuel can', 'battery', 'propeller'] as const;
export type PartKind = (typeof PART_KINDS)[number];
export type ItemKind = PartKind | 'coconut' | 'fish' | 'bandage' | 'totem';
export type Role = 'survivor' | 'traitor' | 'killer';
export type Status = 'up' | 'down' | 'ghost' | 'escaped';
export type KillerLook = 'fisherman' | 'clown' | 'hermit';

export interface Input {
  /** Movement in world directions, length 0 to 1. */
  mx: number;
  mz: number;
  yaw: number;
  sprint: boolean;
  jump: boolean;
  /** E is held down. */
  use: boolean;
  /** These are true only on the tick the key was pressed. */
  tapUse: boolean;
  act: boolean;
  feed: boolean;
  drop: boolean;
  lantern: boolean;
}

export const idleInput = (yaw = 0): Input => ({
  mx: 0, mz: 0, yaw, sprint: false, jump: false, use: false,
  tapUse: false, act: false, feed: false, drop: false, lantern: false,
});

/** Everything movement needs. The player's own browser runs the same code to stay responsive. */
export interface Mover extends Vec2 {
  y: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  stamina: number;
  tired: boolean;
  speed: number;
  stun: number;
  status: Status;
  hiding: number;
  carry: number;
  role: Role;
}

export interface Player extends Mover {
  id: number;
  name: string;
  bot: boolean;
  look: number;
  hp: number;
  food: number;
  lantern: boolean;
  safe: number;
  windup: number;
  cooldown: number;
  bleed: number;
  hold: number;
}

export interface Item extends Vec2 {
  id: number;
  kind: ItemKind;
  y: number;
  vx: number;
  vy: number;
  vz: number;
  /** Player id, or ON_GROUND, IN_BOAT or GONE. */
  holder: number;
  thrower: number;
  flying: boolean;
  lost: number;
}

export const ON_GROUND = -1;
export const IN_BOAT = -2;
export const GONE = -3;

export type GameEvent =
  | { type: 'tip'; to: number; text: string }
  | { type: 'ping'; x: number; z: number; why: 'yell' | 'boat' | 'reveal' }
  | { type: 'sound'; name: SoundName; x: number; z: number }
  | { type: 'news'; text: string };
export type SoundName =
  | 'hit' | 'swing' | 'throw' | 'thud' | 'eat' | 'yell' | 'pickup' | 'install'
  | 'engine' | 'down' | 'revive' | 'hide' | 'splash' | 'moon' | 'jump';

export type Phase = 'reveal' | 'play' | 'over';

export interface World {
  /** The number this match's island is made from. */
  map: number;
  phase: Phase;
  time: number;
  killerLook: KillerLook;
  killerWait: number;
  bloodMoon: boolean;
  /** How well fed the totem is, 0 to 100. Players never see this number. */
  belly: number;
  hunger: number;
  engine: number;
  sailing: number;
  players: Player[];
  items: Item[];
}

const REVEAL_TIME = 6;
export const KILLER_WAIT = 18;
const ENGINE_TIME = 12;
export const BLEED_TIME = 40;
const REVIVE_TIME = 3.5;
const HUNGER_TIME = 420;
const REACH = 2.3;
const BOAT_REACH = 4.2;

/** Walk speeds in metres per second. */
export function topSpeed(p: Mover, sprint: boolean, bloodMoon: boolean): number {
  if (p.status === 'ghost') return 8;
  if (p.status === 'down') return 0.7;
  if (p.role === 'killer') return (sprint ? 5.9 : 4.3) * (bloodMoon ? 1.18 : 1);
  if (p.carry >= 0) return sprint ? 4.9 : 3.4;
  return sprint ? 6 : 3.8;
}

export function movePlayer(p: Mover, input: Input, dt: number, bloodMoon: boolean, frozen: boolean): void {
  p.yaw = input.yaw;
  p.stun = Math.max(0, p.stun - dt);
  if (p.hiding >= 0 || p.status === 'escaped') {
    p.vx = p.vz = p.speed = 0;
    return;
  }
  const length = Math.hypot(input.mx, input.mz);
  const canMove = !frozen && p.stun <= 0;
  const wants = canMove ? Math.min(1, length) : 0;
  const sprinting = wants > 0.1 && input.sprint && !p.tired && p.status === 'up';
  const drain = p.role === 'killer' ? 15 : 19;
  p.stamina = clamp(p.stamina + (sprinting ? -drain : 13) * dt, 0, 100);
  if (p.stamina <= 0) p.tired = true;
  else if (p.stamina > 30) p.tired = false;

  const target = topSpeed(p, sprinting, bloodMoon) * wants;
  const tx = length > 0.01 ? (input.mx / length) * target : 0;
  const tz = length > 0.01 ? (input.mz / length) * target : 0;
  const ground = groundHeight(p.x, p.z);
  const grounded = p.y <= ground + 0.02;
  const grip = 1 - Math.exp(-(grounded ? (p.stun > 0 ? 3 : 12) : 2.5) * dt);
  p.vx += (tx - p.vx) * grip;
  p.vz += (tz - p.vz) * grip;
  moveBody(p, p.vx * dt, p.vz * dt, p.role === 'killer' ? 0.6 : 0.4);

  const floor = Math.max(groundHeight(p.x, p.z), WADE_DEPTH);
  if (grounded && canMove && input.jump && p.status === 'up') p.vy = 5.4;
  p.vy -= 15 * dt;
  p.y += p.vy * dt;
  if (p.y <= floor || (grounded && p.vy <= 0 && p.y - floor < 0.35)) {
    p.y = floor;
    p.vy = 0;
  }
  p.speed = Math.hypot(p.vx, p.vz);
}

export interface Seat {
  name: string;
  bot: boolean;
  look: number;
  /** Someone practising alone may choose. Otherwise roles are random. */
  wants?: Role;
}

export class Game {
  readonly world: World;
  events: GameEvent[] = [];
  private rng: () => number;
  private sinceProgress = 0;
  private sinceHit = 0;
  private tipClock = 2;
  private yellClock = 0;
  private ripClock = 0;

  /** Guests are told `map` but never `seed`, which would give the roles away. */
  constructor(seats: Seat[], seed: number, map = seed) {
    buildIsland(map);
    this.rng = makeRng(seed);
    const players = seats.slice(0, MAX_PLAYERS).map((s, id) => this.makePlayer(s, id));
    this.dealRoles(players, seats);
    this.world = {
      map, phase: 'reveal', time: 0, killerWait: KILLER_WAIT,
      killerLook: this.pick(['fisherman', 'clown', 'hermit'] as const),
      bloodMoon: false, belly: 55, hunger: 0, engine: 0, sailing: 0,
      players, items: this.scatterItems(),
    };
    this.placePlayers();
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rng() * list.length)];
  }

  private makePlayer(seat: Seat, id: number): Player {
    return {
      id, name: seat.name, bot: seat.bot, look: seat.look, role: 'survivor', status: 'up',
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, speed: 0,
      hp: 3, stamina: 100, tired: false, food: 0, carry: -1, hiding: -1, lantern: true,
      stun: 0, safe: 0, windup: 0, cooldown: 0, bleed: 0, hold: 0,
    };
  }

  private dealRoles(players: Player[], seats: Seat[]): void {
    const wanting = (role: Role) => players.find((p) => seats[p.id].wants === role);
    const free = players.filter((p) => !seats[p.id].wants);
    const killer = wanting('killer') ?? this.pick(free);
    if (killer) killer.role = 'killer';
    const traitor = wanting('traitor')
      ?? (players.length >= 5 && this.rng() < 0.6 ? this.pick(free.filter((p) => p !== killer)) : undefined);
    if (traitor && traitor !== killer) traitor.role = 'traitor';
  }

  private spotNear(place: Vec2, reach: number): Vec2 {
    for (let i = 0; i < 40; i++) {
      const a = this.rng() * Math.PI * 2;
      const d = 2 + this.rng() * reach;
      const spot = { x: place.x + Math.cos(a) * d, z: place.z + Math.sin(a) * d };
      const before = { ...spot };
      moveBody(spot, 0, 0, 0.7);
      if (dist(before, spot) < 0.01 && groundHeight(spot.x, spot.z) > 0.3) return spot;
    }
    return { x: place.x, z: place.z };
  }

  private scatterItems(): Item[] {
    const items: Item[] = [];
    const add = (kind: ItemKind, place: Vec2, reach: number) => {
      const s = this.spotNear(place, reach);
      items.push({
        id: items.length, kind, x: s.x, z: s.z, y: groundHeight(s.x, s.z),
        vx: 0, vy: 0, vz: 0, holder: ON_GROUND, thrower: -1, flying: false, lost: 0,
      });
    };
    const far = PLACES.filter((p) => p !== DOCK && p !== CAMP).sort(() => this.rng() - 0.5);
    PART_KINDS.forEach((kind, i) => add(kind, far[i], 5));
    add('totem', far[3], 4);
    for (let i = 0; i < 16; i++) add(i % 4 === 3 ? 'fish' : 'coconut', PLACES[i % PLACES.length], 11);
    for (let i = 0; i < 3; i++) add('bandage', this.pick(PLACES), 7);
    return items;
  }

  private placePlayers(): void {
    const starts = PLACES.filter((p) => p !== CAMP).sort(() => this.rng() - 0.5);
    this.world.players.forEach((p, i) => {
      const s = p.role === 'killer' ? this.spotNear(CAMP, 2) : this.spotNear(starts[i % starts.length], 4);
      p.x = s.x;
      p.z = s.z;
      p.y = groundHeight(s.x, s.z);
      p.yaw = Math.atan2(CAMP.x - s.x, CAMP.z - s.z);
    });
  }

  get killer(): Player | undefined {
    return this.world.players.find((p) => p.role === 'killer');
  }

  get totem(): Item {
    return this.world.items.find((i) => i.kind === 'totem')!;
  }

  get parts(): Item[] {
    return this.world.items.filter(isPart);
  }

  private sound(name: SoundName, at: Vec2): void {
    this.events.push({ type: 'sound', name, x: at.x, z: at.z });
  }

  private ping(at: Vec2, why: 'yell' | 'boat' | 'reveal'): void {
    this.events.push({ type: 'ping', x: at.x, z: at.z, why });
  }

  /** Someone closed their tab: a bot takes over so the match can go on. */
  leave(id: number): void {
    const p = this.world.players[id];
    if (p) p.bot = true;
  }

  frozen(p: Mover): boolean {
    const w = this.world;
    return w.phase !== 'play' || (p.role === 'killer' && w.killerWait > 0);
  }

  /** Advance one player by one input. Kept apart from step() so late inputs can catch up. */
  drive(p: Player, input: Input): void {
    movePlayer(p, input, TICK, this.world.bloodMoon, this.frozen(p));
    if (this.world.phase === 'play' && p.status === 'up' && !this.frozen(p)) this.act(p, input);
    else p.hold = 0;
  }

  step(): void {
    const w = this.world;
    const dt = TICK;
    w.time += dt;
    if (w.phase === 'reveal' && w.time >= REVEAL_TIME) w.phase = 'play';
    this.moveItems(dt);
    if (w.phase !== 'play') return;

    w.killerWait = Math.max(0, w.killerWait - dt);
    this.ripClock -= dt;
    for (const p of w.players) this.tickPlayer(p, dt);
    this.tickTotem(dt);
    this.tickStalls(dt);
    if (w.sailing > 0) {
      w.sailing -= dt;
      if (w.sailing <= 0) this.sail();
    }
    const playing = w.players.filter((p) => p.role === 'survivor' && (p.status === 'up'));
    if (playing.length === 0 && w.phase === 'play') w.phase = 'over';
  }

  private tickPlayer(p: Player, dt: number): void {
    p.safe = Math.max(0, p.safe - dt);
    p.cooldown = Math.max(0, p.cooldown - dt);
    if (p.windup > 0) {
      p.windup -= dt;
      if (p.windup <= 0) this.swing(p);
    }
    if (p.status === 'down') {
      p.bleed -= dt;
      if (p.bleed <= 0) {
        p.status = 'ghost';
        this.events.push({ type: 'news', text: `${p.name} is a ghost` });
      }
    }
  }

  // --- What a player can do -------------------------------------------------

  private act(p: Player, input: Input): void {
    const w = this.world;
    if (input.lantern) p.lantern = !p.lantern;
    if (p.stun > 0) return;
    if (p.hiding >= 0) {
      if (input.tapUse || input.jump) this.unhide(p);
      return;
    }
    if (input.drop && p.carry >= 0) this.release(p, 1.2, 1);
    if (input.feed) this.feed(p);
    if (input.act) {
      if (p.carry >= 0) this.release(p, 11, 4.2);
      else if (p.role === 'killer') {
        if (p.cooldown <= 0) {
          p.windup = 0.32;
          p.cooldown = 1.15;
          this.sound('swing', p);
        }
      } else if (p.food > 0) this.throwFood(p);
    }
    this.useThings(p, input, w);
  }

  private useThings(p: Player, input: Input, w: World): void {
    const friend = p.role === 'killer' ? undefined
      : w.players.find((q) => q.status === 'down' && q !== p && dist(p, q) < REACH);
    const canStart = p.role !== 'killer' && this.boatReady() && w.sailing <= 0 && dist(p, BOAT) < BOAT_REACH;
    if (input.use && (friend || canStart)) {
      p.hold += TICK;
      if (friend && p.hold >= REVIVE_TIME) {
        friend.status = 'up';
        friend.hp = 1;
        friend.safe = 3;
        p.hold = 0;
        this.sound('revive', friend);
      } else if (!friend && canStart) {
        w.engine = clamp(w.engine + TICK / ENGINE_TIME, 0, 1);
        if (Math.floor(p.hold * 2) !== Math.floor((p.hold - TICK) * 2)) this.sound('engine', BOAT);
        if (p.hold <= TICK * 1.5) this.ping(BOAT, 'boat');
        if (w.engine >= 1) {
          w.sailing = 12;
          p.hold = 0;
          this.ping(BOAT, 'boat');
          this.events.push({ type: 'news', text: 'The boat is leaving! Get to the Old Dock' });
        }
      }
      return;
    }
    p.hold = 0;
    if (!input.tapUse) return;

    if (p.carry >= 0) {
      const held = w.items[p.carry];
      if (isPart(held) && dist(p, BOAT) < BOAT_REACH) {
        held.holder = IN_BOAT;
        held.x = BOAT.x;
        held.z = BOAT.z;
        p.carry = -1;
        this.sinceProgress = 0;
        this.sound('install', BOAT);
        this.ping(BOAT, 'boat');
        const left = this.parts.filter((i) => i.holder !== IN_BOAT).length;
        this.events.push({ type: 'news', text: left ? `The boat has its ${held.kind}. ${left} to go` : 'The boat is ready to start' });
        return;
      }
    }
    if (this.pickUp(p)) return;
    const spot = HIDING_SPOTS.findIndex((h) => dist(h, p) < 1.9);
    if (spot < 0) return;
    if (p.role === 'killer') this.searchSpot(p, spot);
    else if (p.carry < 0 && !w.players.some((q) => q.hiding === spot)) {
      p.hiding = spot;
      p.x = HIDING_SPOTS[spot].x;
      p.z = HIDING_SPOTS[spot].z;
      p.y = groundHeight(p.x, p.z);
      p.vy = 0;
      this.sound('hide', p);
    }
  }

  private pickUp(p: Player): boolean {
    const near = this.world.items
      .filter((i) => i.holder === ON_GROUND && !i.flying && i.lost <= 0 && dist(i, p) < REACH && this.canTake(p, i))
      .sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (!near) return false;
    this.sound('pickup', p);
    if (near.kind === 'bandage') {
      p.hp = Math.min(3, p.hp + 1);
      near.holder = GONE;
    } else if (isFood(near)) {
      p.food++;
      near.holder = GONE;
    } else {
      near.holder = p.id;
      p.carry = near.id;
      if (near.kind === 'totem') this.tipClock = 2;
    }
    return true;
  }

  canTake(p: Player, item: Item): boolean {
    if (item.kind === 'bandage') return p.role !== 'killer' && p.hp < 3;
    if (isFood(item)) return p.food < 3;
    if (isPart(item) && p.role === 'killer') return false;
    return p.carry < 0;
  }

  private release(p: Player, push: number, lift: number): void {
    const item = this.world.items[p.carry];
    p.carry = -1;
    this.launch(item, p, push, lift);
  }

  private launch(item: Item, p: Player, push: number, lift: number): void {
    item.holder = ON_GROUND;
    item.flying = true;
    item.thrower = p.id;
    item.x = p.x + Math.sin(p.yaw) * 0.6;
    item.z = p.z + Math.cos(p.yaw) * 0.6;
    item.y = p.y + 1.5;
    item.vx = Math.sin(p.yaw) * push;
    item.vz = Math.cos(p.yaw) * push;
    item.vy = lift;
    if (push > 3) this.sound('throw', p);
  }

  private throwFood(p: Player): void {
    const item = this.world.items.find((i) => i.holder === GONE && isFood(i));
    if (!item) return;
    p.food--;
    this.launch(item, p, 14, 3);
  }

  private feed(p: Player): void {
    const w = this.world;
    if (p.role === 'traitor' && dist(p, BOAT) < BOAT_REACH && this.ripClock <= 0 && w.sailing <= 0) {
      const part = this.parts.find((i) => i.holder === IN_BOAT);
      if (part) {
        const s = this.spotNear(this.pick(PLACES.filter((q) => q !== DOCK)), 5);
        Object.assign(part, { holder: ON_GROUND, x: s.x, z: s.z, y: groundHeight(s.x, s.z) });
        w.engine = 0;
        this.ripClock = 45;
        this.events.push({ type: 'news', text: `Someone took the ${part.kind} out of the boat` });
        return;
      }
    }
    const totem = this.totem;
    const inReach = totem.holder === p.id || (totem.holder === ON_GROUND && dist(totem, p) < REACH);
    if (p.food <= 0 || !inReach) return;
    p.food--;
    w.belly = clamp(w.belly + 38, 0, 100);
    w.hunger = Math.max(0, w.hunger - 7);
    this.tipClock = Math.min(this.tipClock, 1.2);
    this.sound('eat', p);
    // Eaten food grows back somewhere, so the island never runs dry.
    const eaten = w.items.find((i) => i.holder === GONE && isFood(i));
    if (eaten) {
      const s = this.spotNear(this.pick(PLACES), 11);
      Object.assign(eaten, { holder: ON_GROUND, flying: false, x: s.x, z: s.z, y: groundHeight(s.x, s.z) });
    }
  }

  private unhide(p: Player): void {
    p.hiding = -1;
    p.vx = Math.sin(p.yaw) * 2;
    p.vz = Math.cos(p.yaw) * 2;
    this.sound('hide', p);
  }

  private searchSpot(killer: Player, spot: number): void {
    this.sound('hide', killer);
    const found = this.world.players.find((q) => q.hiding === spot);
    if (!found) return;
    found.hiding = -1;
    this.hurt(found, killer);
  }

  // --- Fighting --------------------------------------------------------------

  private swing(killer: Player): void {
    if (killer.stun > 0 || killer.status !== 'up') return;
    const target = this.world.players
      .filter((q) => q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && dist(q, killer) < 2.7)
      .filter((q) => {
        const facing = Math.sin(killer.yaw) * (q.x - killer.x) + Math.cos(killer.yaw) * (q.z - killer.z);
        return facing > 0.2 * dist(q, killer);
      })
      .sort((a, b) => dist(a, killer) - dist(b, killer))[0];
    if (target) this.hurt(target, killer);
  }

  private hurt(p: Player, by: Player): void {
    if (p.safe > 0) return;
    const d = dist(p, by) || 1;
    p.hp--;
    p.safe = 1.8;
    p.stun = 0.35;
    p.vx = ((p.x - by.x) / d) * 11;
    p.vz = ((p.z - by.z) / d) * 11;
    p.vy = 4;
    this.sinceHit = 0;
    this.sound('hit', p);
    if (p.carry >= 0) this.release(p, 3, 3);
    if (p.hp > 0) return;
    p.status = 'down';
    p.bleed = BLEED_TIME;
    p.hold = 0;
    this.sound('down', p);
    this.events.push({ type: 'news', text: `${p.name} is down` });
  }

  private moveItems(dt: number): void {
    const w = this.world;
    for (const i of w.items) {
      if (i.lost > 0) {
        i.lost -= dt;
        if (i.lost <= 0) {
          const s = this.spotNear(this.pick(PLACES.filter((p) => p !== CAMP)), 6);
          Object.assign(i, { x: s.x, z: s.z, y: groundHeight(s.x, s.z) });
        }
        continue;
      }
      if (i.holder >= 0) {
        const p = w.players[i.holder];
        i.x = p.x;
        i.z = p.z;
        i.y = p.y + 1;
        continue;
      }
      if (!i.flying) continue;
      i.vy -= 14 * dt;
      i.x += i.vx * dt;
      i.z += i.vz * dt;
      i.y += i.vy * dt;
      const hit = w.players.find((p) => p.id !== i.thrower && p.status === 'up' && p.hiding < 0
        && dist(p, i) < 0.95 && i.y > p.y - 0.2 && i.y < p.y + 2.6);
      if (hit && Math.hypot(i.vx, i.vz) > 4) this.bonk(hit, i);
      const ground = groundHeight(i.x, i.z);
      if (i.y > ground && i.y > -0.6) continue;
      i.flying = false;
      i.vx = i.vy = i.vz = 0;
      i.y = ground;
      if (ground < WADE_DEPTH) {
        // Lost at sea. It washes up somewhere else.
        i.lost = 6;
        this.sound('splash', i);
      } else {
        moveBody(i, 0, 0, 0.4);
        i.y = groundHeight(i.x, i.z);
        this.sound('thud', i);
      }
    }
  }

  private bonk(p: Player, i: Item): void {
    const heavy = i.kind === 'totem' ? 3.2 : isPart(i) ? 2.2 : 1.5;
    if (p.role === 'killer') {
      p.stun = heavy;
      p.windup = 0;
      if (p.carry >= 0) this.release(p, 2, 3);
    } else p.stun = 0.4;
    p.vx += i.vx * 0.6;
    p.vz += i.vz * 0.6;
    i.vx *= -0.2;
    i.vz *= -0.2;
    i.vy = 2;
    this.sound('hit', p);
  }

  // --- The totem ---------------------------------------------------------------

  private tickTotem(dt: number): void {
    const w = this.world;
    w.belly = Math.max(0, w.belly - 0.42 * dt);
    if (!w.bloodMoon) {
      w.hunger += (100 / HUNGER_TIME) * dt;
      if (w.hunger >= 100) {
        w.bloodMoon = true;
        this.events.push({ type: 'news', text: 'BLOOD MOON. The totem is starving' });
        this.sound('moon', this.totem);
      }
    }
    const holder = w.players[this.totem.holder];
    if (!holder) return;
    this.tipClock -= dt;
    if (this.tipClock <= 0) {
      this.tipClock = 9;
      this.events.push({ type: 'tip', to: holder.id, text: this.makeTip(holder) });
    }
    if (w.belly < 18) {
      this.yellClock -= dt;
      if (this.yellClock <= 0) {
        this.yellClock = 9;
        this.ping(holder, 'yell');
        this.sound('yell', holder);
        this.events.push({ type: 'tip', to: holder.id, text: 'FEED ME!!!' });
      }
    }
  }

  get lieChance(): number {
    return 0.12 + 0.6 * (1 - this.world.belly / 100);
  }

  private makeTip(holder: Player): string {
    const lie = this.rng() < this.lieChance;
    const say = (real: Place) => (lie ? this.pick(PLACES.filter((p) => p !== real)) : real).name;
    const options: (() => string)[] = [];
    const missing = this.parts.filter((i) => i.holder === ON_GROUND && i.lost <= 0);
    if (missing.length) {
      const partTip = () => {
        const part = this.pick(missing);
        return `The ${part.kind}? Look by the ${say(nearestPlace(part))}.`;
      };
      options.push(partTip, partTip);
    }
    const killer = this.killer;
    if (holder.role === 'killer') {
      const prey = this.world.players.filter((p) => p.role === 'survivor' && p.status === 'up');
      if (prey.length) options.push(() => `I smell someone tasty near the ${say(nearestPlace(this.pick(prey)))}.`);
    } else if (killer) {
      options.push(() => `Footsteps... near the ${say(nearestPlace(killer))}.`);
    }
    const traitor = this.world.players.some((p) => p.role === 'traitor');
    if (holder.role !== 'killer' && this.world.players.length >= 5) {
      options.push(() => (traitor !== lie ? 'One of your friends is a snake.' : 'Your friends are all nice. Boring.'));
    }
    return options.length ? this.pick(options)() : 'I am so hungry.';
  }

  /** Nobody may stall for long: the totem nudges whichever side is stuck. */
  private tickStalls(dt: number): void {
    const w = this.world;
    this.sinceProgress += dt;
    this.sinceHit += dt;
    if (this.sinceProgress > 80) {
      this.sinceProgress = 30;
      const prey = w.players.filter((p) => p.role === 'survivor' && p.status === 'up');
      if (prey.length) this.ping(this.pick(prey), 'reveal');
    }
    if (this.sinceHit > 80) {
      this.sinceHit = 20;
      const part = this.parts.find((i) => i.holder === ON_GROUND && i.lost <= 0);
      if (part) {
        const text = `Psst. The ${part.kind} is by the ${nearestPlace(part).name}. Really.`;
        for (const p of w.players) if (p.role !== 'killer') this.events.push({ type: 'tip', to: p.id, text });
      }
    }
  }

  // --- The boat -----------------------------------------------------------------

  boatReady(): boolean {
    return this.parts.every((i) => i.holder === IN_BOAT);
  }

  private sail(): void {
    for (const p of this.world.players) {
      if (p.role !== 'killer' && p.status === 'up' && dist(p, BOAT) < 7) p.status = 'escaped';
    }
    this.world.phase = 'over';
  }
}

export const isPart = (i: { kind: ItemKind }) => (PART_KINDS as readonly string[]).includes(i.kind);
export const isFood = (i: { kind: ItemKind }) => i.kind === 'coconut' || i.kind === 'fish';

/** Who won, worked out the same way in every browser. */
export function didWin(p: Player, players: Player[]): boolean {
  const survivors = players.filter((q) => q.role === 'survivor');
  const away = survivors.filter((q) => q.status === 'escaped').length;
  if (p.role === 'survivor') return p.status === 'escaped';
  if (p.role === 'traitor') return away === 0;
  return away * 2 < survivors.length;
}
