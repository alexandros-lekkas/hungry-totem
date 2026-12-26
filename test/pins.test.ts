/** Where friends stand on the map, against where they really are (hud-map.ts), on a guest's screen. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/map-icons', () => ({ mapSign: () => '', signAt: (name: string) => ({ name }) }));
import { asSeen, onRedMap } from '../src/sim/gimmick';
import type { Player, World } from '../src/sim/game';
import { BOAT, EDGE, PLACES, buildIsland, dist, landHeight, sizeFor } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { madeUpPage } from './page';
import { Lines } from './slowline';
import { placeOf } from '../src/story';
import { sameLuck, started } from './play';

madeUpPage();
vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} closePath() {} arc() {} });
const { drawMap } = await import('../src/hud-map');

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());
afterAll(() => vi.unstubAllGlobals());

interface Stamp { name: string; x: number; y: number; w: number; alpha: number }
const stamps: Stamp[] = [];
const paper = new Proxy({ globalAlpha: 1 } as Record<string, any>, {
  get: (o, key: string) => (key in o ? o[key]
    : key === 'drawImage' ? (i: any, x: number, y: number, w: number, h: number) => { if (i?.name) stamps.push({ name: i.name, x: x + w / 2, y: y + h / 2, w, alpha: o.globalAlpha }); }
    : key === 'measureText' ? () => ({ width: 60 }) : () => new Proxy({}, { get: () => () => {} })),
  set: (o, key: string, v) => ((o[key] = v), true),
});
const SIZE = 112;
const sheet = { clientWidth: SIZE, width: 0, height: 0, dataset: {}, style: { setProperty() {} }, getContext: () => paper } as unknown as HTMLCanvasElement;
/** What the small map of a phone draws of friends, in metres from me: the same sum as the map's, backwards. */
function drawnFriends(world: World, me: Player, time = 1): { x: number; z: number; alpha: number }[] {
  stamps.length = 0;
  drawMap(sheet, sheet, world, me, time, false, [], undefined, true);
  const a = me.aim + Math.PI;
  return stamps.filter((s) => s.name === 'friend').map(({ x, y, alpha }) => {
    const [u, v] = [((x - SIZE / 2) * 90) / (SIZE / 2), ((y - SIZE / 2) * 90) / (SIZE / 2)];
    return { x: me.x + u * Math.cos(a) + v * Math.sin(a), z: me.z - u * Math.sin(a) + v * Math.cos(a), alpha };
  });
}

