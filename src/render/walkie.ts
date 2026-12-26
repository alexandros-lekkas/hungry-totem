/** A walkie-talkie: on the belt, and at the mouth while somebody speaks into it, so that everybody sees who is on the air. */
import type { OnBelt } from './belt';
import { solid } from './things';
import { inFist } from './toyhand';
import { holds } from './toyholds';

holds('walkie', {
  // Its front to the lips, the aerial leaning away from any brim.
  hand: (_p, t) => [0.07, 0.02 + 0.004 * Math.sin(t * 5), 0.21],
  elbow: 0.8,
  own: [0.26, -0.27, 0.6],
  grip: [0, 0.1, 0],
  turn: (_p, t) => [-0.42 + 0.05 * Math.sin(t * 3.3), Math.PI, 0.1],
  size: 0.8, ownSize: 0.6,
});
export const WORN: OnBelt = {
  make: () => solid('walkie'),
  belt: 0.66,
  place(thing, person, p, _dt, time) {
    if ((p.carry < 0 && p.grip < 0) || person.first) return inFist('walkie', thing, person, p, time);
    // Both hands full: clamped between shoulder and cheek.
    person.cheek(thing, 0.7);
  },
};
