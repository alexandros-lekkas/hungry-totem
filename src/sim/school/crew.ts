/** What the survivors' chapters share: a friend, a killer who does as he is told, and hands that lay things ready. */
import { GONE, IN_BOAT, ON_GROUND, idleInput, isFood, isPart, type Game, type Input, type Item, type Player, type Seat } from '../game';
import { CAMP, HIDING_SPOTS, clearLine, dist, floorAt, landHeight, pierPoint, sizeFor, type Vec2 } from '../island';
import { Body, angleTo } from '../botbody';
import { Pose } from '../move';
import { UPRIGHT } from '../props';
import { open } from '../path';
import type { Bots } from '../bots';
import { Chapter, type ChapterCard, type Sign } from './chapter';

export type Spot = Vec2 & { y: number };

/** You, a friend, whoever else is needed, and the killer last. */
export const crewSeats = (thief: boolean) => (me: Seat): Seat[] => {
  const names = ['Linda', 'Kevin', 'Gary'].filter((n) => n !== me.name);
  const looks = [0, 1, 2, 3, 4, 5, 6, 7].filter((l) => l !== me.look % 8);
  return [
    { ...me, bot: false, wants: 'survivor' },
    { name: names[0], bot: true, look: looks[0], wants: 'survivor' },
    ...(thief ? [{ name: names[1], bot: true, look: looks[3], wants: 'traitor' } as Seat] : []),
    { name: '', bot: true, look: 0, wants: 'killer' },
  ];
};
/** The island of the first chapter (first.ts), so that whoever has played one waits for nothing in the next. */
export const crewCard = (id: string, title: string, make: new (...a: ConstructorParameters<typeof Crew>) => Crew, thief = false): ChapterCard =>
  ({ id, title, map: 89, size: sizeFor(3), seats: crewSeats(thief), open: (game, bots, pick, end) => new make(game, bots, pick, end) });

/** Seconds after he is up again in which nothing knocks him over (`floor` and `shoot` in game.ts), and a little more. */
const STEADY = 4.2;

export abstract class Crew extends Chapter {
  protected readonly friend: Player;
  protected readonly hunter: Player;
  protected legs = new Map<Player, Body>();
  /** What he is up to: far away, coming close and standing there, after somebody, or going. */
  protected hunt: 'away' | 'come' | 'after' | 'leave' = 'away';
  private sentAt = 0;
  private near = 6;
  protected prey: Player;
  /** He comes at a walk. */
  protected slow = false;
  private rests = 0;
  private lay = false;
  /** True in the tick in which he goes down. */
  protected fell = false;
  protected readonly yard: Spot;

  constructor(game: Game, bots: Bots, pick: string | undefined, end: (done: boolean) => void) {
    super(game, bots, pick, end);
    const w = game.world;
    this.prey = w.players[0];
    this.friend = w.players[1];
    this.hunter = w.players.at(-1)!;
    for (const p of w.players.slice(1)) this.legs.set(p, new Body(game, bots.planner, bots.rng, p, 1));
    w.nests = [];
    for (const i of w.items) this.put(i, isPart(i) ? IN_BOAT : GONE);
    for (const i of game.parts) i.stuck = 0;
    // The beach before the pier: light, room, and no trunk between you and him.
    this.yard = clear(-7, 0);
    Object.assign(w, { phase: 'play', killerLook: 'fisherman' });
    for (const p of w.players) Object.assign(p, { lantern: p.role !== 'killer', status: 'up' });
    this.settle(this.yard);
  }

  /** Where it begins. */
  protected settle(at: Spot): void {
    const { me } = this;
    this.stand(me, at);
    me.yaw = me.aim = this.widest(at);
    this.stand(this.friend, this.front(6, 3.4));
    this.away();
  }

  // --- Every tick ----------------------------------------------------------------------------------------------------

  think(p: Player): Input {
    const body = this.legs.get(p);
    if (!body || p.status !== 'up') return idleInput(p.aim);
    Object.assign(body.orders, { look: undefined, use: false, stop: 0.8, run: false });
    if (p === this.hunter) this.stalk(body);
    else this.act(p, body);
    body.lost = false;
    return body.drive();
  }

