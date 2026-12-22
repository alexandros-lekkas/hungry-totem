/**
 * A stand-in for a decent person playing the killer, for tools/hunter-bench.mjs. It has human eyes (a cone, a delay, misses what
 * stands in the mist), walks like the bots, and knows only what is on a killer's screen: people in view, marks, and hearts heard.
 */
import type { Game, GameEvent, Input, Player } from '../src/sim/game';
import type { Bots } from '../src/sim/bots';
import { BOAT, PLACES, clearLine, dist } from '../src/sim/island';
import { Body, angleTo } from '../src/sim/botbody';
import { angleBetween } from '../src/sim/move';

/** From src/sim/prowl.ts, where there is one. */
export interface Ears {
  carries(w: Game['world'], q: Player): number;
  Scent?: new () => { who: number; left: number; step(w: Game['world'], k: Player, dt: number): void };
}

export class PersonKiller {
  readonly body: Body;
  private target = -1;
  private seen = -99;
  private last?: { x: number; z: number };
  private aimFor?: { x: number; z: number; until: number };
  private quiet = 0;
  private nextQuiet = 6;
  private been = new Map<unknown, number>();
  private clickAt = 0;
  private tick = 0;
  private scent?: { who: number; left: number; step(w: Game['world'], k: Player, dt: number): void };
  private off = { x: 0, z: 0 };

  constructor(private game: Game, bots: Bots, private p: Player, private rng: () => number, private ears?: Ears) {
    this.body = new Body(game, bots.planner, rng, p, 0.9);
  }

  hear(e: GameEvent): void {
    if (e.type !== 'ping' || this.target >= 0) return;
    const d = dist(e, this.p);
    if (e.why === 'boo' || d > (e.why === 'boat' ? 200 : 110)) return;
    this.aimFor = { x: e.x, z: e.z, until: this.game.world.time + 25 };
  }

  think(): Input {
    const { p, game, body, rng } = this;
    const w = game.world;
    const o = body.orders;
    if (this.ears?.Scent && w.killerWait <= 0) {
      this.scent ??= new this.ears.Scent();
      this.scent.step(w, p, 1 / 60);
    }
    if (this.tick++ % 15 === 0) this.decide();
    const input = body.drive();
    // Tap, tap, tap: only a person who sees no use in it stops.
    if (p.limp > 0) input.jump = Math.floor(w.time * 8) % 2 === 0;
    const q = w.players[this.target];
    if (q && w.time - this.seen < 0.4) {
      const off = Math.abs(angleBetween(p.aim, angleTo(p, q)));
      const d = dist(p, q);
      if (d < 2.6 && off < 0.5 && p.cooldown <= 0 && w.time > this.clickAt) {
        // A hand is late, and some blows come too early or too far to the side.
        input.act = true;
        this.clickAt = w.time + 0.2 + rng() * 0.25;
      } else if (d < 3.6 && p.cooldown <= 0 && rng() < 0.004) input.act = true;
      else if (w.killerLook === 'fisherman' && d > 4 && d < 11 && off < 0.12 && p.trick <= 0 && rng() < 0.03) input.feed = true;
    }
    if (w.killerLook !== 'fisherman' && p.trick <= 0 && (this.target >= 0 || dist(p, BOAT) < 30) && rng() < 0.004) input.feed = true;
    void o;
    return input;
  }

  private decide(): void {
    const { p, game, body, rng } = this;
    const w = game.world;
    const now = w.time;
    const o = body.orders;
    o.look = undefined;
    o.use = false;
    let best = 99;
    for (const q of w.players) {
      if (q === p || q.status !== 'up' || q.hiding >= 0) continue;
      const d = dist(p, q);
      const mine = q.id === this.target && now - this.seen < 1;
      if (d > (q.lantern ? 28 : 15) || Math.abs(angleBetween(p.aim, angleTo(p, q))) > 0.75 || !clearLine(p, q)) continue;
      if (!mine && rng() > (d < 8 ? 0.7 : d < 16 ? 0.25 : 0.12)) continue;
      const score = d - (mine ? 5 : 0) + (3 - q.hp) * -1;
      if (score < best) { best = score; this.target = q.id; this.seen = now; this.last = { x: q.x, z: q.z }; }
    }
    if (this.target >= 0) {
      const q = w.players[this.target];
      const lost = now - this.seen;
      // Still heard, though not seen: about there, an eighth of the way off.
      const heard = lost >= 0.6 && this.scent?.who === q.id && this.scent.left > 0;
      if (q.status === 'up' && (lost < 5 || heard)) {
        if (heard) {
          if (Math.floor(now) !== Math.floor(now - 0.25)) { const a = rng() * 6.283; this.off = { x: Math.cos(a), z: Math.sin(a) }; }
          const off = dist(p, q) * 0.12;
          Object.assign(o, { to: { x: q.x + this.off.x * off, z: q.z + this.off.z * off }, stop: 1.2, run: p.stamina > 25, look: undefined });
          return;
        }
        if (lost < 0.3) Object.assign(o, { to: { x: q.x + q.vx * 0.25, z: q.z + q.vz * 0.25 }, stop: 1.2, run: true, look: dist(p, q) < 9 ? angleTo(p, q) : undefined });
        else { o.to = this.last; if (body.arrived()) o.look = p.aim + 0.9; }
        return;
      }
      this.target = -1;
      this.aimFor = undefined;
      this.nextQuiet = now;
    }
    // Stands still and listens now and then.
    if (this.ears && now > this.nextQuiet && this.quiet <= 0) this.quiet = 7;
    if (this.quiet > 0) {
      body.halt();
      if (--this.quiet > 1) return;
      this.quiet = 0;
      this.nextQuiet = now + 9;
      const heard = w.players.map((q) => ({ q, far: this.ears!.carries(w, q), d: dist(p, q) })).filter(({ q, far, d }) => q !== p && d < far).sort((a, b) => a.d / a.far - b.d / b.far)[0];
      if (heard) {
        const off = heard.d * 0.12;
        const a = rng() * 6.283;
        this.aimFor = { x: heard.q.x + Math.cos(a) * off, z: heard.q.z + Math.sin(a) * off, until: now + 14 };
      }
      return;
    }
    if (this.aimFor && (now > this.aimFor.until || dist(p, this.aimFor) < 4)) this.aimFor = undefined;
    if (this.aimFor) return void Object.assign(o, { to: this.aimFor, stop: 3, run: p.stamina > 30 });
    // Nothing to go by: from place to place, and to the boat when it is nearly ready.
    if (o.to && !body.arrived() && !body.lost && dist(p, o.to) > 5) return;
    body.lost = false;
    const next = PLACES.filter((q) => now - (this.been.get(q) ?? -999) > 90).sort((a, b) => dist(a, p) - dist(b, p))[Math.floor(rng() * 3)] ?? PLACES[0];
    this.been.set(next, now);
    Object.assign(o, { to: { x: next.x, z: next.z }, stop: 5, run: false });
  }
}
