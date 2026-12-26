/** On a phone a tap grabs and the hands stay shut by themselves. On a slow line they must wait for the host's answer. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import './measure';
import { Browser, FakeNet, run } from './fakenet';
import { canTouch } from '../src/sim/move';
import { sameLuck } from './play';

/** Just enough of a page for the thumbs. */
interface Part { heard: Record<string, (e: object) => void>; className: string }
const part = (): Part => {
  const heard: Part['heard'] = {};
  const inner = { style: { setProperty() {} }, classList: { toggle() {}, add() {}, remove() {} }, getAnimations: () => [], querySelector: () => ({}) };
  return { ...inner, heard, className: '', dataset: {}, firstElementChild: inner, append() {}, removeAttribute() {}, addEventListener: (name: string, then: (e: object) => void) => (heard[name] = then) } as Part;
};
const made: Part[] = [];
Object.assign(document, { createElement: () => { made.push(part()); return made.at(-1); }, getElementById: part, addEventListener() {} });
vi.stubGlobal('addEventListener', () => undefined);
vi.stubGlobal('innerWidth', 800);
vi.stubGlobal('innerHeight', 400);
const { Touch } = await import('../src/touch');
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

it.each([10, 100, 175, 250])('keeps hold of a friend, %i ms from the host', (delay) => {
  const net = new FakeNet({ delay });
  const host = new Browser(net, 'ABCDE', true, 'Host');
  const guest = new Browser(net, 'ABCDE', false, 'G1');
  const all = [host, guest];
  run(all, 2);
  host.lobby.start(5);
  run(all, 2);
  const { game } = host.host;
  const { world } = game;
  Object.assign(world, { phase: 'play', killerWait: 0 });
  world.players.forEach((p, i) => (p.role = i === world.players.length - 1 ? 'killer' : 'survivor'));
  game.killer!.stun = 1e5;
  // Or the friend creeps onto one and gets up.
  for (const i of world.items) if (i.kind === 'bandage') game.putAway(i);
  const { me } = guest.guest;
  const p = world.players[me];
  const friend = world.players[2];
  for (const o of world.players) if (o !== p && o !== friend) o.x += 40;
  // At his feet, on a side where nothing stands between them.
  const spot = (way: number) => ({ x: p.x + Math.sin(way) * 0.9, y: p.y, z: p.z + Math.cos(way) * 0.9 });
  const yaw = [0, 1, 2, 3, 4, 5, 6].find((way) => canTouch(p, spot(way)))!;
  Object.assign(friend, { status: 'down', hp: 0, bleed: 60, ...spot(yaw) });

  const keys = new Set<string>();
  made.length = 0;
  const hands = { active: true, yaw, sense: 1, tilt() {}, press: (k: string) => void keys.add(k), lift: (k: string) => void keys.delete(k), unlock() {} };
  const thumbs = new Touch(part() as unknown as HTMLElement, hands);
  vi.spyOn(thumbs as unknown as { best(): object }, 'best').mockReturnValue({ key: 'KeyQ', picture: '', name: 'Grab', tone: 'gold' });
  guest.press = () => ({ yaw, grab: keys.has('KeyQ') });
  const draw = () => thumbs.update(guest.guest.world, me, guest.guest.trip);
  run(all, 1, draw);
  made.find((b) => b.className === 'act')!.heard.pointerdown({ pointerId: 1, clientX: 700, clientY: 300, timeStamp: 0 });
  run(all, 2, draw);
  expect(p.grip).toBeGreaterThanOrEqual(0);
  // Nothing there to hold: the hands open again by themselves.
  world.players[me].grip = -1;
  Object.assign(friend, { x: p.x + 40, heldBy: -1 });
  run(all, 2, draw);
  expect(keys.has('KeyQ')).toBe(false);
});