  /** What a friend does: keeps near and looks at you. */
  protected act(p: Player, body: Body): void {
    const { me } = this;
    Object.assign(body.orders, { to: me, stop: 5, run: dist(me, p) > 10 });
    if (body.arrived()) body.orders.look = angleTo(p, me);
  }

  protected keep(): void {
    const { game, hunter } = this;
    const w = game.world;
    this.bots.planner.tick();
    Object.assign(w, { belly: 30, engine: 0, sailing: 0, killerWait: this.hunt === 'away' ? 600 : 0 });
    const down = hunter.limp > 0 || hunter.stun > 1;
    this.fell = down && !this.lay;
    this.lay = down;
    // The shot costs him more than a fall: six seconds.
    if (down) this.rests = this.now + STEADY + (hunter.stun > 1 ? 2 : 0);
    if (hunter.status !== 'up') hunter.status = 'up';
    for (const p of w.players) {
      if (p.status === 'down') p.bleed = 30;
      if ((p.status === 'down' || p.status === 'ghost') && !this.mayLie(p)) Object.assign(p, { status: 'up', hp: 3, bleed: 0, safe: 3, hold: 0 });
    }
  }
  /** Is it part of the lesson that this one is down, or dead? */
  protected mayLie(_p: Player): boolean {
    return false;
  }

  // --- The killer -------------------------------------------------------------------------------------------------------

  private set(hunt: Crew['hunt']): void {
    this.hunt = hunt;
    this.sentAt = this.now;
  }
  /** Comes as near as `near` and waits there. */
  protected come(near: number, far = 12): void {
    if (this.hunt === 'away') this.arrive(this.front(far, 0));
    this.near = near;
    this.prey = this.me;
    this.set('come');
  }
  protected after(prey: Player): void {
    if (this.hunt === 'away') this.arrive(prey === this.me ? this.front(12, 0) : this.round(prey, 12, 0, Math.PI));
    this.prey = prey;
    this.set('after');
  }
  protected go(): void {
    if (this.hunt !== 'away' && this.hunt !== 'leave') this.set('leave');
  }
  private arrive(at: Spot): void {
    this.stand(this.hunter, at);
    this.hunter.aim = this.hunter.yaw = angleTo(at, this.me);
  }
  private away(): void {
    this.stand(this.hunter, { ...CAMP, y: ground(CAMP) });
    this.set('away');
  }

  private stalk(body: Body): void {
    const { hunter, hunt, prey } = this;
    const o = body.orders;
    if (hunt === 'away') return body.halt();
    if (hunt === 'leave') {
      Object.assign(o, { to: clear(-46, 10), stop: 1.5, run: true });
      if (body.arrived() || this.now - this.sentAt > 9) this.away();
      return;
    }
    const far = dist(prey, hunter);
    if (hunt === 'come') {
      // Until he can fall again he keeps his distance: hitting him now would do nothing.
      const near = this.now < this.rests ? Math.max(8, this.near) : this.near;
      if (near > 5 && far < near - 2) {
        const k = (near + 0.5) / Math.max(far, 0.1);
        Object.assign(o, { to: { x: prey.x + (hunter.x - prey.x) * k, z: prey.z + (hunter.z - prey.z) * k }, stop: 0.8 });
      } else Object.assign(o, { to: prey, stop: near, look: far < near + 0.4 ? angleTo(hunter, prey) : undefined });
      return;
    }
    Object.assign(o, { to: prey, stop: 1.3, run: !this.slow, look: far < 6 ? angleTo(hunter, prey) : undefined });
    if (hunter.cooldown <= 0 && hunter.windup <= 0 && prey.status === 'up' && prey.hiding < 0 && prey.limp <= 0 && far < 2.3) o.press.push('act');
  }

  // --- Signs --------------------------------------------------------------------------------------------------------------

  protected above(p: Player, picture: string, key: Sign['key'], reach: number, more: Partial<Sign> = {}): Sign {
    return { at: { x: p.x, y: p.y + (p.status === 'down' ? 1.1 : p.role === 'killer' ? 2.9 : 2.3), z: p.z }, picture, key, reach, ...more };
  }
  protected on(o: Spot, picture: string, badge?: string, more: Partial<Sign> = {}): Sign {
    return { at: { x: o.x, y: o.y + 0.9, z: o.z }, picture, key: 'KeyE', reach: 2.1, ...(badge && { badge }), ...more };
  }
  protected lying(kind: Item['kind']): Item | undefined {
    return this.game.world.items.find((i) => i.kind === kind && !i.fake && i.holder === ON_GROUND);
  }
  protected nut(): Sign | undefined {
    const i = this.lying('coconut');
    return i && this.on(i, 'take', 'coconut');
  }

