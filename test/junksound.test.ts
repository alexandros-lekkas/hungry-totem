/** What the Junkman is heard to do: his two feet, how he folds up and comes out, and that nothing but the rattle tells where he lies. */
import { expect, it } from 'vitest';
import { Sound, wanted } from '../src/audio';
import { BANK, only, order } from '../src/audio/bank';
import { Foley } from '../src/audio/foley';
import type { Mixer } from '../src/audio/mixer';
import { Score } from '../src/audio/score';
import { POSED, asSeen } from '../src/sim/gimmick';
import type { SoundName } from '../src/sim/game';
import { HIDING_SPOTS } from '../src/sim/island';
import { meadow, started } from './play';

type Heard = { name: string; gain: number; at?: { x: number; z: number }; far?: number; t: number };
function night(where: () => { x: number; z: number; y?: number } = meadow) {
  const { world } = started(3, 3);
  const place = where();
  Object.assign(world, { phase: 'play', killerWait: 0, killerLook: 'junkman', items: [], props: [], bloodMoon: false });
  const he = world.players.find((p) => p.role === 'killer')!;
  const [you, far] = world.players.filter((p) => p !== he);
  Object.assign(he, place, { status: 'up', pose: 0, hiding: -1, speed: 0, grounded: true, windup: 0, limp: 0, stun: 0, carry: -1, grip: -1, guise: -1, vy: 0 });
  Object.assign(you, he, { id: you.id, role: 'survivor', x: he.x + 4 });
  Object.assign(far, { x: he.x + 60, z: he.z, role: 'survivor' });
  const heard: Heard[] = [];
  const mix = {
    now: 10, live: true, light: false, indoors: 0, ear: { x: you.x, y: you.y, z: you.z, yaw: 0 }, duck: () => undefined, hush: () => undefined,
    play: (name: string, o: { gain?: number; far?: number; at?: { x: number; z: number } } = {}) => { heard.push({ name, gain: o.gain ?? 1, at: o.at && { x: o.at.x, z: o.at.z }, far: o.far, t: mix.now }); return { name, over: false, stop: () => { heard.push({ name: `stop ${name}`, gain: 0, t: mix.now }); } }; },
  };
  const foley = new Foley(mix as unknown as Mixer);
  const ears = (me = you.id) => asSeen(world, me).ears;
  const look = (seconds: number, me = you.id, each?: (t: number) => void) => { for (let t = 0; t < seconds; t += 1 / 60) { each?.(t); mix.now += 1 / 60; foley.update(1 / 60, ears(me), me); } };
  const sound: Sound = Object.assign(Object.create(Sound.prototype), { mix, foley, me: you.id });
  const says = (name: SoundName, me = you.id) => { Object.assign(sound, { world: ears(me), me }); sound.play(name, { x: he.x, z: he.z }); };
  const names = () => heard.splice(0).map((h) => h.name);
  return { world, he, you, far, heard, foley, mix, look, says, names, ears };
}

it('has all his sounds, made only when he is out', () => {
  const { world, you } = night();
  const his = Object.keys(BANK).filter((n) => only(n) === 'junkman');
  for (const n of ['idle', 'wind', 'hit', 'miss', 'own', 'song', 'boot-pail', 'boot-can', 'scrap-fold', 'scrap-rise', 'scrap-burst', 'say-wave', 'say-la']) expect(his).toContain(`${n}-junkman`);
  expect(his.filter((n) => n.startsWith('iron-')).length).toBe(3);
  expect(order(99).some(([n]) => his.includes(n))).toBe(false);
  expect(wanted(world, you)).toContain('junkman');
});

it('walks on a pail and a boot, as he is drawn, and the can bangs only when he runs', () => {
  for (const [pace, cans] of [[2.4, false], [6.4, true]] as const) {
    const { he, foley, look, heard } = night();
    // The drawn feet: a round of two steps, the pail down as it begins.
    const feet = { cycle: 0.95, steps: 0 };
    foley.arms = [0, 1, 2].map((i) => (i === he.id ? feet : { cycle: 0, steps: 0 }));
    const down: string[] = [];
    look(6, undefined, () => {
      const was = feet.cycle;
      feet.cycle = (was + pace / 60 / 3) % 1;
      if (feet.cycle < was) { feet.steps++; down.push('pail'); } else if (was < 0.5 && feet.cycle >= 0.5) { feet.steps++; down.push('boot'); }
      he.x += pace / 60;
    });
    const steps = heard.filter((h) => /^boot-(?!can)/.test(h.name));
    const pails = heard.filter((h) => h.name === 'boot-pail-junkman').length;
    expect(Math.abs(pails - down.filter((d) => d === 'pail').length)).toBeLessThan(2);
    expect(pails).toBeGreaterThan(2);
    // Under the pail the ground is hardly heard, under the boot it is.
    const boots = steps.filter((h) => h.name !== 'boot-pail-junkman');
    const under = boots.filter((b) => heard.some((h) => h.name === 'boot-pail-junkman' && h.t === b.t));
    const alone = boots.filter((b) => !under.includes(b));
    expect(Math.max(...under.map((b) => b.gain))).toBeLessThan(Math.min(...alone.map((b) => b.gain)));
    expect(heard.some((h) => h.name === 'boot-can-junkman')).toBe(cans);
  }
});

