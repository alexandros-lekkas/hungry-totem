import { afterEach, describe, expect, it, vi } from 'vitest';
import { Voice } from '../src/voice';

const anything = (): unknown => new Proxy(function () { /* nothing */ }, { get: (_, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : anything()), apply: () => anything(), construct: () => anything() as object, set: () => true });
const soon = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

describe('a microphone that was busy', () => {
  afterEach(() => void vi.unstubAllGlobals());
  it('is taken again when the page is looked at again, and one that was refused is not asked for', async () => {
    for (const [name, asks] of [['NotReadableError', 1], ['NotAllowedError', 0]] as const) {
      const on = new Map<string, () => void>();
      const nothing = anything() as object;
      vi.stubGlobal('document', new Proxy(nothing, { get: (_, k) => (k === 'hidden' ? false : k === 'addEventListener' ? (type: string, f: () => void) => on.set(type, f) : (nothing as Record<string | symbol, unknown>)[k]) }));
      for (const n of ['addEventListener', 'requestAnimationFrame', 'setInterval']) vi.stubGlobal(n, () => 0);
      for (const n of ['AudioContext', 'GainNode', 'AnalyserNode', 'DynamicsCompressorNode', 'MediaStreamAudioSourceNode', 'MediaStream']) vi.stubGlobal(n, anything());
      let busy = false;
      let asked = 0;
      const track = () => ({ kind: 'audio', readyState: 'live', enabled: true, onended: undefined as (() => void) | undefined, stop: () => undefined });
      let last = track();
      vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => { asked++; if (busy) throw Object.assign(new Error(name), { name }); last = track(); return { getAudioTracks: () => [last], getTracks: () => [last] }; } } });
      const voice = new Voice({ around: () => ({ playing: false }), dip: () => undefined, see: () => ({ x: 0, y: 0, behind: false }), talkers: new Set() });
      Object.assign(voice, { room: {}, on: true, wokeAt: 1 });
      voice.turn(true);
      await soon();
      expect(voice.insides.mic).toBe(last);
      // The phone rings: the microphone ends, and the call has it now.
      busy = true;
      last.readyState = 'ended';
      last.onended!();
      await soon();
      expect(voice.insides.mic).toBeUndefined();
      // Hung up, and back to the page.
      busy = false;
      asked = 0;
      on.get('visibilitychange')!();
      await soon();
      expect(asked, name).toBe(asks);
      expect(!!voice.insides.mic, name).toBe(!!asks);
    }
  });
});
