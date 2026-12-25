/** What makes bodies start (src/render/startle.ts): at the right moment, and without telling anybody a secret. */
import { beforeAll, expect, it } from 'vitest';
import { JOLTS, Startle, banged, type Jolt } from '../src/render/startle';
import { IN_BOAT, isPart, type World } from '../src/sim/game';
import { HIMSELF, SUNK, UNSEEN, asSeen } from '../src/sim/gimmick';
import { BOAT, landHeight } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { meadow, started } from './play';

beforeAll(() => physicsReady);

function scene() {
  const { world } = started(5);
  const at = meadow();
  world.players.forEach((p, i) => Object.assign(p, { x: at.x + i * 0.8, y: landHeight(at.x + i * 0.8, at.z), z: at.z, vx: 0, vz: 0, aim: -Math.PI / 2, yaw: -Math.PI / 2, status: 'up', hp: 3, hiding: -1, limp: 0, stun: 0, carry: -1, hold: 0, emote: 0 }));
  const [killer, ...crew] = world.players;
  Object.assign(killer, { x: at.x + 60, y: crew[0].y });
  world.killerWait = 0;
  return { world, killer, crew };
}
type Scene = ReturnType<typeof scene>;
/** What each of the crew does, as `eyes` sees it. */
function jolts(change: (s: Scene, t: number) => void, eyes = 1, secs = 3): string[] {
  const s = scene();
  const all = s.crew.map(() => new Startle());
  const list: string[] = [];
  for (let f = 0; f < secs * 30; f++) {
    change(s, f / 30);
    const seen = asSeen(s.world, eyes).eyes;
    s.crew.forEach((p, i) => { const j = all[i].update(seen.players[p.id], seen, 1 / 30); if (j) list.push(`${p.id} ${j}`); });
  }
  return list.sort();
}
const everybody = (what: Jolt) => [1, 2, 3, 4].map((i) => `${i} ${what}`);
const part = (w: World) => w.items.find(isPart)!;
const atBoat = (s: Scene) => s.crew.forEach((p, i) => Object.assign(p, { x: BOAT.x + 5 + i, z: BOAT.z }));
const comes = (guise = HIMSELF) => ({ killer, crew }: Scene, t: number) => { if (t > 1) Object.assign(killer, { x: crew[0].x - 5, z: crew[0].z, guise }); };

it('starts for each of the big moments, once', () => {
  expect(jolts(comes())).toEqual(everybody('jump'));
  expect(jolts(({ crew }, t) => { if (t > 1) crew[0].status = 'down'; })).toEqual(['2 no', '3 no', '4 no']);
  expect(jolts((s, t) => { atBoat(s); part(s.world).holder = t > 1 ? IN_BOAT : 2; })).toEqual(everybody('cheer'));
  expect(jolts((s, t) => { atBoat(s); part(s.world).holder = t > 1 ? 2 : IN_BOAT; })).toEqual(everybody('who'));
  let gone = false;
  expect(jolts(({ crew }, t) => { if (t > 1 && !gone) { gone = true; banged({ type: 'blast', x: crew[0].x - 9, y: 0, z: crew[0].z }); } })).toEqual(everybody('jump'));
});

it('does nothing far off, busy, or with him behind them', () => {
  expect(jolts(({ world }, t) => { part(world).holder = t > 1 ? IN_BOAT : 2; })).toEqual([]);
  expect(jolts((s, t) => { s.crew.forEach((p) => Object.assign(p, { hold: 1 })); comes()(s, t); })).toEqual([]);
  expect(jolts((s, t) => { s.crew.forEach((p) => Object.assign(p, { aim: Math.PI / 2 })); comes()(s, t); })).toEqual([]);
});

it('never tells who he is or where he hides', () => {
  for (const guise of [3, SUNK, UNSEEN]) for (const eyes of [0, 1]) expect(jolts(comes(guise), eyes), `${guise} seen by ${eyes}`).toEqual([]);
  // In a borrowed face he cheers and wonders like the others, or he would be the one who does not.
  const s = scene();
  atBoat(s);
  Object.assign(s.killer, { x: BOAT.x + 4, z: BOAT.z, guise: 3 });
  const him = new Startle();
  const did: Jolt[] = [];
  for (let f = 0; f < 90; f++) { part(s.world).holder = f > 30 ? IN_BOAT : 2; const w = asSeen(s.world, 1).eyes; const j = him.update(w.players[0], w, 1 / 30); if (j) did.push(j); }
  expect(did).toEqual(['cheer']);
});

it('is the same whoever the traitor is', () => {
  const play = (n: number) => jolts((s, t) => {
    s.crew.forEach((p, i) => (p.role = i === n ? 'traitor' : 'survivor'));
    atBoat(s);
    part(s.world).holder = t > 4 ? 1 : t > 1 ? IN_BOAT : 1;
    if (t > 8) s.crew[2].status = 'down';
  }, 2, 11);
  const plain = play(-1);
  expect(plain.length).toBeGreaterThan(8);
  for (let n = 0; n < 4; n++) expect(play(n)).toEqual(plain);
});

it('ends in time', () => {
  for (const j of Object.values(JOLTS)) expect(j.lasts).toBeLessThan(2);
});
