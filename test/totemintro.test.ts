import { expect, it } from 'vitest';
import { madeUpPage } from './page';
import { started } from './play';
import { Story } from '../src/story';

const box = madeUpPage();
const { Hud } = await import('../src/hud');

it('whispers about food and lies once, after the opening, even far from the stone', () => {
  localStorage.setItem('learned', '["move","map","run"]');
  localStorage.setItem('met', '["survivor"]');
  const g = started();
  const p = g.world.players[1];
  const hud = new Hud();
  hud.begin(p, 'clown');
  const times: number[] = [];
  for (let t = 1; t <= 60; t++) {
    hud.update(g.world, p.id, t, 0.1, false, true);
    if (hud.spoken?.about === 'totem') {
      expect(hud.spoken.text).toMatch(/feed.*lie/i);
      expect(box('tip').innerHTML).toContain(hud.spoken.text.slice(0, 20));
      times.push(t);
    }
    hud.spoken = undefined;
  }
  expect(times).toHaveLength(1);
  expect(times[0]).toBeGreaterThan(5);
  g.physics.free();
});

it('treats a meal as an answer to its feeder even just after a joke', () => {
  const g = started();
  const { world } = g;
  const p = world.players[1];
  p.food = 1;
  const story = new Story(g, 9);
  for (let n = 0; n < 48; n++) {
    world.time += 0.25;
    if (n === 36) { p.food--; world.belly += 38; }
    story.step(0.25);
  }
  const replies = g.events.filter((e) => e.type === 'tip' && e.about === 'totem');
  expect(replies).toMatchObject([{ to: p.id }]);
  g.physics.free();
});