it('folds up with one short sound, then nothing but the rattle, and gets up or bursts out', () => {
  const { world, he, look, says, names, heard } = night();
  look(1); names();
  // The rules call it `hide`, like looking into a bush.
  says('hide');
  he.guise = POSED + 1;
  look(1);
  expect(heard[0].at).toEqual({ x: he.x, z: he.z });
  expect(names()).toEqual(['scrap-fold-junkman']);
  look(12);
  expect(names()).toEqual([]);
  says('rattle'); says('rattle');
  // From close by, and no further.
  expect(heard.map((h) => h.far)).toEqual([20, 20]);
  expect(names()).toEqual(['rattle', 'rattle']);
  he.guise = -1;
  look(0.1);
  expect(names()).toEqual(['scrap-rise-junkman']);
  he.guise = POSED;
  look(1); names();
  // A leap: off the ground, and the arm goes back a moment later.
  Object.assign(he, { guise: -1, grounded: false, vy: 4 });
  look(0.2);
  expect(names()).toEqual(['scrap-burst-junkman']);
  he.windup = 0.3;
  look(0.05);
  expect(names()).toEqual(['wind-junkman']);
  // By the hand he does not leave the ground.
  Object.assign(he, { windup: 0, grounded: true, vy: 0, guise: POSED });
  look(3); names();
  he.swings++;
  he.guise = -1;
  look(0.05);
  expect(names()).toEqual(['scrap-burst-junkman']);
  // Kicked over he only falls apart.
  he.guise = POSED;
  look(1); names();
  Object.assign(he, { guise: -1, limp: 2, grounded: false });
  look(0.05);
  expect(names()).toContain('scrap-rise-junkman');
  // Folded up when it is over: everybody sees him, and nothing bursts.
  Object.assign(he, { limp: 0, grounded: true, guise: POSED });
  look(1); names();
  world.phase = 'over';
  look(0.1);
  expect(names().filter((n) => n.startsWith('scrap-'))).toEqual([]);
});

it('still tears a bush open, but not when he folds up beside one', () => {
  const { he, look, says, names } = night(() => { const bush = HIDING_SPOTS.find((h) => h.kind === 'bush')!; return { x: bush.x + 1, z: bush.z, y: bush.y }; });
  look(0.5); names();
  says('hide'); look(0.3);
  expect(names()).toContain('tear');
  look(3); names();
  says('hide'); he.guise = POSED; look(0.3);
  expect(names()).toEqual(['scrap-fold-junkman']);
});

it('is silent as a thing for the dead as well, and tells himself every time he rattles', () => {
  const { he, far, look, says, names } = night();
  far.status = 'ghost';
  look(0.2, far.id); names();
  he.guise = POSED;
  look(8, far.id);
  expect(names()).toEqual(['scrap-fold-junkman']);
  he.guise = -1; look(0.5, he.id); he.guise = POSED; look(0.5, he.id); names();
  for (let i = 0; i < 4; i++) says('rattle', he.id);
  expect(names().length).toBe(4);
});

it('breaks off his song when he folds up', () => {
  const { he, you, mix, names, ears } = night();
  // Without the band, which needs a sound card.
  const score: Score = Object.assign(Object.create(Score.prototype), { mix, band: { mood: {}, lean: () => undefined, update: () => undefined }, heart: { run: () => undefined }, danger: 0, omen: 0, hot: 0, songIn: 4, take: 0, farther: 99, scareIn: 0, fitted: 0, talk: false });
  const tick = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) { mix.now += 1 / 60; const w = ears(); score.update(1 / 60, w, w.players[you.id]); } };
  you.x = he.x + 40;
  tick(30);
  expect(names()).toContain('song-junkman');
  he.guise = POSED;
  tick(0.1);
  expect(names()).toContain('stop song-junkman');
  tick(30);
  expect(names().filter((n) => n.startsWith('song'))).toEqual([]);
});
