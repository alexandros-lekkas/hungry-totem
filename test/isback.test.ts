/** Who is back from the dead: a shout brings them back only while he hunts, and what is new during a hunt used to be lost on him. */
import { expect, it } from 'vitest';
import { madeUpPage } from './page';
import { meadow, moveTo, started } from './play';

const box = madeUpPage();
const { Hud } = await import('../src/hud');
const { face, icon } = await import('../src/hud-icons');

/** He hunts a friend for `long` seconds while Ann comes back 100 m away. What each screen says then and 2 s after the hunt. */
function hunt(long: number, who: 'killer' | 'friend' | 'back', text?: string) {
  const { world } = started(4);
  const [killer, friend, back] = world.players;
  const at = meadow();
  const mine = { killer, friend, back }[who];
  const hud = new Hud();
  hud.begin(mine, 'fisherman', true);
  moveTo(killer, at.x, at.z);
  moveTo(friend, at.x + 6, at.z);
  moveTo(back, at.x + (who === 'back' ? 8 : 100), at.z);
  const said: string[] = [];
  for (let t = 10; t < 10 + long + 2; t += 0.1) {
    if (Math.abs(t - 12) < 0.05) hud.event({ type: 'news', text: text ?? `${back.name} is back` }, t);
    if (t > 10 + long) for (const p of [friend, back]) if (p !== mine) moveTo(p, at.x + 100, at.z);
    if (t > 10 + long && mine !== killer) moveTo(killer, at.x + 150, at.z);
    hud.update(world, mine.id, t, 0.1, false, true);
    const now = box('news').innerHTML;
    if (now && said.at(-1) !== now) said.push(now);
  }
  return { said, back };
}

it('the killer learns it after the hunt, with the face of who is back', () => {
  const { said, back } = hunt(9, 'killer');
  expect(said).toHaveLength(1);
  expect(said[0]).toContain(`${back.name} is back`);
  expect(said[0]).toContain(icon(face(back.look)));
  expect(said[0]).not.toContain(icon('boat'));
});

it('several at once have the red moon beside them', () => {
  expect(hunt(9, 'killer', 'The dead are back').said[0]).toContain(icon('moon'));
});

it('is not told half a minute late, nor to whoever is back, and other old news stays lost', () => {
  expect(hunt(40, 'killer').said).toEqual([]);
  expect(hunt(9, 'back').said).toEqual([]);
  expect(hunt(9, 'killer', 'Somebody was caught at the boat').said).toEqual([]);
});