it('a guest sees a friend on the map where that friend stands, whichever way they look and whatever lies there', () => {
  const net = new FakeNet({ delay: 60, jitter: 25, loss: 0.02 });
  const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'Guest')];
  run(all, 1);
  Object.assign(all[0].lobby, { isle: 7 });
  all[0].lobby.start(4);
  run(all, 1);
  const { game } = all[0].host;
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  game.world.players.forEach((p, i) => (p.role = i === 3 ? 'killer' : 'survivor'));
  game.killer!.stun = 1e5;
  // Two friends on open ground among the places, one going round the other, who looks about.
  const [a, b] = game.world.players;
  const spot = PLACES.flatMap((p) => [10, 14, 20, 26, 34].flatMap((r) => [0, 1, 2, 3, 4, 5].map((i) => ({ x: p.x + Math.sin(i) * r, z: p.z + Math.cos(i) * r }))))
    .find((o) => [0, 1, 2, 3, 4, 5, 6, 7].every((i) => { const e = { x: o.x + Math.sin(i * 0.8) * 10, z: o.z + Math.cos(i * 0.8) * 10 }; return landHeight(e.x, e.z) > 0.6 && Math.abs(landHeight(e.x, e.z) - landHeight(o.x, o.z)) < 2.5; }))!;
  Object.assign(a, spot, { x: spot.x - 7, y: landHeight(spot.x - 7, spot.z) });
  Object.assign(b, spot, { y: landHeight(spot.x, spot.z) });
  run(all, 0.5);
  const guest = all[1].session!;
  all[0].press = (tick) => ({ mx: Math.sin(tick * 0.011), mz: Math.cos(tick * 0.011), sprint: tick % 400 < 120, yaw: tick * 0.011 });
  all[1].press = (tick) => ({ yaw: tick * 0.02 });
  const [off, hops]: number[][] = [[], []];
  let before: { x: number; z: number; tx: number; tz: number } | undefined;
  let time = 0;
  run(all, 25, () => {
    time += 1 / 60;
    const { world, me } = guest;
    const [mine, friend] = [world.players[me], world.players[0]];
    const seen = drawnFriends(asSeen(world, me).signs, mine, time).filter((p) => p.alpha === 1);
    if (dist(friend, mine) > 60 || !seen.length) return void (before = undefined);
    const best = seen.sort((a, b) => dist(a, friend) - dist(b, friend))[0];
    off.push(dist(best, friend));
    // How far it goes in one picture beyond what the friend walked.
    if (before) hops.push(Math.hypot(best.x - before.x - (friend.x - before.tx), best.z - before.z - (friend.z - before.tz)));
    before = { x: best.x, z: best.z, tx: friend.x, tz: friend.z };
  });
  console.log(`PINS ${off.length} pictures, off by ${Math.max(...off).toFixed(2)} m at most, mean ${(off.reduce((a, b) => a + b, 0) / off.length).toFixed(2)}, largest hop ${Math.max(...hops).toFixed(2)} m`);
  expect(off.length).toBeGreaterThan(300);
  expect(Math.max(...off)).toBeLessThan(0.5);
  expect(Math.max(...hops)).toBeLessThan(0.5);
}, 60000);

/** Me and one friend, and a killer who stands in the open. */
function two() {
  const { world } = started(4);
  const [me, friend] = world.players;
  world.players.forEach((p, i) => Object.assign(p, { role: i === 3 ? 'killer' : 'survivor', status: i === 2 ? 'escaped' : 'up', carry: -1 }));
  Object.assign(world.players[3], { x: me.x + 10, z: me.z });
  /** The friend stands so far away in that direction, long enough to be drawn in full. */
  const put = (a: number, far: number, pictures = 6) => {
    Object.assign(friend, { x: me.x + Math.sin(a) * far, z: me.z + Math.cos(a) * far });
    let pins = drawnFriends(world, me);
    for (let i = 1; i < pictures; i++) pins = drawnFriends(world, me);
    return pins;
  };
  return { world, me, friend, put };
}

it('somebody in front of me is there on the map all the way round, also with a part in their arms', () => {
  const { world, me, friend, put } = two();
  put(0, 10);
  for (let a = 0; a < 6.3; a += 0.05) {
    me.aim = a;
    const [pin, ...more] = put(a, 10, 1);
    expect(more).toEqual([]);
    expect(dist(pin, friend)).toBeLessThan(0.01);
  }
  const at = stamps.at(-1)!;
  const part = world.items.find((i) => i.kind === 'battery')!;
  Object.assign(friend, { carry: part.id });
  Object.assign(part, { holder: friend.id });
  drawnFriends(world, me);
  const holds = stamps.at(-1)!;
  expect(holds.name).toBe('battery');
  expect(Math.hypot(holds.x - at.x, holds.y - at.y)).toBeLessThan(0.01);
});

it('somebody too far away goes out quickly, and the killer is never on it', () => {
  const { put } = two();
  expect(put(0, 20).map((p) => p.alpha)).toEqual([1]);
  expect(put(0, 220, 1)[0].alpha).toBeLessThan(0.7);
  expect(put(0, 220, 3)).toEqual([]);
});

