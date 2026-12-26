/** The Junkman starts the night as a part on his own screen only (src/doze.ts). */
import { beforeAll, expect, it } from 'vitest';
import { Doze } from '../src/doze';
import { packFrame } from '../src/net/wire';
import { Game, KILLER_WAIT, TICK, idleInput, type Input, type World } from '../src/sim/game';
import { asSeen, decoyOf, posing } from '../src/sim/gimmick';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started } from './play';

beforeAll(() => physicsReady);

const WEST = -Math.PI / 2;
/** He waits in a meadow, P1 `far` metres east of him, looking at him or away. */
function waits(far: number, looks = true) {
  const g = started(4);
  const w = g.world;
  Object.assign(w, { killerLook: 'junkman', killerWait: KILLER_WAIT });
  const at = meadow();
  w.players.forEach((p, i) => moveTo(p, at.x + (i === 0 ? 0 : i === 1 ? far : 60 + i * 3), at.z));
  g.events = [];
  return { g, w, k: w.players[0], a: w.players[1], yaw: looks ? WEST : -WEST };
}
/** So many seconds, his keys going through `doze` as on his page. */
function play(g: Game, doze: Doze | undefined, seconds: number, yaw: number, his: (t: number) => Partial<Input> = () => ({}), theirs: Partial<Input> = {}, each: () => void = () => undefined) {
  for (let t = 0; t < seconds; t += TICK) {
    for (const p of g.world.players) {
      const input: Input = { ...idleInput(yaw), ...(p.id === 0 ? his(t) : p.id === 1 ? theirs : {}) };
      if (p.id === 0) doze?.step(g.world, 0, input);
      g.drive(p, input);
    }
    g.step();
    each();
  }
}
const own = (doze: Doze, w: World) => posing(doze.see(w, 0).players[0]);

it('while he waits he lies there on his own screen, and everybody else gets the very same frames as without it', () => {
  const frames = (doze?: Doze) => {
    const { g, w, yaw } = waits(3);
    const sent: string[] = [];
    let lay = 0;
    let shown = 0;
    play(g, doze, KILLER_WAIT - 1, yaw, undefined, { tapUse: true }, () => {
      for (const id of [0, 1, 2, 3]) sent.push(JSON.stringify(packFrame(w, id)));
      if (doze && own(doze, w)) lay++;
      // His page alone draws the thing. The match knows of none, so it has no light and nobody can take it.
      if (doze && asSeen(doze.see(w, 0), 0).eyes.items.length > w.items.length) shown++;
      if (decoyOf(w)) throw new Error('a false part in the head start');
    });
    const { hp } = w.players[1];
    const snaps = g.events.filter((e) => e.type === 'sound' && e.name === 'snap').length;
    g.physics.free();
    return { sent, lay, shown, hp, snaps, ticks: sent.length / 4 };
  };
  const [plain, dozing] = [frames(), frames(new Doze())];
  expect(dozing.sent).toEqual(plain.sent);
  expect([dozing.lay, dozing.shown]).toEqual([dozing.ticks, dozing.ticks]);
  expect([dozing.hp, dozing.snaps]).toEqual([plain.hp, 0]);
});

it('awake he really is the part if nobody can see him, and otherwise he simply stands up', () => {
  for (const [far, looks, lies] of [[40, true, true], [6, false, true], [6, true, false]] as const) {
    const { g, w, k, yaw } = waits(far, looks);
    const doze = new Doze();
    play(g, doze, KILLER_WAIT + 0.5, yaw);
    expect(posing(k)).toBe(lies);
    expect(own(doze, w)).toBe(lies);
    // Once. Up again, he stays up.
    play(g, doze, 2, yaw, (t) => ({ mx: t < 1 ? 1 : 0 }));
    expect(own(doze, w)).toBe(false);
    g.physics.free();
  }
});

it('lies on without a gap between the key and the word of a host far off', () => {
  const { g, w, yaw } = waits(40);
  const doze = new Doze();
  play(g, doze, KILLER_WAIT - 0.5, yaw);
  let gaps = 0;
  play(g, doze, 1.5, yaw, undefined, {}, () => { gaps += Number(!own(doze, w)); });
  expect(gaps).toBe(0);
  g.physics.free();
});

it('walking ends it, and it does not come back', () => {
  const { g, w, k, yaw } = waits(40);
  const doze = new Doze();
  play(g, doze, 3, yaw);
  expect(own(doze, w)).toBe(true);
  play(g, doze, 0.5, yaw, () => ({ mx: 1 }));
  expect(own(doze, w)).toBe(false);
  play(g, doze, KILLER_WAIT, yaw);
  expect([own(doze, w), posing(k)]).toEqual([false, false]);
  g.physics.free();
});

it('goes on when somebody else hosts the match, and starts anew in the next one', () => {
  const { g, w, yaw } = waits(40);
  const doze = new Doze();
  play(g, doze, 5, yaw);
  // The page has a new session and a new world, of the same match.
  const heir = structuredClone(w);
  doze.step(heir, 0, idleInput(0));
  expect(own(doze, heir)).toBe(true);
  play(g, doze, 0.5, yaw, () => ({ mx: 1 }));
  const after = structuredClone(w);
  doze.step(after, 0, idleInput(0));
  expect(own(doze, after)).toBe(false);
  const next = { ...structuredClone(w), map: w.map + 1, time: 9 };
  doze.step(next, 0, idleInput(0));
  expect(own(doze, next)).toBe(true);
  g.physics.free();
});

it('is for him alone: not for the others, another killer, a lesson or a duel', () => {
  const { g, w } = waits(40);
  const lies = (world: World, me = 0) => { const doze = new Doze(); doze.step(world, me, idleInput(0)); return posing(doze.see(world, me).players[me]); };
  expect(lies(w)).toBe(true);
  expect(lies(w, 1)).toBe(false);
  for (const killerLook of ['fisherman', 'clown', 'hermit'] as const) expect(lies({ ...w, killerLook })).toBe(false);
  expect(lies({ ...w, lesson: {} as World['lesson'] })).toBe(false);
  g.physics.free();
});

it('whoever walks from the very first moment has seen himself lie there once, and so sees himself get up', () => {
  const { g, w, yaw } = waits(40);
  const doze = new Doze();
  const shown: boolean[] = [];
  play(g, doze, 0.2, yaw, () => ({ mx: 1 }), {}, () => { shown.push(own(doze, w)); });
  expect(shown[0]).toBe(true);
  expect(shown.slice(1)).not.toContain(true);
  g.physics.free();
});

it('whoever clicks as he wakes strikes as himself, not as a part: the page hears of the waking a moment late', () => {
  const { g, w, yaw } = waits(40);
  const doze = new Doze();
  play(g, doze, 5, yaw);
  const page = structuredClone(w);
  page.killerWait = 0.01;
  doze.step(page, 0, { ...idleInput(yaw), act: true });
  expect(own(doze, page)).toBe(true);
  page.killerWait = 0;
  page.players[0].windup = 0.28;
  doze.step(page, 0, idleInput(yaw));
  expect(own(doze, page)).toBe(false);
  g.physics.free();
});
