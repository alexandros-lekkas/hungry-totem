import { beforeEach, describe, expect, it } from 'vitest';
import { Sound } from '../src/audio';
import { Foley } from '../src/audio/foley';
import type { Mixer } from '../src/audio/mixer';
import { TICK, type SoundName, type World } from '../src/sim/game';
import { Gimmick, UNSEEN, lush } from '../src/sim/gimmick';
import { BOAT, HIDING_SPOTS } from '../src/sim/island';
import { meadow, sameLuck, started } from './play';

beforeEach(sameLuck);

/** A sound card that writes down what it is asked for. */
function ears(world: World, me: number) {
  const played: { name: string; o: { gain?: number } }[] = [];
  const hushed: string[] = [];
  const mix = {
    now: 100, live: true, light: false, indoors: 0, ear: { ...world.players[me], yaw: 0 }, duck: () => undefined, hush: (which: RegExp) => { hushed.push(which.source); },
    play: (name: string, o = {}) => { played.push({ name, o }); return { name, over: false, stop: () => undefined, fade: () => undefined }; },
  };
  const foley = new Foley(mix as unknown as Mixer);
  const sound: Sound = Object.assign(Object.create(Sound.prototype), { world, me, mix, foley, stings: [], carried: [], robbedAt: -9, aboard: 0, cranked: -9, pulls: 0, status: 'up', roseAt: -9, score: { danger: 0, band: { sting: () => undefined } } });
  const names = () => played.splice(0).map((p) => p.name);
  return { sound, foley, played, names, hushed };
}
const event = (name: SoundName, at: { x: number; z: number }) => ({ type: 'sound' as const, name, x: at.x, z: at.z });

describe('a sound says what happened', () => {
  it('lets the motor cough when the boat is stopped, and people when people do', () => {
    const { world } = started(3, 3);
    const { sound, names } = ears(world, 1);
    sound.hear(event('cough', BOAT));
    expect(names()).toEqual(['stall']);
    sound.hear(event('cough', world.players[2]));
    expect(names()).toEqual(['cough']);
  }, 30_000);

  it('keeps the jaws of a snare for somebody who is caught', () => {
    const { world } = started(3, 3);
    Object.assign(world, { phase: 'play', killerWait: 0, items: [], props: [] });
    const [he, you, friend] = world.players;
    const open = meadow();
    Object.assign(he, { x: open.x + 60, z: open.z });
    for (const p of [you, friend]) Object.assign(p, open, { limp: 0, stun: 0, hiding: -1, grounded: true, speed: 0, vy: 0 });
    friend.x += 3;
    const { sound, foley, names } = ears(world, 1);
    const wait = (seconds: number) => { for (let t = 0; t < seconds; t += TICK) { friend.snared = Math.max(0, friend.snared - TICK); foley.update(TICK, world, 1); } };
    wait(0.5);
    names();
    // Undone by hand.
    sound.hear(event('snap', friend));
    wait(0.5);
    expect(names().filter((n) => n === 'snap')).toEqual([]);
    // Caught: once, and not again for as long as it lasts. Then the chain, only when it is pulled.
    friend.snared = 3;
    sound.hear(event('snap', friend));
    wait(1);
    const caught = names();
    expect(caught.filter((n) => n === 'snap').length).toBe(1);
    expect(caught).not.toContain('chain');
    friend.snared -= 0.3;
    wait(0.1);
    expect(names().filter((n) => n === 'chain').length).toBe(1);
  }, 30_000);

  it('tears no bush open when the Hermit only settles beside it', () => {
    const { world } = started(3, 3);
    Object.assign(world, { phase: 'play', killerWait: 0, killerLook: 'hermit', items: [], props: [] });
    const [he, ...rest] = world.players;
    // Right beside a hiding place, among leaves thick enough to be gone in.
    const at = HIDING_SPOTS.filter((h) => h.kind === 'bush').flatMap((h) => [0, 1, 2, 3, 4, 5].map((a) => ({ x: h.x + 1.4 * Math.sin(a), z: h.z + 1.4 * Math.cos(a), y: h.y }))).find((p) => lush(p))!;
    Object.assign(he, at, { status: 'up', pose: 0, hiding: -1, speed: 0, grounded: true, windup: 0, limp: 0, stun: 0, carry: -1, grip: -1 });
    for (const p of rest) Object.assign(p, { x: at.x + 40, z: at.z, lantern: false });
    const ways = new Gimmick();
    let settles: SoundName | undefined;
    for (let t = 0; t < 10 && !settles; t += TICK) settles = ways.step(world, he, TICK);
    expect(he.guise).toBe(UNSEEN);
    const { sound, names } = ears(world, 1);
    sound.hear(event(settles!, he));
    expect(names()).toEqual(['hide-bush']);
    // Looking into it still does.
    sound.hear(event('hide', he));
    expect(names()).toContain('tear');
  }, 30_000);

  it('hears the boar run into a rock, and a blow when it hits somebody', () => {
    const { world } = started(3, 3);
    const you = world.players[1];
    Object.assign(world, { phase: 'play', items: [], props: [], twist: { name: 'beast', mode: 'run' } });
    const { sound, foley, names } = ears(world, 1);
    sound.hear(event('hit', { x: you.x + 6, z: you.z }));
    expect(names()).toEqual(['beast-crash']);
    sound.hear(event('hit', world.players[2]));
    expect(names()).toEqual(['thwack']);
    // His own blow on its hide is a blow, although nobody stands where it lands.
    Object.assign(world.players[0], { x: you.x + 6, z: you.z + 2.4 });
    Object.defineProperty(foley, 'blow', { value: true });
    sound.hear(event('hit', { x: you.x + 6, z: you.z }));
    expect(names()).not.toContain('beast-crash');
  }, 30_000);

  it('does not say twice that somebody is back, or that he is awake', () => {
    const { world } = started(3, 3);
    const { sound, names, hushed } = ears(world, 1);
    Object.assign(world.players[2], { x: world.players[1].x + 20 });
    sound.hear(event('rise', world.players[2]));
    expect(names()).toEqual(['rise']);
    expect(hushed).toContain('^revive$');
    sound.hear({ type: 'news', text: 'The Hermit is awake' });
    expect(names()).toEqual([]);
    sound.hear({ type: 'news', text: 'The boat is leaving' });
    expect(names()).toEqual(['news']);
  }, 30_000);
});
