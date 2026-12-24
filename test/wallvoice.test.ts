/** In the locked house one sees and the other acts, with a wall between them: what is said there has to be understood. */
import { expect, it } from 'vitest';
import { LOCKS, buildIsland, clearLine, sizeFor, withLock } from '../src/sim/island';
import { BOARD, PROJECTOR, fromHouse } from '../src/sim/vaulthouse';
import { placed, wallBetween } from '../src/voice';

it('a voice from the projector reaches the board with its consonants, the same from every spot, and gets out of the house as before', () => {
  let rooms = 0;
  for (const map of [3, 7, 21, 22, 23, 24]) {
    buildIsland(withLock(map, 'slides'), sizeFor(5));
    const l = LOCKS[0];
    if (!l.dressed) continue;
    rooms++;
    const at = (frame: { x: number; z: number; turn: number }, x: number, z: number) => ({ ...fromHouse(frame, x, z), y: l.y, status: 'up' as const, aim: 0 });
    for (const side of [-0.6, 0, 0.6]) for (const back of [0.9, 1.3, 1.7]) {
      const [crank, board] = [at(l.lamp, PROJECTOR.x + side, PROJECTOR.z + back), at(l.works, BOARD.x + side, BOARD.z + back)];
      for (const [ear, from] of [[board, crank], [crank, board]]) {
        const heard = placed(ear, from, wallBetween(ear, from));
        // A telephone ends at 3400. And it is still a wall.
        expect(heard.tune).toBeGreaterThan(3400);
        expect(heard.gain).toBeGreaterThan(0.45);
        expect(heard.tune).toBeLessThan(placed(ear, from).tune);
      }
      expect(wallBetween(board, at(l.works, BOARD.x + 0.5, BOARD.z + 1))).toBe(0);
      for (const out of [[0, 9], [0, -9], [9, 0], [-9, 0]].map(([x, z]) => at(l, x, z))) expect(wallBetween(out, crank)).toBe(clearLine(out, crank) ? 0 : 1);
    }
  }
  expect(rooms).toBeGreaterThan(0);
});