it('on the big map of a phone somebody beside the boat is drawn there', () => {
  const { world, me, friend } = two();
  // Here it lies close to the edge of the sheet.
  buildIsland(29, sizeFor(4));
  Object.assign(friend, { x: BOAT.x, z: BOAT.z });
  const wide = { ...sheet, clientWidth: 360 } as HTMLCanvasElement;
  for (let i = 0; i < 6; i++) { stamps.length = 0; drawMap(wide, sheet, world, me, 1, true, [], undefined, true); }
  const pin = stamps.find((s) => s.name === 'friend')!;
  expect(pin?.alpha).toBe(1);
  const scale = 180 / (EDGE - 24);
  expect(Math.hypot(pin.x - 180 - BOAT.x * scale, pin.y - 180 - BOAT.z * scale)).toBeLessThan(0.01);
});

it('somebody close to me lies on top of my arrow, smaller, and still where they stand', () => {
  const { world, me, friend, put } = two();
  const order: string[] = [];
  const { fill } = paper;
  me.aim = 0;
  const wide = (far: number) => {
    const [pin] = put(0, far);
    expect(dist(pin, friend)).toBeLessThan(0.01);
    return stamps.find((s) => s.name === 'friend')!.w;
  };
  expect(wide(3)).toBeLessThan(wide(10));
  expect(wide(10)).toBeLessThan(wide(30));
  // The arrow is the last thing filled, and the friend comes after it.
  paper.fill = () => void order.push('fill');
  const { push } = stamps;
  stamps.push = (...s) => { order.push(...s.map((o) => o.name)); return push.apply(stamps, s); };
  drawnFriends(world, me);
  stamps.push = push;
  paper.fill = fill;
  expect(order.lastIndexOf('fill')).toBeGreaterThan(-1);
  expect(order.lastIndexOf('friend')).toBeGreaterThan(order.lastIndexOf('fill'));
});

it('closing the atlas does not flash a distant friend on the rim of the small map', () => {
  const { world, me, friend, put } = two();
  put(0, 220);
  Object.assign(friend, { x: me.x > 0 ? me.x - 100 : me.x + 100, z: me.z });
  const atlas = { ...sheet, clientWidth: 366 } as HTMLCanvasElement;
  for (let i = 0; i < 6; i++) drawMap(atlas, sheet, world, me, 1, true, [], undefined, true);
  expect(stamps.some((s) => s.name === 'friend' && s.alpha === 1)).toBe(true);
  expect(drawnFriends(world, me)).toEqual([]);
});

it('a nearby landmark stays in its direction as I turn beside it', () => {
  const { world, me } = two();
  const camp = PLACES.find((p) => p.name === 'Campfire')!;
  Object.assign(me, { x: camp.x, z: camp.z + (BOAT.z > camp.z ? 24 : -24) });
  let seen = 0;
  for (let i = 0; i < 60; i++) {
    me.aim = i * Math.PI / 30;
    drawnFriends(world, me);
    const pin = stamps.find((s) => s.name === camp.name);
    if (!pin) continue;
    const a = me.aim + Math.PI;
    expect(Math.abs((pin.x - SIZE / 2) * Math.cos(a) + (pin.y - SIZE / 2) * Math.sin(a))).toBeLessThan(0.01);
    seen++;
  }
  expect(seen).toBeGreaterThan(45);
});

