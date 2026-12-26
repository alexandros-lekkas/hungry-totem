/** On an iPhone everything sounds like a telephone call while the page asks for a microphone, so only those who have one pay for it. */
import { beforeEach, expect, it, vi } from 'vitest';

// It asks for the graphics card, which has nothing to do with this.
vi.mock('../src/render/quality', () => ({ PLAIN: false }));

let session: { type: string };
let answer: 'yes' | 'no';
let voice: { turn(on: boolean): void; take(): Promise<void>; problem: string; mic?: object };
const part = () => {
  const p: Record<string, unknown> = { dataset: {}, style: {}, hidden: false, classList: { toggle() {}, contains: () => false } };
  for (const f of ['append', 'before', 'after', 'addEventListener', 'setAttribute']) p[f] = () => undefined;
  return p;
};

beforeEach(async () => {
  vi.resetModules();
  // As the sound of the game leaves it before there is a room.
  session = { type: 'playback' };
  vi.stubGlobal('document', { hidden: false, body: part(), getElementById: part, addEventListener() {}, createElement: part });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('setInterval', () => 0);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  vi.stubGlobal('MediaStream', class { addTrack() {} removeTrack() {} });
  vi.stubGlobal('navigator', { audioSession: session, mediaDevices: { getUserMedia: async () => {
    // WebKit, MediaDevices.cpp.
    if (session.type !== 'auto' && session.type !== 'play-and-record') throw new DOMException('', 'InvalidStateError');
    if (answer === 'no') throw new DOMException('', 'NotAllowedError');
    return { getAudioTracks: () => [{ readyState: 'live', stop() {} }], getTracks: () => [] };
  } } });
  const { Voice } = await import('../src/voice');
  for (const name of ['show', 'send', 'step', 'tapMic']) vi.spyOn(Voice.prototype as unknown as Record<string, () => void>, name).mockReturnValue(undefined);
  // What it does for the first sound of friends, without the sound.
  vi.spyOn(Voice.prototype as unknown as { wake(): void }, 'wake').mockImplementation(() => void (session.type = 'play-and-record'));
  voice = Object.assign(new Voice({ around: () => ({}), dip() {}, talkers: new Set() } as unknown as ConstructorParameters<typeof Voice>[0]), { room: {} }) as unknown as typeof voice;
});
const settled = () => new Promise((done) => setTimeout(done, 5));

it('is no call for somebody who gave no microphone', async () => {
  answer = 'no';
  voice.turn(true);
  await settled();
  expect([voice.problem, session.type]).toEqual(['refused', 'playback']);
});
it('is one with a microphone, also when it was refused at first', async () => {
  answer = 'no';
  voice.turn(true);
  await settled();
  answer = 'yes';
  await voice.take();
  expect([voice.problem, !!voice.mic, session.type]).toEqual(['', true, 'play-and-record']);
});

it('keeps listening after a refusal without asking again in the next room', async () => {
  const memory = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => memory.get(key), setItem: (key: string, value: string) => memory.set(key, value) });
  const v = voice as typeof voice & { on: boolean; begin(): Promise<void>; end(): void };
  answer = 'no';
  v.turn(true);
  await settled();
  expect(v.on).toBe(true);
  expect(memory.get('voice')).toBe('');
  v.end();
  answer = 'yes';
  await v.begin();
  expect(v.mic).toBeUndefined();
  expect(session.type).toBe('playback');
  await v.take();
  expect(v.mic).toBeDefined();
  expect(memory.get('voice')).toBe('on');
});
