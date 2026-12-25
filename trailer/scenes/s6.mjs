import shot from './body/s6.mjs';
import { real } from '../tools/real.mjs';
/** Shot 6: the end of the pier is at 24, the stage's edge at -3.3; the boat lies 3.6 to the side of the pier's middle. */
export default real(shot, { who: { seller: 'd', me: 'me', hook: 'k' }, place: '{ ...at(27.3, 2.75), y: 0.3, yaw }', birds: false, green: { seller: -9 }, faces: [{ who: 'seller', side: -0.6 }, { who: 'me', side: 0.8, up: 0.5, power: 2 }],
  before: "crew.only(me, d, k); d.role = 'traitor'; parts(20); on(me, 15, 0); on(k, 12, 0); on(d, 4, 1.2);", after: 'const e6 = crew.each; crew.each = (s) => { e6(s); t.sim().weight.glow[d.id] = 2; };' });
