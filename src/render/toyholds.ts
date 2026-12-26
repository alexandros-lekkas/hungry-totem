/** Where the fist goes for each small thing out of the pocket: every kind says it once (toyhand.ts puts it there). */
import type { Player } from '../sim/game';
import type { V } from './sculpt';

export interface Hold {
  /** The fist on their own body: out to its side, up from the neck, ahead. It may move: `t` is the clock, `since` how long it has been switched on. */
  hand: V | ((p: Player, t: number, since: number) => V);
  /** How far the elbow stands out. */
  elbow?: number;
  /** The fist through your own eyes: out, up, ahead. */
  own: V | ((p: Player, t: number, since: number) => V);
  /** Which point of the model is in the fist, and how the model is turned against the body. */
  grip: V;
  turn?: V | ((p: Player, t: number, since: number) => V);
  size: number;
  /** Through your own eyes, where a hand is near and looks large. */
  ownSize?: number;
  /** It dangles from the fist, so it need not grow with it. */
  hangs?: boolean;
  /** Another turn through your own eyes. */
  ownTurn?: V | ((p: Player, t: number, since: number) => V);
  /** It is thrown, so the arm swings when it leaves. */
  throws?: boolean;
}

/** One line a kind. */
export const HOLDS: Record<string, Hold> = {};
export const holds = (kind: string, how: Hold): void => { HOLDS[kind] = how; };
