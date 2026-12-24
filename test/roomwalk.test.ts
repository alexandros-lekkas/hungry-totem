/** Rooms played at random (roomwalk.ts). `VITE_WALK=17 VITE_WALKS=50 npx vitest run test/roomwalk.test.ts` plays 50 stories from number 17 on. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { LONG } from './play';
import { kind, live, shrink, storyOf, tell, type Deed } from './roomwalk';

/** Sealing and squeezing take real time, which the pretend clock knows nothing of. The key still has to be the right one. */
vi.mock('../src/net/heir', async (real) => {
  const kept: { text: string; key: string }[] = [];
  return {
    ...(await real<object>()),
    seal: async (text: string, key: Uint8Array) => String(kept.push({ text, key: key.join() }) - 1),
    unseal: async (at: string, key: Uint8Array) => (kept[Number(at)]?.key === key.join() ? kept[Number(at)].text : undefined),
    squeeze: async (text: string) => new Uint8Array(new Uint32Array([kept.push({ text, key: '' }) - 1]).buffer),
    unsqueeze: async (data: Uint8Array) => kept[new Uint32Array(data.slice().buffer)[0]].text,
  };
});
/** A few islands over and over: building them is most of the work. */
vi.mock('../src/nights', async (real) => {
  let n = 0;
  return { ...(await real<object>()), nextIsland: () => 11 + (n++ % 3) };
});

beforeAll(() => physicsReady);
beforeEach(() => void vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] }));
afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

const from = Number(import.meta.env.VITE_WALK ?? 1);
const count = Number(import.meta.env.VITE_WALKS ?? (LONG ? 60 : 1));
/** `VITE_STORY='B comes 0; 3 H start 0; 5 H over 0'`: one story by hand. */
const byHand = import.meta.env.VITE_STORY as string | undefined;
it.runIf(byHand)('the story told', async () => {
  const turns = byHand!.split(';').map((t) => t.trim().split(/ +/)).map(([at, who, what, n]) => ({ at: +at, who, what: what as Deed, n: +(n ?? 0) }));
  const room = await live({ number: 1, delay: 30, jitter: 0, loss: 0, night: false, turns }, 1);
  console.log(room.log.join('\n'), JSON.stringify(room.longest));
  expect(room.faults, room.log.join('\n')).toEqual([]);
});
/** Told by hand. In all of them A dies on the results and a friend takes over. */
const BEGIN = '0 B comes; 0.3 C comes; 0.6 D comes; 3 A start; 5 A play;';
it.skipIf(byHand).each(([
  // Whoever took over must not end the match the others have begun with A meanwhile.
  ['and locks the phone, and wakes when A is back and plays with the others', `${BEGIN} 9 H over; 12 A crashes 90; 45 H next; 47 B sleeps 100; 108 C comes; 108.5 D comes; 109 A comes; 120 A start; 124 A play; 215 A wait`, true],
  ['and is offline until A is back and plays with the others', `${BEGIN} 9 H over; 12 A crashes 90; 45 H next; 47 B cut 110; 108 C comes; 108.5 D comes; 109 A comes; 120 A start; 124 A play; 215 A wait`, LONG],
  // Two homes, three friends in each. The other home has begun the next match when the line between them is back.
  ['in the other home, goes back to the waiting room, and finds the first home in a match', `0 B comes; 0.2 C comes; 0.4 D comes; 0.5 E comes; 0.6 F comes; 3 A start; 5 A play; 9 A over; 14 DEF split 60; 55 D next; 60 A start; 63 A play; 100 A wait`, true],
  ['in the other home, and still reads when the first home is in a match', `0 B comes; 0.2 C comes; 0.4 D comes; 0.5 E comes; 0.6 F comes; 3 A start; 5 A play; 9 A over; 14 DEF split 60; 60 A start; 63 A play; 100 A wait`, LONG],
  ['in the other home, and begins the next match there while the first home reads', `0 B comes; 0.2 C comes; 0.4 D comes; 0.5 E comes; 0.6 F comes; 3 A start; 5 A play; 9 A over; 14 DEF split 60; 55 D start; 60 D play; 100 A wait`, LONG],
  ['and both homes are in a match of their own', `0 B comes; 0.2 C comes; 0.4 D comes; 0.5 E comes; 0.6 F comes; 3 A start; 5 A play; 9 A over; 14 DEF split 60; 50 D start; 53 D play; 55 A start; 58 A play; 100 A wait`, LONG],
  ['and reads, while D has missed the end and played on alone', `0.8 E comes; ${BEGIN} 9 D cut 60; 14 A over; 22 A crashes 300; 150 A wait`, true],
] as const).filter(([, , now]) => now))('a friend takes over %s', async (_what, story) => {
  const turns = story.split(';').map((s) => s.trim().split(/ +/)).map(([at, who, what, n]) => ({ at: +at, who, what: what as Deed, n: +(n ?? 0) })).sort((a, b) => a.at - b.at);
  const room = await live({ number: 1, delay: 30, jitter: 0, loss: 0, night: false, turns });
  expect(room.faults, room.log.join('\n')).toEqual([]);
});
const small = !!import.meta.env.VITE_SHRINK;
// Too long for every deploy: only in test:long, or when asked for by number.
/** Two hosts proved themselves to everybody at once. The friends kept the one who then stepped back, and the next host never answered the other. */
it.skipIf(byHand || LONG)('story 8012 ends well', async () => {
  const room = await live(storyOf(8012), 3);
  expect(room.faults, room.log.join('\n')).toEqual([]);
});
it.skipIf(byHand || (!LONG && !import.meta.env.VITE_WALK)).each(Array.from({ length: count }, (_, i) => from + i))('story %i ends well', async (n) => {
  const room = await live(storyOf(n), Number(import.meta.env.VITE_COARSE ?? 3));
  if (import.meta.env.VITE_LOG) console.log(room.log.join('\n'));
  if (import.meta.env.VITE_TIMES) console.log('TIMES', n, room.dead ? 'dead' : '', JSON.stringify(room.longest));
  if (small && room.faults.length) {
    const less = await shrink(storyOf(n), kind(room.faults[0]));
    const again = await live(less);
    expect(again.faults, `${tell(less)}\n--\n${again.log.join('\n')}`).toEqual([]);
  }
  expect(room.faults, room.log.join('\n')).toEqual([]);
});
