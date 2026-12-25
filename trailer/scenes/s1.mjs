import shot from './body/s1.mjs';
import { real } from '../tools/real.mjs';
/** Shot 1 on the pier of the island. The crate that stands where the hood runs goes to the other side, the barrel out of the boy's way; the lantern stays in the hand, as in the play that follows. */
export default real(shot, { who: { me: 'me', hook: 'k', med: 'd', mus: 'a' }, place: '{ ...at(0, 0), y: 0, yaw }', lit: ['me'], birds: false,
  faces: [{ who: 'me', side: -0.7, up: 0.35, near: 1.2 }, { who: 'med', side: -0.6, near: 0.5, up: 0.3, power: 2 }, { who: 'hook', side: 1.2, near: 0.6, up: 1, power: 3, color: '#7fa8ff', reach: 4 }],
  before: 'crew.only(me, a, d, k); parts(20); on(me, 6, 0); on(k, 3, 0); on(a, 1, 1.2); on(d, 1, -1.2);',
  after: "lay('crate', at(9, -1.1), 9, 1.3, 1.66); lay('keg', at(14, 1.1), 12.6, 1.4, 1.71);" });
