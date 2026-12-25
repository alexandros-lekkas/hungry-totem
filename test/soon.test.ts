/** The best moments are there with the results: looked for while the show runs, and offered from the first scene on. */
import { beforeEach, expect, it, vi } from 'vitest';
import './measure';

vi.stubGlobal('addEventListener', () => undefined);
vi.mock('../src/reel/signs', () => ({ ADDRESS: '', signsReady: async () => undefined }));
let made: Record<string, unknown>[] = [];
vi.stubGlobal('document', { createElement: () => { made.push({}); return made.at(-1); } });
const found = vi.fn();
const offered = vi.fn();
vi.mock('../src/reel/reel', async (real) => ({ ...(await real<object>()), Reel: Object.assign(class { find = found; offered = offered; forget() {} }, { real: (await real<{ Reel: unknown }>()).Reel }) }));
const { Door } = await import('../src/reel/door');
const { Reel } = await import('../src/reel/reel') as unknown as { Reel: { real: { prototype: object } } };

const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
let door: InstanceType<typeof Door>;
let knob: { hidden: boolean };
beforeEach(() => {
  vi.useFakeTimers();
  made = [];
  found.mockReset().mockResolvedValue(true);
  offered.mockReset();
  door = new Door({} as never, {} as never, { before() {} } as never);
  knob = made.at(-1) as typeof knob;
  Object.defineProperty(door.tape, 'whole', { value: true });
});

it('looks once, while the show runs, and shows the button only with the results', async () => {
  await door.ahead(() => true);
  expect([found.mock.calls.length, knob.hidden, offered.mock.calls.length]).toEqual([1, true, 0]);
  const offer = door.offer(0);
  await vi.advanceTimersByTimeAsync(1);
  await offer;
  expect([found.mock.calls.length, knob.hidden, offered.mock.calls.length]).toEqual([1, false, 1]);
});

it('looks after a show that was skipped, and anew after every match', async () => {
  await door.ahead(() => false);
  expect(found).not.toHaveBeenCalled();
  for (const n of [1, 2]) {
    const offer = door.offer(0);
    await vi.advanceTimersByTimeAsync(1);
    await offer;
    expect([found.mock.calls.length, knob.hidden]).toEqual([n, false]);
    door.close();
    expect(knob.hidden).toBe(true);
  }
});

it('shows nothing of a match that is gone', async () => {
  let done = (_: boolean) => {};
  found.mockReturnValueOnce(new Promise<boolean>((d) => { done = d; }));
  void door.ahead(() => true);
  void door.offer(0);
  await vi.advanceTimersByTimeAsync(1);
  door.close();
  done(true);
  await flush();
  expect([knob.hidden, offered.mock.calls.length]).toEqual([true, 0]);
});

it('stands without a sound where the next scene is not cut yet, and goes on when it is', () => {
  const scene = (long: number) => ({ long, moment: { kind: 'hit', at: 1 }, time: (u: number) => u });
  const pieces = [scene(2)];
  const film = { pieces, more: true };
  const talk = { over: vi.fn(), at: vi.fn(), pause: vi.fn(), begin: vi.fn() };
  const r = Object.assign(Object.create(Reel.real.prototype), { pieces, film, talk, at: 0, u: 0, card: -1, last: 0, clock: 0, playing: true, held: false, ended: false, files: new Map(), open: () => undefined, say: () => undefined, tell: () => undefined, picture: () => undefined, paint: () => undefined }) as { step(now: number): boolean; at: number; u: number; card: number };
  let now = 1000;
  const play = (s: number) => { for (let n = 0; n < s * 50; n++) r.step((now += 20)); };
  play(5);
  expect([r.at, r.u, r.card, talk.over.mock.calls.length]).toEqual([0, 2, -1, 1]);
  const said = talk.at.mock.calls.length;
  play(1);
  expect(talk.at.mock.calls.length).toBe(said);
  pieces.push(scene(2));
  play(1);
  expect([r.at, r.card]).toEqual([1, -1]);
  film.more = false;
  play(1.5);
  expect(r.card).toBeGreaterThanOrEqual(0);
});
