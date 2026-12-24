/** The shapes of plants, rocks and animals. A worker makes them while the menu comes up; what it has not made yet when it is needed, the page makes. */
import * as THREE from 'three';
import { BEASTS, makeBeast, type Beast } from './beasts';
import type { Craft, Made } from './crafts.worker';
import { hasFar, plantOf, type Plant } from './plants';
import { PLAIN } from './quality';

const nameOf = (job: Craft) => ('plant' in job ? `${job.plant} ${job.far}` : `${job.beast} ${job.rough}`);
const ready = new Map<string, THREE.BufferGeometry>();
/** What the camp behind the menu stands among comes first, the animals last. */
const PLANTS: Plant[] = ['boulder', 'jungle', 'tree', 'palm', 'fern', 'bush', 'rock', 'giant', 'flower', 'reeds', 'blades', 'thick', 'dead', 'stump', 'shroom'];
const jobs: Craft[] = [
  ...PLANTS.flatMap((plant): Craft[] => [{ plant, far: false }, ...(hasFar(plant) ? [{ plant, far: true }] : [])]),
  ...BEASTS.flatMap((beast): Craft[] => [{ beast, rough: false }, { beast, rough: true }]),
];
const waiting = new Map<string, { here: Promise<void>; done(): void }>();

export function unpacked({ lists, index, range, shade }: Made): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, data, size, normalized] of lists) g.setAttribute(name, new THREE.BufferAttribute(data, size, normalized));
  if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
  g.setDrawRange(...range);
  if (shade) g.userData.shade = shade;
  return g;
}

/** Milliseconds without a word from the worker before the page makes the rest. */
const PATIENCE = 8000;
let heard = 0;
let watch: ReturnType<typeof setInterval> | undefined;
let over = () => {};
if (typeof Worker !== 'undefined' && typeof document !== 'undefined') {
  for (const job of jobs) {
    let done = () => {};
    waiting.set(nameOf(job), { here: new Promise<void>((ok) => (done = ok)), done });
  }
  let worker: Worker | undefined;
  over = () => {
    worker?.terminate();
    for (const { done } of waiting.values()) done();
    waiting.clear();
  };
  try { worker = new Worker(new URL('./crafts.worker.ts', import.meta.url), { type: 'module', name: 'crafts' }); } catch { over(); }
  if (worker) worker.onmessage = ({ data: { job, made } }: MessageEvent<{ job: Craft; made: Made }>) => {
    heard = performance.now();
    const name = nameOf(job);
    ready.set(name, unpacked(made));
    waiting.get(name)?.done();
    waiting.delete(name);
    if (!waiting.size) over();
  };
  if (worker) worker.onerror = worker.onmessageerror = over;
  worker?.postMessage({ plain: PLAIN, jobs });
}

/** Resolves when this plant is made, near and far, or everything. At once when the worker is gone. */
export async function crafted(plant?: Plant): Promise<void> {
  if (!waiting.size) return;
  // Its file may never come. Somebody waits now, so from here on it has to say something now and then.
  const since = performance.now();
  watch ??= setInterval(() => {
    if (waiting.size && performance.now() - Math.max(heard, since) > PATIENCE) over();
    if (!waiting.size) clearInterval(watch);
  }, 500);
  await Promise.all(plant ? [false, true].map((far) => waiting.get(nameOf({ plant, far }))?.here) : [...waiting.values()].map((w) => w.here));
}
/** Each is handed out once: whoever asks keeps it. */
const take = (job: Craft, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  const g = ready.get(nameOf(job));
  ready.delete(nameOf(job));
  return g ?? make();
};
export const plantShape = (plant: Plant, far: boolean) => take({ plant, far }, () => plantOf(plant, far, PLAIN));
export const beastOf = (beast: Beast, rough: boolean) => take({ beast, rough }, () => makeBeast(beast, rough, PLAIN));