it('a turning, walking guest sees the radio, red moon parts and the place named by the totem on the same bearings as the host', () => {
  const net = new Lines();
  const host = new Browser(net, 'ABCDE', true, 'Host'), guest = new Browser(net, 'ABCDE', false, 'Guest');
  const all = [host, guest];
  run(all, 1);
  host.lobby.choose({ night: 'balloon' });
  host.lobby.start(5);
  run(all, 1);
  const { game } = host.host;
  const w = game.world, { me } = guest.guest;
  Object.assign(w, { phase: 'play', killerWait: 0, bloodMoon: true });
  w.players.forEach((p, i) => Object.assign(p, { role: i === 4 ? 'killer' : 'survivor', stun: i === me ? 0 : 100 }));
  const part = game.parts.find((i) => PLACES.includes(placeOf(i)))!;
  const place = placeOf(part);
  game.events.push({ type: 'tip', to: me, text: part.kind, place: place.name });
  const x = part.x + 12, z = part.z;
  Object.assign(w.players[me], { x, z, y: landHeight(x, z) });
  run(all, 2);
  const tip = guest.guest.takeEvents().find((e) => e.type === 'tip' && e.text === part.kind);
  const told = tip?.type === 'tip' ? PLACES.find((p) => p.name === tip.place) : undefined;
  expect(told).toBe(placeOf(guest.guest.world.items[part.id]));
  net.weather = { delay: 110, jitter: 80, loss: 0.06 };
  guest.press = (tick) => ({ yaw: tick * 0.025, mx: Math.cos(tick * 0.04), mz: Math.sin(tick * 0.04) });
  let frames = 0, worst = 0;
  run(all, 6, (ms) => {
    const world = guest.guest.world;
    const eye = world.players[me];
    // Use the same predicted eye on both sheets. The host has not received the last few steps yet.
    const picture = (view: World) => {
      stamps.length = 0;
      drawMap(sheet, sheet, asSeen(view, me).signs, eye, ms / 1000, false, [], told, true);
      return new Map(stamps.map((s) => [s.name, s]));
    };
    const theirs = picture(w), mine = picture(world);
    for (const [name, point] of [[place.name, place], ['radio', w.out!.radio], ...onRedMap(w).map((i) => [i.kind, i] as const)] as const) {
      const pin = mine.get(name)!, there = theirs.get(name)!;
      const a = eye.aim + Math.PI, u = (pin.x - SIZE / 2) * 180 / SIZE, v = (pin.y - SIZE / 2) * 180 / SIZE;
      const dx = u * Math.cos(a) + v * Math.sin(a), dz = v * Math.cos(a) - u * Math.sin(a);
      const d = dist(point, eye);
      const scale = d > 90 ? d / Math.hypot(dx, dz) : 1;
      worst = Math.max(worst, Math.hypot(pin.x - there.x, pin.y - there.y), Math.hypot(eye.x + dx * scale - point.x, eye.z + dz * scale - point.z));
    }
    frames++;
  });
  expect(frames).toBeGreaterThan(350);
  expect(worst).toBeLessThan(0.1);
});

it('a closer target changes over-the-shoulder aim without turning the compass', () => {
  const { world, me } = two();
  const pin = (aim: number) => {
    me.aim = aim;
    stamps.length = 0;
    drawMap(sheet, sheet, world, me, 1, false, [], undefined, true, [], undefined, [], 0.6);
    return stamps.find((s) => s.name === 'boat')!;
  };
  expect(pin(0.7)).toEqual(pin(0.3));
});

it('a pin on the big map does not make room for itself when the sheet is drawn again', () => {
  const { world } = started(4);
  const me = world.players[0];
  const part = world.items.find((i) => i.kind === 'battery')!;
  world.bloodMoon = false;
  // On open ground, clear of every place and of the arrow.
  const clear = (x: number, z: number) => landHeight(x, z) > 0.6 && [me, BOAT, ...PLACES].every((p) => dist(p, { x, z }) > 45);
  const spots = Array.from({ length: 900 }, (_, i) => ({ x: ((i % 30) / 15 - 1) * EDGE, z: (Math.floor(i / 30) / 15 - 1) * EDGE })).filter((o) => clear(o.x, o.z));
  expect(spots.length).toBeGreaterThan(0);
  Object.assign(part, spots[0]);
  const wall = { ...sheet, clientWidth: 640 } as unknown as HTMLCanvasElement;
  const pins = Array.from({ length: 40 }, () => {
    stamps.length = 0;
    drawMap(wall, sheet, world, me, 1, true, [], undefined, true, [part.id]);
    return stamps.find((s) => s.name === 'battery')!;
  });
  for (const pin of pins) expect([pin.x, pin.y]).toEqual([pins[0].x, pins[0].y]);
});
