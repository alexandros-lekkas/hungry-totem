/**
 * A fed totem cannot take its eyes off its man. In somebody's arms the whole stone grinds round towards the killer, as
 * often as they turn away. It costs them both hands and a meal, and it says which way, never how far.
 * Drawn from what every browser has already, so nothing is sent for it.
 */
import type { World } from '../sim/game';
import { HIMSELF, masked } from '../sim/gimmick';

const { sin, cos, min, max, abs, sign, atan2, hypot } = Math;
/** Fed, as `moodOf` has it in story.ts. Hungry it cares for nothing but food. */
const FED = 62;
/** It is a stone: it lets go late, and stops for a while. */
const LETS_GO = 0.3;
const RESTS = 0.5;
const PACE = 3.2;
const wrap = (a: number) => atan2(sin(a), cos(a));

export class Stare {
  /** How far it has turned in the arms that hold it. */
  off = 0;
  /** From 0 to 1: how wide awake its eyes are. */
  keen = 0;
  goes = false;
  /** How far it still has to go. Its head goes first. */
  left?: number;
  /** It has just let go: stone on stone, to be heard once. Not at every step of somebody who runs in circles. */
  grinds = false;
  private hushed = 0;
  private still = 0;
  /** Where he was last seen as himself. */
  private spot?: { x: number; z: number };

  /** Which way it wants to look, in the world. It must not give a trick away: it never turns with a borrowed face. */
  private want(world: World, holder: number): number | undefined {
    const k = world.players.find((p) => p.role === 'killer');
    if (!k || world.phase !== 'play' || world.killerWait > 0) return void (this.spot = undefined);
    const plain = (k.guise ?? HIMSELF) === HIMSELF;
    const lost = k.status !== 'up' || k.under > 0 || (!plain && !masked(k));
    // Under water, among leaves or in the ground it loses him.
    if (lost) this.spot = undefined;
    else if (plain) this.spot = { x: k.x, z: k.z };
    const p = world.players[holder];
    if (!p || !this.spot || world.bloodMoon || world.belly < FED || (p === k && plain)) return undefined;
    const [x, z] = [this.spot.x - p.x, this.spot.z - p.z];
    return hypot(x, z) > 0.8 ? atan2(x, z) : undefined;
  }

  /** `facing` is the way the stone looked in the last picture. */
  step(world: World, holder: number, facing: number, dt: number): void {
    const want = this.want(world, holder);
    this.keen += ((want === undefined ? 0 : 1) - this.keen) * (1 - Math.exp(-2.5 * dt));
    if (!world.players[holder]) {
      Object.assign(this, { off: 0, goes: false, still: 0, left: undefined });
      return;
    }
    this.left = want === undefined ? undefined : wrap(want - facing);
    let left = this.left ?? wrap(-this.off);
    this.still += dt;
    this.hushed -= dt;
    if (!this.goes && this.still > RESTS && abs(left) > (want === undefined ? 0.02 : LETS_GO)) {
      Object.assign(this, { goes: true, still: 0 });
      if (this.hushed <= 0 && abs(left) > LETS_GO) Object.assign(this, { grinds: true, hushed: 3 });
    }
    if (!this.goes) return;
    const by = sign(left) * min(abs(left), dt * PACE * max(0, 0.35 + sin(this.still * 8.5)) / 1.35);
    this.off = wrap(this.off + by);
    left -= by;
    if (abs(left) < 0.02) Object.assign(this, { goes: false, still: 0 });
  }
}
