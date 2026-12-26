/** What nobody could guess is said: to the dead how they live again, and once each what a theft, green hands and his hunt mean. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IN_BOAT, TICK, type GameEvent } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { Story, deathJoke } from '../src/story';
import { madeUpPage } from './page';
import { meadow, moveTo, started } from './play';

const box = madeUpPage();
/** What this browser knows. The real one is read once, when the page opens. */
const known = vi.hoisted(() => new Set<string>());
const forget = () => known.clear();
vi.mock('../src/known', () => ({ knows: (what: string) => known.has(what), did: (what: string) => void known.add(what) }));
const { Hud } = await import('../src/hud');
beforeAll(() => physicsReady);
beforeEach(() => {
  for (const key of ['met', 'taught']) localStorage.removeItem(key);
  localStorage.setItem('learned', '["look","move","run","jump","map","throw","heavy","lamp"]');
  forget();
});

/** Kim is the killer, far away. Ann looks on, Bob stands before her, Cat is off to the side. */
async function screen(who = 1, plain = true) {
  const game = started(4);
  const { world } = game;
  const at = meadow();
  world.players.forEach((p, i) => { moveTo(p, at.x + [90, 0, 0, 60][i], at.z + [90, 0, 5, 0][i]); p.aim = p.yaw = 0; });
  const me = world.players[who];
  const hud = new Hud();
  hud.begin(me, 'fisherman', plain);
  let time = 1;
  const said: string[] = [];
  const run = (seconds: number) => {
    for (const end = time + seconds; time < end; time += 0.1) {
      hud.update(world, me.id, time, 0.1, false, true);
      const now = box('tip').hidden ? '' : /<p>(.*)<\/p>/.exec(box('tip').innerHTML)?.[1] ?? '';
      if (now && said.at(-1) !== now) said.push(now);
    }
    return said;
  };
  const tip = (text: string) => { hud.event({ type: 'tip', to: me.id, text }, time); run(0.1); };
  run(8);
  said.length = 0;
  return { game, world, me, hud, run, tip, said, begin: () => { localStorage.removeItem('met'); hud.begin(me, 'fisherman', plain); time += 1; run(8); } };
}

describe('the dead', () => {
  /** What the host says to somebody who has just died. */
  function dying(n: number, seconds: number, scare = true): string[] {
    const game = started(n);
    const { world } = game;
    const story = new Story(game, 1);
    const all: string[] = [];
    const step = (s: number) => {
      for (let t = 0; t < s; t += TICK) {
        world.time += TICK;
        story.step(TICK);
        all.push(...game.events.splice(0).filter((e): e is Extract<GameEvent, { type: 'tip' }> => e.type === 'tip' && e.to === 1).map((e) => e.text));
      }
    };
    step(1);
    Object.assign(world.players[1], { status: 'ghost', hp: 0 });
    step(seconds);
    if (scare) {
      world.players[1].hp = 1;
      step(5);
    }
    return all;
  }
  it('hear the joke first, then how to return once it finishes', async () => {
    const early = dying(5, 4, false);
    expect(early.some(deathJoke)).toBe(true);
    expect(early.some((t) => /live again/.test(t))).toBe(false);
    const lines = dying(5, 10, false).filter((t) => deathJoke(t) || /live again/.test(t));
    expect(lines.map(deathJoke)).toEqual([true, false]);
    const { me, run, tip, said, hud } = await screen();
    hud.event({ type: 'news', text: 'The Hermit is awake' }, 9);
    run(0.1);
    me.status = 'ghost';
    run(2.2);
    tip(lines[0]);
    expect(box('hud').classList.contains('told')).toBe(false);
    run(6);
    tip(lines[1]);
    expect(said).toEqual(lines);
  });
  it('are told how to live again, with the right number, and see it', async () => {
    const { me, run, tip, said } = await screen();
    me.status = 'ghost';
    run(0.1);
    for (const [n, times] of [[5, 'three'], [8, 'three']] as const) {
      const how = dying(n, 40).filter((t) => /live again/.test(t));
      expect(how).toEqual([`Scare him near a friend ${times} times and you live again.`]);
      run(10);
      said.length = 0;
      tip('You tasted of sunscreen.');
      tip(how[0]);
      expect(said).toEqual([how[0]]);
    }
  });
  it('see that a scare counted, even soon after another line', async () => {
    const line = dying(5, 40).at(-1)!;
    expect(line).toMatch(/jumped|hated|toe|screamed/);
    const { me, tip, said } = await screen();
    me.status = 'ghost';
    tip('Scare him near a friend three times and you live again.');
    tip(line);
    expect(said).toHaveLength(2);
  });
});

