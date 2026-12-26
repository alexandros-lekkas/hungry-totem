/** The choice of escape belongs to the match, alongside its own night. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { inDeck, nightOf } from '../src/deck';
import { cleanInfo, packInfo } from '../src/net/wire';
import { physicsReady } from '../src/sim/physics';
import { guessGame, loadGame, saveGame } from '../src/sim/save';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';
import { sealed } from './sealing';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));
beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

function room() {
  const net = new FakeNet();
  const host = new Browser(net, 'RADIO', true, 'Host');
  const all = [host, new Browser(net, 'RADIO', false, 'Guest')];
  run(all, 1);
  host.lobby.prepare(5);
  return { net, host, all };
}

it('keeps the first match plain and has no boat-only draw afterwards', () => {
  const { host, all } = room();
  const { guests } = host.lobby as unknown as { guests: Map<string, { member: { fresh?: number } }> };
  [...guests.values()][0].member.fresh = 1;
  for (const first of [true, false]) {
    host.lobby.start(5);
    run(all, 0.5);
    for (const b of all) expect(!!b.session!.world.out).toBe(!first);
    host.lobby.finish();
    run(all, 0.3);
  }
  for (const n of [5, 6]) expect(inDeck(n)).not.toContain('plain');
  for (const n of [3, 4, 7, 8]) expect(inDeck(n)).toContain('plain');
});

it.each(['boar', 'crate', 'drums', 'slides', 'mill', 'bells', 'heads'] as const)('keeps %s beside the radio, even on Gentle', (night) => {
  const { host, all } = room();
  host.lobby.choose({ night, gentle: true });
  host.lobby.start(5);
  run(all, 0.7);
  const game = host.host.game;
  expect(game.world.out).toBeDefined();
  const info = JSON.parse(JSON.stringify(packInfo(game.world)));
  expect(cleanInfo(info)).toBeDefined();
  info.world.out.live = 'yes';
  expect(cleanInfo(info)).toBeUndefined();
  for (const w of [all[1].session!.world, loadGame(JSON.parse(JSON.stringify(saveGame(game)))).world, guessGame(structuredClone(game.world)).world]) {
    expect(nightOf(w)).toBe(night);
    expect(w.out?.radio).toEqual(game.world.out!.radio);
  }
});

it.each(['plain', 'chaos'] as const)('honours the host’s explicit %s rule', (night) => {
  const { host, all } = room();
  host.lobby.choose({ night });
  host.lobby.start(5);
  run(all, 0.5);
  for (const b of all) expect(b.session!.world.out).toBeUndefined();
});

it('a late friend and the next host both keep the call and the boar', async () => {
  const { net, host, all } = room();
  host.lobby.choose({ night: 'boar' });
  host.lobby.start(5);
  run(all, 1);
  const o = host.host.game.world.out!;
  expect(o).toBeDefined();
  Object.assign(o, { on: true, call: 0.5 });
  all.push(new Browser(net, 'RADIO', false, 'Late'));
  const rest = all.slice(1);
  const flow = async (tabs: Browser[]) => {
    for (let i = 0; i < 12; i++) {
      run(tabs, 0.25);
      await sealed();
    }
  };
  await flow(all);
  expect(all[2].session!.world.out?.call).toBe(0.5);
  const handed = host.lobby.handOver();
  await sealed();
  await flow(rest);
  expect(await handed).toBe(true);
  expect(rest.filter((b) => b.lobby.hosting)).toHaveLength(1);
  for (const b of rest) {
    expect(b.session!.world.out?.call).toBe(0.5);
    expect(nightOf(b.session!.world)).toBe('boar');
  }
});

it.each([5, 6, 7, 8])('uses the room size at the start, including bots, for %i seats', (n) => {
  const { host, all } = room();
  for (const night of ['boar', 'balloon'] as const) {
    host.lobby.choose({ night });
    host.lobby.start(n);
    run(all, 0.5);
    for (const b of all) {
      const w = b.session!.world;
      expect(w.players).toHaveLength(n);
      expect(!!w.out).toBe(night === 'balloon' || n <= 6);
      expect(nightOf(w)).toBe(night);
    }
    host.lobby.finish();
    run(all, 0.3);
  }
});