  // --- Hands ----------------------------------------------------------------------------------------------------------------

  /** Always one coconut: in your pocket, or before your feet. */
  protected feed(): void {
    const { me } = this;
    const food = this.game.world.items.filter((i) => isFood(i) && !i.fake);
    if (me.food > 0 || me.limp > 0 || food.some((i) => i.holder === ON_GROUND && i.lost <= 0 && dist(i, me) < 12)) return;
    const i = food.find((o) => o.kind === 'coconut' && (o.holder === GONE || o.holder === ON_GROUND));
    if (i) this.place(i, this.front(4, 1.6));
  }
  protected more(kind: 'crate' | 'powderkeg'): number {
    const prop = { kind, x: this.yard.x, y: this.yard.y + 0.5, z: this.yard.z, q: UPRIGHT };
    this.game.physics.add(prop);
    return this.game.world.props.push(prop) - 1;
  }
  protected bring(prop: number, at: Spot): void {
    this.game.physics.lie(prop, at.x, at.y + 0.5, at.z);
    Object.assign(this.game.world.props[prop], { x: at.x, y: at.y + 0.5, z: at.z });
  }
  /** Open ground before your eyes, `side` to the right of the middle, with nothing in between. */
  protected front(far: number, side: number): Spot {
    return this.round(this.me, far, side, 0);
  }
  /** Which way there is most room before you, and none in the back of the camera. */
  private widest(at: Spot): number {
    let [best, most] = [0, -1];
    for (let k = 0; k < 24; k++) {
      const yaw = k * 0.2618;
      const free = (turn: number, d: number) => {
        const to = { x: at.x + Math.sin(yaw + turn) * d, z: at.z + Math.cos(yaw + turn) * d };
        return safe(to) && clearLine(at, to) ? 1 : 0;
      };
      let n = free(Math.PI, 3.5) * 6;
      for (let d = 3; d < 15; d += 1.5) for (const turn of [-0.45, -0.2, 0, 0.2, 0.45]) n += free(turn, d);
      if (n > most) [best, most] = [yaw, n];
    }
    return best;
  }
  protected round(p: Player, far: number, side: number, from: number): Spot {
    for (const d of [far, far * 0.75, far * 1.3, far * 1.7]) {
      for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, Math.PI]) {
        const a = p.aim + from + turn - Math.atan2(side, d);
        const at = { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d };
        if (safe(at) && clearLine(p, at)) return { ...at, y: ground(at) };
      }
    }
    return this.yard;
  }
  protected stand(p: Player, at: Spot): void {
    Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, hiding: -1, grounded: true, pose: Pose.stand, poseTime: 0 });
  }
  protected put(item: Item, holder: number): void {
    this.game.physics.takeItem(item.id);
    Object.assign(item, { holder, hot: 0, lost: 0 });
  }
  protected place(item: Item, at: Spot): void {
    Object.assign(item, { holder: ON_GROUND, hot: 0, lost: 0, x: at.x, y: at.y + 0.1, z: at.z });
    this.game.physics.placeItem(item.id, item.x, item.y, item.z);
  }
}

export const ground = (p: Vec2) => floorAt(p.x, p.z, landHeight(p.x, p.z) + 0.5, 0.3).y;
/** Open, dry, and not so close to a hiding place that E could mean two things. */
const safe = (p: Vec2) => open(p) && landHeight(p.x, p.z) > 0.35 && HIDING_SPOTS.every((h) => dist(h, p) > 2.6);

/** Clear ground near a point, measured from the foot of the pier: `out` to sea, `side` across. */
export function clear(out: number, side: number): Spot {
  const at = pierPoint(out, side);
  for (let r = 0; r < 14; r += 0.6) {
    for (let k = 0; k < 12; k++) {
      const p = { x: at.x + Math.sin(k * 0.524) * r, z: at.z + Math.cos(k * 0.524) * r };
      if (safe(p)) return { ...p, y: ground(p) };
      if (!r) break;
    }
  }
  return { ...at, y: ground(at) };
}
