/** Makes every sound away from the main thread, so the game never waits for them. */
import { BANK, only, order, render, rest } from './bank';
import { RATE, bright, seeded, thinned, type Wave } from './dsp';
import { Shelf, pack, unpack, type Kept } from './shelf';
import { speak } from './voice';

export type Ask = { id: number; text: string; mood: number } | { need: string; soon?: boolean } | { ease: boolean }
export type Made = { t: 'sound'; name: string; take: number; rate: number; wave: Wave } | { t: 'said'; id: number; wave: Wave; beats: number[]; open: Float32Array<ArrayBuffer> } | { t: 'done' } | { t: 'got'; need: string };

const post = (m: Made) => (self as unknown as Worker).postMessage(m, 'wave' in m ? [m.wave.buffer as ArrayBuffer] : []);
const breathe = (ms = 0) => new Promise((done) => setTimeout(done, ms));
/** A match goes on, on a machine that has little to spare: pictures and speakers come first. */
let ease = false;

/** A promise that fails tells nobody. Thrown again out here it reaches the page, which starts another worker. */
const broken = (e: unknown) => { setTimeout(() => { throw e; }); };

self.onmessage =(e: MessageEvent<Ask>) => {
  if ('ease' in e.data) { ease = e.data.ease; return; }
  if ('need' in e.data) { line(e.data.need, e.data.soon); return; }
  const { wave, beats, open } = speak(e.data.text, seeded(e.data.id * 7919 + e.data.text.length), e.data.mood);
  post({ t: 'said', id: e.data.id, wave, beats, open });
};

/** A phone gets two takes of each sound, without the top octave its speaker cannot play anyway. */
const small = self.name.startsWith('small');
/** Built files carry a fingerprint of their contents in their name. Without one, nobody could tell old sounds from new. */
const mine = /-[\w-]{8}\.js$/.exec(self.location?.pathname ?? '') ? `${self.location.pathname} ${small ? 'small' : 'all'}` : '';
/** What is asked for is made one after the other: the totem's line then waits for one sound at most, not for one of everybody's. */
const wants: string[] = [];
const begun = new Set<string>();
let busy = false;
function line(what: string, soon = false): void {
  const at = wants.indexOf(what);
  if (at < 0 && begun.has(what)) return;
  if (at >= 0) { if (!soon) return; wants.splice(at, 1); }
  begun.add(what);
  if (soon) wants.unshift(what); else wants.push(what);
  if (!busy) serve().catch(broken);
}
async function serve(): Promise<void> {
  busy = true;
  for (let what; (what = wants.shift()); ) await rare(what);
  busy = false;
}
/** Sounds only this night needs, made when it has come. Speech may ask in between. */
async function rare(what: string): Promise<void> {
  const list = Object.keys(BANK).filter((n) => only(n) === what).flatMap((n) => Array.from({ length: Math.min(small ? 2 : 9, BANK[n].takes ?? 1) }, (_, k): [string, number] => [n, k]));
  const shelf = mine ? await (rares ??= Shelf.open(mine)) : undefined;
  const kept = await shelf?.rare(what);
  if (kept?.length === list.length) for (const k of kept) post({ t: 'sound', name: k.name, take: k.take, rate: k.rate, wave: unpack(k) });
  else {
    const made: Kept[] = [];
    await make(list, shelf && made);
    void shelf?.keep(what, made);
  }
  post({ t: 'got', need: what });
}
let rares: Promise<Shelf | undefined> | undefined;
/** One sound, thin enough for what it holds. */
function made(name: string, take: number): Extract<Made, { t: 'sound' }> {
  const wave = render(name, take, seeded(take * 101 + name.length * 13 + name.charCodeAt(0) * 7 + name.charCodeAt(name.length - 1)));
  const by = BANK[name].dull || !bright(wave) ? 2 : small ? 1.5 : 1;
  return { t: 'sound', name, take, rate: RATE / by, wave: thinned(wave, by, !!BANK[name].loop) };
}
async function make(list: [name: string, take: number][], keep?: Kept[]): Promise<void> {
  for (const [name, take] of list) {
    const from = performance.now();
    const m = made(name, take);
    keep?.push(pack(name, take, m.rate, m.wave));
    post(m);
    await breathe(ease ? Math.min(1500, (performance.now() - from) * rest(name, take)) : 0);
  }
}

/** Only one tab at a time fills the shelf. It keeps the lock until its worker is done with. */
const alone = () => new Promise<boolean>((yes) => {
  const locks = (navigator as { locks?: LockManager }).locks;
  if (!locks) { yes(true); return; }
  locks.request('totem-sounds', { ifAvailable: true }, (lock) => { yes(!!lock); return lock ? new Promise<void>(() => undefined) : undefined; }).catch(() => yes(true));
});

const BATCH = 24;
/** Everything, from the last visit if this browser still has it. */
async function all(): Promise<void> {
  const list = order(small ? 2 : 99);
  let shelf = mine ? await Shelf.open(mine) : undefined;
  let from = 0;
  if (shelf && (await shelf.full().catch(() => 0)) === list.length) {
    for (; from < list.length; from += BATCH) {
      const kept = await shelf.read(from, Math.min(list.length, from + BATCH)).catch(() => undefined);
      if (kept?.length !== Math.min(BATCH, list.length - from)) break;
      for (const k of kept) post({ t: 'sound', name: k.name, take: k.take, rate: k.rate, wave: unpack(k) });
    }
    // Part of it may be gone. The rest is made below and put back in its place.
    if (from >= list.length) return;
    if (!(await alone())) shelf = undefined;
  } else if (!(await alone()) || !(await shelf?.empty())) shelf = undefined;
  for (; from < list.length; from += BATCH) {
    const batch: Kept[] = [];
    await make(list.slice(from, from + BATCH), shelf && batch);
    if (shelf && !(await shelf.write(from, batch))) shelf = undefined;
  }
  await shelf?.finish(list.length);
}
if (!self.name.endsWith('mouth')) all().then(() => post({ t: 'done' })).catch(broken);
