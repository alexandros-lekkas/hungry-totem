import { beforeAll, expect, it } from 'vitest';
import { madeUpPage } from './page';
import { HostSession } from '../src/net/session';
import { CHAPTERS } from '../src/sim/school';
import { physicsReady } from '../src/sim/physics';
import { idleInput } from '../src/sim/game';

madeUpPage();
const { Tutorial } = await import('../src/tutorial');
beforeAll(() => physicsReady);

it.each(['dead', 'save'])('%s keeps its directions while you are a ghost or crawling', (id) => {
  const card = CHAPTERS.find((c) => c.id === id)!;
  const host = new HostSession(card.seats({ name: 'New', look: 3, bot: false }), new Map(), 0, 1, () => {}, card.map, undefined, undefined, card.size);
  host.teach(card, () => {}, undefined, id === 'save' ? 'crawl' : undefined);
  const w = host.game.world;
  for (let i = 0; i < 900 && !w.lesson!.sign; i++) host.tick(idleInput());
  expect(w.players[0].status).toBe(id === 'save' ? 'down' : 'ghost');
  expect(w.lesson!.sign).toBeDefined();
  host.frame(1);
  expect(host.world.lesson!.sign).toBeDefined();
  for (const touch of [false, true]) {
    const tutorial = new Tutorial({ spot: () => ({ x: 640, y: 360, behind: false }), lend() {} }, touch, () => {});
    tutorial.update(host, 1);
    expect((tutorial as unknown as { sign: HTMLElement }).sign.hidden).toBe(false);
  }
  if (id === 'dead') expect(w.lesson!.sign!.key).not.toBe('KeyE');
  host.end();
});
