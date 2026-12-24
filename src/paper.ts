/** The bare paper of the map, before roads and jungle: millions of small sums, done on another thread (paper.worker.ts). */
import { clamp, noise, smooth } from './sim/exact';

/** Picture points per metre of the painted island. */
export const FINE = 2;
export interface Ground { edge: number; grid: number; heights: Float32Array }

/** Mixes into `a`: this runs millions of times. */
const mix = (a: number[], b: number[], t: number) => {
  for (let i = 0; i < 3; i++) a[i] += (b[i] - a[i]) * t;
};
const ramp = (v: number, from: number, to: number) => smooth(clamp((v - from) / (to - from), 0, 1));
const LAND_LIGHT = [238, 224, 184];

/** In small steps, for browsers where the page has to do it itself. */
export function* colourPaper({ edge: EDGE, grid: GRID, heights: HEIGHTS }: Ground): Generator<undefined, Uint8ClampedArray<ArrayBuffer>> {
  const size = Math.ceil(EDGE * 2 * FINE);
  const data = new Uint8ClampedArray(size * size * 4);
  // As `landHeight` in island.ts, which is not here.
  const heightAt = (x: number, z: number): number => {
    const gx = clamp(x + EDGE, 0, GRID - 1.001);
    const gz = clamp(z + EDGE, 0, GRID - 1.001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const [u, v, at] = [gx - i, gz - j, j * GRID + i];
    return (HEIGHTS[at] * (1 - u) + HEIGHTS[at + 1] * u) * (1 - v) + (HEIGHTS[at + GRID] * (1 - u) + HEIGHTS[at + GRID + 1] * u) * v;
  };
  const [paper, stain, wash, sea, ink] = [[217, 196, 152], [190, 160, 112], [150, 152, 98], [142, 163, 158], [70, 47, 35]];
  const color = [0, 0, 0];
  const heights = new Float32Array(size * size);
  const back = Math.round(1.5 * FINE) * (size + 1);
  for (let i = 0; i < size * size; i++) {
    if (i % (size * 4) === 0) yield;
    heights[i] = heightAt((i % size) / FINE - EDGE, Math.floor(i / size) / FINE - EDGE);
    const x = (i % size) / FINE - EDGE;
    const z = Math.floor(i / size) / FINE - EDGE;
    const h = heights[i];
    const cloud = noise(x / 21 + 90, z / 21 + 40);
    color[0] = paper[0];
    color[1] = paper[1];
    color[2] = paper[2];
    mix(color, stain, cloud * 0.55);
    if (h < 0) {
      // Blue by the shore, fading out to bare paper, with rings of waves.
      mix(color, sea, 0.8 * ramp(h, -5.5, -0.2) + 0.12);
      for (const [deep, strong] of [[-0.75, 0.5], [-1.5, 0.32], [-2.4, 0.18]]) mix(color, ink, strong * clamp(1 - Math.abs(h - deep + (cloud - 0.5) * 0.35) / 0.11, 0, 1));
    } else {
      const slope = h - (heights[i - back] ?? h);
      mix(color, wash, ramp(h, 1.2, 2.2) * (0.5 + cloud * 0.35));
      mix(color, slope < 0 ? ink : LAND_LIGHT, clamp(Math.abs(slope) * 0.32, 0, 0.42));
    }
    // The shore itself is one firm line.
    mix(color, ink, 0.95 * clamp(1.5 - Math.abs(h) / 0.1, 0, 1));
    data[i * 4] = color[0];
    data[i * 4 + 1] = color[1];
    data[i * 4 + 2] = color[2];
    data[i * 4 + 3] = 255;
  }
  return data;
}