// Both longer scenes also reach the first quiet reminder from the totem.
const MEAL = 'Feed me a coconut. I lie less when I&#39;m full.';

describe('a part is stolen', () => {
  const robbed = async (who = 1, thief = 2) => {
    const s = await screen(who);
    const part = s.game.parts[1];
    Object.assign(part, { holder: IN_BOAT, stuck: 0 });
    s.run(1);
    part.holder = thief;
    return { ...s, part };
  };
  it('says once that it was a friend and what to do, without a name', async () => {
    const s = await robbed();
    s.run(1);
    expect(s.said).toEqual([`A friend did that. Hit whoever has the ${s.part.kind}.`]);
    s.part.holder = IN_BOAT;
    s.run(20);
    s.part.holder = 2;
    s.run(5);
    expect(s.said).toEqual([`A friend did that. Hit whoever has the ${s.part.kind}.`, MEAL]);
  });
  it('says nothing to the thief, to the killer, or once a friend has it back', async () => {
    expect((await robbed(2, 2)).run(5)).toEqual([]);
    expect((await robbed(0, 2)).run(5)).toEqual([]);
    const s = await robbed();
    // She lies in a bush meanwhile, where nothing is read.
    s.me.hiding = 0;
    s.run(1);
    s.part.holder = 3;
    s.me.hiding = -1;
    expect(s.run(5)).toEqual([]);
  });
});

describe('how he hunts', () => {
  const HOW = 'He hunts by light and noise. Be neither.';
  it('is said in the first match, once he is awake', async () => {
    const s = await screen(1, false);
    s.world.killerWait = 5;
    s.begin();
    s.said.length = 0;
    expect(s.run(5)).not.toContain(HOW);
    s.world.killerWait = 0;
    expect(s.run(10).filter((l) => l === HOW)).toHaveLength(1);
  });
  it('is not said to whoever has played or learned it', async () => {
    localStorage.setItem('met', '["survivor"]');
    expect((await screen(1, false)).run(10)).not.toContain(HOW);
    localStorage.setItem('met', '[]');
    localStorage.setItem('taught', '1');
    forget();
    const s = await screen(1, false);
    s.begin();
    expect(s.run(10)).not.toContain(HOW);
  });
});

describe('green hands', () => {
  const GREEN = 'Green hands? Did they carry me or make a deal?';
  it('are explained once, when a friend with them stands before you', async () => {
    const s = await screen();
    s.world.players[3].mark = 2;
    expect(s.run(3)).toEqual([]);
    s.world.players[2].mark = 1;
    expect(s.run(3)).toEqual([]);
    s.world.players[2].mark = 2;
    expect(s.run(3)).toEqual([GREEN]);
    s.run(20);
    expect(s.said).toEqual([GREEN, MEAL]);
  });
  it('are the same for whoever is loyal and whoever is not', async () => {
    for (const role of ['survivor', 'traitor'] as const) {
      forget();
      localStorage.removeItem('signs');
      const s = await screen();
      Object.assign(s.world.players[2], { role, mark: 4 });
      expect(s.run(3)).toEqual([GREEN]);
    }
  });
});
