/**
 * The home screen as one picture: where everybody stands, where the camera is, what is lit. stage.ts draws it, and
 * `node tools/still.mjs` photographs its first moment for the seconds before the 3D is there. Both are cut to the
 * window in the same way (`object-fit: cover` in screens.css), so the photograph simply begins to move.
 * After any change here, or to a body, the totem, the light or the sky: run tools/still.mjs again.
 */
import type { Emote } from '../sim/emotes';

export type At = [x: number, z: number];
type Spot = [x: number, y: number, z: number];
export interface Friend { at: At; face: number; look?: Spot; habit?: 'warm' | 'talk' | 'afraid' | 'cheer'; emote?: (typeof Emote)[keyof typeof Emote] }
export interface Lamp { at: Spot; power: number; color: 'warm' | 'deep' | 'cold' }
export interface Home {
  /** Size of the whole picture. A window sees part of it: `x` and `y` say which, from 0 to 1, like object-position. */
  wide: number;
  high: number;
  x: number;
  y: number;
  from: Spot;
  to: Spot;
  /** Upright, in degrees, for the whole picture. */
  fov: number;
  /** Where the moon stands: from the middle of the camp, to the right and up, in degrees. */
  moon: [right: number, up: number];
  stone: { at: Spot; size: number; tilt: number; turn: number };
  /** He stands out there in the mist, half behind the leaves. */
  killer: { at: At; face: number };
  /** You first. */
  people: Friend[];
}

/** Turned so that the moon stands beside the head of the stone. */
export const TURN = 0.56;
const ember: Spot = [0, 0.8, 0];
const SIT = 7;
export const WIDE: Home = {
  wide: 2200, high: 1000, x: 0.47, y: 0.8, from: [-0.5, 0.8, 7.2], to: [-0.5, 2.6, -0.6], fov: 46, moon: [-3.5, 24.8],
  stone: { at: [4.1, -0.7, -9], size: 7.6, tilt: 0.22, turn: -0.38 }, killer: { at: [-3.95, -7], face: 0.35 },
  people: [
    { at: [-1, 0.5], face: 0.5, look: [0.2, 1.4, 5] },
    { at: [0.95, -0.85], face: -0.55, look: ember, habit: 'warm' },
    { at: [2.3, 0.25], face: -0.75, look: ember, emote: SIT },
    { at: [1.95, -1.4], face: -0.4, look: [-3.8, 1.7, -3] },
  ],
};
export const TALL: Home = {
  wide: 1080, high: 2340, x: 0.5, y: 0.6, from: [0, 1.15, 7.7], to: [0, 0.18, 0], fov: 76, moon: [-13, 14.5],
  stone: { at: [1.3, -0.9, -6.8], size: 6.8, tilt: 0.24, turn: -0.14 }, killer: { at: [-4, -7.4], face: 0.3 },
  people: [
    { at: [-1.25, 0.6], face: 0.45, look: [0.2, 1.4, 6] },
    { at: [-0.35, -1], face: 0.1, look: ember, habit: 'warm' },
    { at: [1.45, 0.3], face: -0.75, look: ember, emote: SIT },
    { at: [0.95, -1.3], face: -0.4, look: [-3.5, 1.7, -3] },
  ],
};
export const homeOf = (w: number, h: number): Home => (w / h <= 1.1 ? TALL : WIDE);

/** The same cut as `object-fit: cover`, as a lens and how far its middle moves, as stage.ts wants it. */
export function cut({ wide, high, x, y, fov }: Home, w: number, h: number): { fov: number; aside: number; up: number } {
  const scale = Math.max(w / wide, h / high);
  const [cw, ch] = [w / scale, h / scale];
  return {
    fov: (Math.atan(Math.tan((fov * Math.PI) / 360) * (ch / high)) * 360) / Math.PI,
    aside: ((wide - cw) * (0.5 - x)) / cw,
    up: ((high - ch) * (y - 0.5)) / ch,
  };
}
/** The same cut as parts of the whole picture: width, height, and where it begins from the left and from below. */
export function partOf({ wide, high, x, y }: Home, w: number, h: number): [number, number, number, number] {
  const scale = Math.max(w / wide, h / high);
  const [pw, ph] = [w / scale / wide, h / scale / high];
  return [pw, ph, (1 - pw) * x, (1 - ph) * (1 - y)];
}
