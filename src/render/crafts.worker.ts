/** Makes the shapes of plants, rocks and animals off to the side. They are the same on every island, and together they stop an old computer for seconds. */
import type * as THREE from 'three';
import { makeBeast, type Beast } from './beasts';
import { plantOf, type Plant } from './plants';

export type Craft = { plant: Plant; far: boolean } | { beast: Beast; rough: boolean };
/** A finished shape as plain lists. */
export interface Made { lists: [name: string, data: THREE.TypedArray, size: number, normalized: boolean][]; index?: THREE.TypedArray; range: [number, number]; shade?: [number, number] }

export function pack(g: THREE.BufferGeometry): Made {
  return {
    lists: Object.entries(g.attributes).map(([name, a]) => [name, a.array as THREE.TypedArray, a.itemSize, a.normalized]),
    index: g.index?.array as THREE.TypedArray | undefined, range: [g.drawRange.start, g.drawRange.count], shade: g.userData.shade,
  };
}
if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self) self.onmessage = async ({ data: { plain, jobs } }: MessageEvent<{ plain: boolean; jobs: Craft[] }>) => {
  for (const job of jobs) {
    const made = pack('plant' in job ? plantOf(job.plant, job.far, plain) : makeBeast(job.beast, job.rough, plain));
    const lists = new Set([...made.lists.map((l) => l[1].buffer), ...(made.index ? [made.index.buffer] : [])]);
    (self as unknown as Worker).postMessage({ job, made }, [...lists] as ArrayBuffer[]);
  }
};
