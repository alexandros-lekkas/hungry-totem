/** Makes every sound away from the main thread, so the game never waits for them. */
import { BANK, only, order, render } from './bank';
import { RATE, bright, seeded, thinned, type Wave } from './dsp';
import { speak } from './voice';

export type Ask = { id: number; text: string; mood: number } | { need: string }
export type Made = { t: 'sound'; name: string; take: number; rate: number; wave: Wave } | { t: 'said'; id: number; wave: Wave; beats: number[] } | { t: 'done' } | { t: 'got'; need: string };

const post = (m: Made) => (self as unknown as Worker).postMessage(m, 'wave' in m ? [m.wave.buffer as ArrayBuffer] : []);
const breathe = () => new Promise((done) => setTimeout(done));

self.onmessage = (e: MessageEvent<Ask>) => {
  if ('need' in e.data) { void rare(e.data.need); return; }
  const { wave, beats } = speak(e.data.text, seeded(e.data.id * 7919 + e.data.text.length), e.data.mood);
  post({ t: 'said', id: e.data.id, wave, beats });
};

/** A phone gets two takes of each sound, without the top octave its speaker cannot play anyway. */
const small = self.name.startsWith('small');
/** Sounds only this night needs, made when it has come. Speech may ask in between. */
async function rare(what: string): Promise<void> {
  await make(Object.keys(BANK).filter((n) => only(n) === what).flatMap((n) => Array.from({ length: Math.min(small ? 2 : 9, BANK[n].takes ?? 1) }, (_, k): [string, number] => [n, k])));
  post({ t: 'got', need: what });
}
async function make(list = order(small ? 2 : 99)): Promise<void> {
  for (const [name, take] of list) {
    const wave = render(name, take, seeded(take * 101 + name.length * 13 + name.charCodeAt(0) * 7 + name.charCodeAt(name.length - 1)));
    const by = BANK[name].dull || !bright(wave) ? 2 : small ? 1.5 : 1;
    post({ t: 'sound', name, take, rate: RATE / by, wave: thinned(wave, by, !!BANK[name].loop) });
    await breathe();
  }
}
if (!self.name.endsWith('mouth')) void make().then(() => post({ t: 'done' }));
