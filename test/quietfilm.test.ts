/** The film of a moment while it is made: whoever leaves gets the screen back at once, and an encoder is only given up for good reason. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import './measure';

let wake: (() => void)[] = [];
vi.mock('../src/render/warm', () => ({ breathe: () => new Promise<void>((done) => { wake.push(done); }) }));
vi.mock('../src/reel/signs', () => ({ ADDRESS: '', endCard: () => undefined }));
vi.stubGlobal('addEventListener', () => undefined);
const { Quiet } = await import('../src/reel/clips');

let away: () => void;
const page = { hidden: false, addEventListener: (_: string, f: () => void) => { away = f; }, createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }) }) };
let open: number, fails: boolean;
class Encoder {
  static isConfigSupported = async () => ({ supported: true });
  state = 'configured';
  encodeQueueSize = 0;
  constructor(private o: { error(e: Error): void }) { open++; }
  configure() {}
  encode() { if (fails) { this.close(); this.o.error(new Error('taken away')); } }
  close() { this.state = 'closed'; open--; }
}
const later = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
/** Lets the page breathe once. */
const on = async () => { const all = wake; wake = []; all.forEach((f) => f()); await later(); };
const piece = (long = 5) => ({ long, moment: { at: 3, who: [0] } }) as never;

async function quiet() {
  const draw = vi.fn();
  const q = new Quiet({ screen: { width: 720, height: 1280 }, sound: {}, roles: () => [], slices: () => async () => undefined, at: () => 0, hold() {}, begin() {}, draw, signs() {} } as never);
  // How it writes is asked once and known a little later.
  const known = async () => { q.want(piece()); await later(); };
  await known();
  return { q, draw, known };
}
beforeEach(() => {
  wake = [];
  open = 0;
  fails = page.hidden = false;
  vi.stubGlobal('document', page);
  vi.stubGlobal('VideoEncoder', Encoder);
  vi.stubGlobal('VideoFrame', class { close() {} });
  vi.stubGlobal('AudioEncoder', undefined);
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { vi.restoreAllMocks(); });

it('draws nothing more once somebody has left, and leaves no encoder open', async () => {
  const { q, draw } = await quiet();
  const film = q.soon(piece());
  await later();
  await on();
  expect(draw.mock.calls.length).toBeGreaterThan(1);
  expect([q.busy, open]).toEqual([true, 1]);
  q.leave();
  expect([q.busy, open]).toEqual([false, 0]);
  const before = draw.mock.calls.length;
  for (let i = 0; i < 5; i++) await on();
  expect(draw.mock.calls.length).toBe(before);
  expect(await film).toBeUndefined();
});

it('lets the film that was left alone the one that came after it', async () => {
  const { q, draw } = await quiet();
  const [one, two] = [piece(), piece()];
  void q.soon(one);
  const old = wake;
  wake = [];
  q.leave();
  void q.soon(two);
  await later();
  old.forEach((f) => f());
  await later();
  expect([q.busy, open]).toEqual([true, 1]);
  await on();
  expect(draw.mock.calls.slice(1).every(([p]) => p === two)).toBe(true);
});

it('does not blame the encoder for a locked phone, gives up one that fails twice, and asks again in the next match', async () => {
  const { q, draw, known } = await quiet();
  fails = true;
  for (let i = 0; i < 3; i++) {
    page.hidden = true;
    await q.soon(piece());
    away();
    page.hidden = false;
  }
  draw.mockClear();
  for (let i = 0; i < 2; i++) await q.soon(piece());
  expect(draw).toHaveBeenCalledTimes(2);
  await q.soon(piece());
  expect(draw).toHaveBeenCalledTimes(2);
  expect(q.told.why).toBe('broken');
  q.stop();
  await known();
  await q.soon(piece());
  expect(draw).toHaveBeenCalledTimes(3);
});

it('stops working out the sounds of a match that is over', async () => {
  const { q } = await quiet();
  const asked = vi.fn();
  let go!: () => void;
  (q as unknown as { sound: unknown }).sound = (p: unknown) => { asked(p); return new Promise<void>((done) => { go = done; }); };
  void q.hear([piece(), piece(), piece()]);
  q.stop();
  go();
  await later();
  expect(asked).toHaveBeenCalledTimes(1);
});

it('spares nothing when a moment is played once more for its film', async () => {
  const { q } = await quiet();
  const one = piece();
  Object.assign(q, { stopped: true });
  q.seen(one, 0, {} as never);
  expect(open).toBe(0);
  expect(q.afresh(one)).toBe(true);
  q.seen(one, 0, {} as never);
  expect(open).toBe(1);
  q.leave();
  expect(open).toBe(0);
  q.seen(one, 0, {} as never);
  expect(open).toBe(0);
});
