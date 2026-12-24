/** The painted clothes, as a picture that is empty until the worker has painted it. */
import * as THREE from 'three';
import type { Outfit } from './outfits';
import { PLAIN } from './quality';
import { strokes } from './strokes';

let worker: Worker | undefined;
/** The worker did not load: the page paints everything itself. */
let alone = false;
const waiting = new Map<string, (picture?: ImageData) => void>();

/** Painted, and sent to the graphics card, which then has the only copy. When it loses its memory they are painted again. */
const sent = new Map<THREE.Texture, () => void>();
if (typeof document !== 'undefined') {
  // Nothing empty is sent meanwhile.
  document.addEventListener('webglcontextlost', () => { for (const map of sent.keys()) Object.assign(map, { version: 0 }); }, true);
  document.addEventListener('webglcontextrestored', () => { for (const paint of sent.values()) paint(); }, true);
}

function start(): void {
  worker = new Worker(new URL('./clothes.worker.ts', import.meta.url), { type: 'module', name: 'clothes' });
  worker.onmessage = ({ data }: MessageEvent<{ key: string; picture?: ImageData }>) => answer(data.key, data.picture);
  worker.onerror = () => {
    alone = true;
    for (const key of [...waiting.keys()]) answer(key);
  };
}
function answer(key: string, picture?: ImageData): void {
  waiting.get(key)?.(picture);
  waiting.delete(key);
}

export function clothesOf(key: string, outfit: Outfit): [map: THREE.Texture | null, painted: Promise<void> | undefined] {
  if (!outfit.paint) return [null, undefined];
  const map = new THREE.DataTexture(null, 1, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = map.flipY = true;
  map.unpackAlignment = 4;
  const paint = () => new Promise<ImageData | undefined>((done) => {
    if (alone) return done(undefined);
    waiting.set(key, done);
    if (!worker) start();
    worker!.postMessage({ key, plain: PLAIN });
  }).then((picture) => {
    const { width, height, data } = picture ?? strokes(outfit, (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), PLAIN);
    map.image = { width, height, data: new Uint8Array(data.buffer) };
    map.needsUpdate = true;
  });
  map.onUpdate = () => {
    map.image = { width: map.image.width, height: map.image.height, data: null };
    sent.set(map, paint);
  };
  return [map, paint()];
}
