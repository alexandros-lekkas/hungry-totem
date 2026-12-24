/** What a phone does all day: its owner sends the link from another app, locks it, and comes back. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { Air, Phone, flow, ownClocks } from './phones';
import { sameLuck } from './play';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));
beforeAll(() => physicsReady);
beforeEach(() => { sameLuck(); vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] }); ownClocks(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each([20, 90])('whoever opens the link while the host is in another app for %i s gets in when they come back', async (away) => {
  const air = new Air();
  const host = new Phone(air, 'Host', true);
  await flow(air, 5);
  host.sleep();
  await flow(air, 2);
  const friend = new Phone(air, 'Friend', false);
  await flow(air, away);
  expect(friend.place).toBe(away > 30 ? 'No answer yet' : 'Finding your friend');
  host.wake();
  await flow(air, 6);
  expect([host.members.length, friend.place]).toEqual([2, 'Waiting for the host to start']);
});
it('and a room nobody comes back to is given up in the end', async () => {
  const air = new Air();
  const friend = new Phone(air, 'Friend', false);
  await flow(air, 200);
  expect(friend.place).toBe('No answer yet');
  await flow(air, 20);
  expect(friend.place).toMatch(/Could not reach that room/);
});
