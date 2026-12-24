/** The microphone is small in the film until somebody speaks. Whoever can be heard always sees that, and M only ever mutes. */
// @ts-expect-error node is there when tests run
import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/render/quality', () => ({ PLAIN: false }));

const part = () => {
  const p: Record<string, unknown> = { dataset: {}, style: { setProperty() {} }, hidden: false, classList: { toggle() {}, contains: () => false } };
  for (const f of ['append', 'before', 'after', 'addEventListener', 'setAttribute']) p[f] = () => undefined;
  return p;
};
const body = part();
let badge: { dataset: { there?: string } };
let voice: { step(): void; turn(on: boolean): void; on: boolean; muted: boolean; pressing: boolean; mouth: { talking: boolean } };
let choose: (what: 'push', to: boolean) => void;
let classes = new Set<string>();
let on: Record<string, ((e: object) => void)[]>;
const fire = (name: string, e: object) => on[name]?.forEach((run) => run({ target: null, ...e }));
const after = (ms: number) => { vi.advanceTimersByTime(ms); voice.step(); return badge.dataset.there; };

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  classes = new Set();
  on = {};
  Object.assign(body, { classList: { toggle() {}, contains: (c: string) => classes.has(c) } });
  const made: Record<string, unknown>[] = [];
  vi.stubGlobal('document', { hidden: false, body, getElementById: part, addEventListener() {}, createElement: () => { made.push(part()); return made.at(-1); } });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', (name: string, run: (e: object) => void) => void (on[name] ??= []).push(run));
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  vi.stubGlobal('navigator', {});
  ({ choose } = (await import('../src/settings')) as unknown as { choose: typeof choose });
  const { Voice } = await import('../src/voice');
  for (const f of ['show', 'send', 'meet', 'watchStart', 'wake', 'begin']) vi.spyOn(Voice.prototype as unknown as Record<string, () => void>, f).mockReturnValue(undefined);
  const room = {};
  voice = Object.assign(new Voice({ talkers: new Set(), dip() {}, around: () => ({ lobby: { room, who: [] } }) } as unknown as ConstructorParameters<typeof Voice>[0]), { on: true, room, mouth: { talking: false, level: 0, listen() {} } }) as unknown as typeof voice;
  badge = made.find((b) => b.id === 'mic') as typeof badge;
});

it('comes with a voice, stays for a breath and goes again', () => {
  expect(after(5000)).toBe('false');
  voice.mouth.talking = true;
  expect(after(50)).toBe('true');
  voice.mouth.talking = false;
  expect(after(1000)).toBe('true');
  expect(after(1000)).toBe('false');
});

it('stays for whoever holds it to talk on a phone', () => {
  choose('push', true);
  expect(after(5000)).toBe('false');
  classes.add('fingers');
  expect(after(50)).toBe('true');
});

it('can only be muted with M, and only while the film or the show plays', () => {
  after(100);
  fire('pointerdown', {});
  after(2000);
  const press = (code: string) => { fire('keydown', { code, key: code }); fire('keyup', { code, key: code }); return voice.muted; };
  expect(press('KeyM')).toBe(false);
  for (const film of ['reeling', 'showing']) {
    classes = new Set([film]);
    expect([press('KeyM'), press('KeyM'), press('KeyT'), press('KeyT'), press('KeyT')]).toEqual([true, true, false, true, false]);
  }
  // With voice off it asks for no microphone.
  voice.on = false;
  const turn = vi.spyOn(voice, 'turn');
  press('KeyM');
  expect(turn).not.toHaveBeenCalled();
});

it('holds nothing open with M when the film ends under the finger', () => {
  choose('push', true);
  classes = new Set(['reeling']);
  fire('keydown', { code: 'KeyM', key: 'm' });
  expect(voice.pressing).toBe(false);
  classes.clear();
  fire('keyup', { code: 'KeyM', key: 'm' });
  after(300);
  expect(voice.pressing).toBe(false);
});

it('is small in the film, open or muted, and only gone for whoever has none or holds to talk', () => {
  const css: string = readFileSync('src/voice.css', 'utf8');
  expect(css).toContain('body:is(.reeling, .showing) #mic:not([data-there=true]) { scale: 0.6; opacity: 0.75; }');
  // Above the film, which lies over everything else.
  expect(css).toMatch(/#mic#mic \{ z-index: 7;/);
  expect(css).toContain('#mic:is(.off, .deaf, .waits, .asks):not([data-there=true]) { visibility: hidden; }');
});
