/** The totem's line does not wait behind the voices of everybody's emotes, and your own voice is made before the others'. */
import { afterEach, expect, it, vi } from 'vitest';
import { Sound, wanted } from '../src/audio';
import type { Ask, Made } from '../src/audio/worker';
import type { Player, World } from '../src/sim/game';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
// Which sound it is does not matter here, only their order.
vi.mock('../src/audio/bank', async (real) => ({ ...await real<object>(), render: () => new Float32Array(400) }));

/** The worker that speaks, and all it sends back, in order. */
async function mouth(): Promise<{ ask(m: Ask): void; sent: string[]; until(so: () => boolean): Promise<void> }> {
  const sent: string[] = [];
  const self = { name: 'small mouth', onmessage: (_: { data: Ask }) => undefined as void, postMessage: (m: Made) => void sent.push(m.t === 'sound' ? m.name.slice(-1) : m.t === 'got' ? `got ${m.need}` : m.t) };
  vi.stubGlobal('self', self);
  await import('../src/audio/worker');
  // A message waits its turn behind whatever is due already, as in a browser.
  return { sent, ask: (data) => void setTimeout(() => self.onmessage({ data })), until: async (so) => { for (let i = 0; !so(); i++) { if (i > 5000) throw new Error(`never: ${sent.join(' ')}`); await new Promise((d) => setTimeout(d)); } } };
}
const LOOKS = ['3', '0', '1', '2', '4', '5', '6', '7'];

it('speech asked for in the middle of eight voices comes after two sounds at most', async () => {
  const w = await mouth();
  LOOKS.forEach((k) => w.ask({ need: `throat${k}` }));
  await w.until(() => w.sent.length > 3);
  const before = w.sent.length;
  w.ask({ id: 1, text: 'One of you has sold the others.', mood: 1 });
  await w.until(() => w.sent.includes('said'));
  expect(w.sent.indexOf('said') - before).toBeLessThanOrEqual(2);
  await w.until(() => w.sent.includes('got throat7'));
});

it('voices are made one after the other, whoever speaks now before the rest, and nobody twice', async () => {
  const w = await mouth();
  LOOKS.forEach((k) => w.ask({ need: `throat${k}` }));
  await w.until(() => w.sent.length > 1);
  w.ask({ need: 'throat6', soon: true });
  w.ask({ need: 'throat3', soon: true });
  await w.until(() => w.sent.includes('got throat7'));
  const order = w.sent.map((s) => s.slice(-1)).filter((k, i, all) => k !== all[i - 1]);
  expect(order).toEqual(['3', '6', '0', '1', '2', '4', '5', '7']);
  expect(w.sent.filter((s) => s.startsWith('got'))).toHaveLength(8);
});

it('asks for your own voice first and the others last', () => {
  const players = [4, 2, 7].map((look) => ({ look })) as Player[];
  const list = [...new Set(wanted({ players, killerLook: 'clown', kegs: [], items: [] } as unknown as World, players[1]))];
  expect(list).toEqual(['throat2', 'clown', 'blast', 'musket', 'throat4', 'throat7']);
});

it('whoever calls out in the waiting room gets their voice at once, though it was asked for already', () => {
  const told: unknown[] = [];
  vi.stubGlobal('Worker', class { postMessage(m: unknown) { told.push(m); } terminate() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('document', { addEventListener: () => undefined });
  vi.stubGlobal('setInterval', () => 0);
  vi.stubGlobal('setTimeout', () => 0);
  const sound = new Sound();
  sound.need('throat1', 'throat5');
  sound.call(0, '5', 1);
  expect(told).toEqual([{ need: 'throat1' }, { need: 'throat5' }, { need: 'throat5', soon: true }]);
});
