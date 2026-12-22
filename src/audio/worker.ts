/** Makes every sound away from the main thread, so the game never waits for them. */
import { BANK, order, render } from './bank';
import { RATE, seeded, thinned, type Wave } from './dsp';
import { speak } from './voice';

export interface Ask { id: number; text: string; mood: number }
export type Made = { t: 'sound'; name: string; take: number; rate: number; wave: Wave } | { t: 'said'; id: number; wave: Wave; beats: number[] } | { t: 'done' };

const post = (m: Made) => (self as unknown as Worker).postMessage(m, 'wave' in m ? [m.wave.buffer as ArrayBuffer] : []);
const breathe = () => new Promise((done) => setTimeout(done));

self.onmessage = (e: MessageEvent<Ask>) => {
  const { wave, beats } = speak(e.data.text, seeded(e.data.id * 7919 + e.data.text.length), e.data.mood);
  post({ t: 'said', id: e.data.id, wave, beats });
};

/** A phone gets two takes of each sound, without the top octave its speaker cannot play anyway. */
const small = self.name === 'small';
async function make(): Promise<void> {
  for (const [name, take] of order(small ? 2 : 99)) {
    const by = BANK[name].dull ? 2 : small ? 1.5 : 1;
    const wave = render(name, take, seeded(take * 101 + name.length * 13 + name.charCodeAt(0) * 7 + name.charCodeAt(name.length - 1)));
    post({ t: 'sound', name, take, rate: RATE / by, wave: thinned(wave, by, !!BANK[name].loop) });
    await breathe();
  }
  post({ t: 'done' });
}
if (self.name !== 'mouth') void make();
