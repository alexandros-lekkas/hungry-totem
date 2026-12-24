/** Bodies are afraid of a killer they can see, and never point at one who hides. */
import { beforeAll, expect, it } from 'vitest';
import { moodOf } from '../src/render/motion';
import { HIMSELF, SUNK, UNSEEN, asSeen } from '../src/sim/gimmick';
import { physicsReady } from '../src/sim/physics';
import { meadow, started } from './play';
beforeAll(() => physicsReady);
function scene() {
  const { world } = started(5);
  const at = meadow();
  world.players.forEach((p, i) => Object.assign(p, { x: at.x + i * 0.8, z: at.z, vx: 0, vz: 0, aim: -Math.PI / 2, yaw: -Math.PI / 2, status: 'up', hp: 3, hiding: -1, limp: 0, stun: 0, carry: -1, hold: 0, emote: 0 }));
  const [killer, ...crew] = world.players;
  Object.assign(killer, { x: at.x + 60, y: crew[0].y });
  world.killerWait = 0;
  return { world, killer, crew };
}
type Scene = ReturnType<typeof scene>;
const comes = (guise = HIMSELF) => ({ killer, crew }: Scene, t: number) => { if (t > 1) Object.assign(killer, { x: crew[0].x - 5, z: crew[0].z, guise }); };
it('lets nobody be afraid of a killer who is under water or in the leaves', () => {
  for (const eyes of [1, 0]) for (const guise of [HIMSELF, SUNK, UNSEEN]) {
    const s = scene();
    comes(guise)(s, 2);
    const seen = asSeen(s.world, eyes).eyes;
    const mood = moodOf(seen, seen.players[1], false);
    expect(mood.scared > 0, `${guise} seen by ${eyes}`).toBe(guise === HIMSELF);
    if (guise !== HIMSELF) expect(mood.look).not.toBe(seen.players[0]);
  }
});

