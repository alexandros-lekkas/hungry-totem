/** Painted pictures that repeat over the ground, walls and plants. */
import * as THREE from 'three';

const NAMES = ['dirt', 'grass', 'sand', 'rock', 'stone', 'bricks', 'planks', 'bark', 'leaves', 'thatch'] as const;
const SIZE = 512;

/** White until they are painted. */
const tiles = new THREE.DataArrayTexture(new Uint8Array(4 * NAMES.length).fill(255), 1, 1, NAMES.length);
tiles.colorSpace = THREE.SRGBColorSpace;
tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
tiles.magFilter = THREE.LinearFilter;
tiles.minFilter = THREE.LinearMipmapLinearFilter;
tiles.generateMipmaps = true;
tiles.anisotropy = 4;
tiles.needsUpdate = true;
/** Pictures only vary the colour a model already has, so each is divided by its own average. */
const means = NAMES.map(() => new THREE.Color(1, 1, 1));

export const TILE_UNIFORMS = { tiles: { value: tiles }, means: { value: means } };

async function load(data: Uint8Array, name: string, layer: number): Promise<void> {
  const image = new Image();
  image.src = `/tex/${name}.webp`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(image, 0, 0, SIZE, SIZE);
  const pixels = c.getImageData(0, 0, SIZE, SIZE).data;
  data.set(pixels, layer * SIZE * SIZE * 4);
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 28) for (let k = 0; k < 3; k++) sum[k] += (pixels[i + k] / 255) ** 2.2;
  const n = pixels.length / 28;
  means[layer].setRGB(sum[0] / n, sum[1] / n, sum[2] / n, THREE.LinearSRGBColorSpace);
}

async function read(): Promise<Uint8Array> {
  const data = new Uint8Array(SIZE * SIZE * 4 * NAMES.length).fill(255);
  await Promise.allSettled(NAMES.map((name, layer) => load(data, name, layer)));
  return data;
}

/** The graphics card has them now, so the page lets go of its 10 MB. Out here, because a function keeps all that the one around it could see. */
function sent(): void {
  tiles.onUpdate = null;
  tiles.image = { data: null, width: SIZE, height: SIZE, depth: NAMES.length };
}

async function paint(): Promise<void> {
  const data = await read();
  // The white ones have another size.
  tiles.dispose();
  tiles.image = { data, width: SIZE, height: SIZE, depth: NAMES.length };
  tiles.needsUpdate = true;
  tiles.onUpdate = sent;
}

/** Without a picture a surface is just plain, so the game does not depend on them. */
export let tilesReady = paint();

// When the card loses its memory they are painted again. Nothing empty is sent meanwhile.
if (typeof document !== 'undefined') {
  document.addEventListener('webglcontextlost', () => { if (!tiles.image.data) Object.assign(tiles, { version: 0 }); }, true);
  document.addEventListener('webglcontextrestored', () => { if (!tiles.image.data) tilesReady = paint(); }, true);
}
