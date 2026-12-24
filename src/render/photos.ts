/** The evenings before (src/album.ts), on a string by the camp fire: one shape for string and pegs, one picture for all the photographs. */
import * as THREE from 'three';
import { Clay, clayed } from './clay';
import { PLANKS, SMOOTH } from './patterns';

/** Size of one photograph as it is kept, and of the paper round it. */
export const PHOTO: [w: number, h: number] = [480, 320];
const EDGE = 18;
const [CELL_W, CELL_H] = [PHOTO[0] + EDGE * 2, PHOTO[1] + EDGE * 2];
type P3 = [number, number, number];
/** Where they hang: the upper right corner, and metres across. The newest is large enough to find yourself in it, the older two hang beside it, one under the other. */
const PLACES: { at: P3; wide: number; lean: number }[] = [{ at: [0.05, 4.75, -1.4], wide: 2.5, lean: 0.035 }, { at: [-2.6, 4.78, -1.4], wide: 1.15, lean: -0.06 }, { at: [-2.62, 3.88, -1.4], wide: 1.15, lean: 0.05 }];
/** From somewhere in the leaves, past the photographs, into the hair of the stone. */
const STRING: P3[] = [[-7.5, 5.5, -1.7], [-3.8, 4.84, -1.42], [0.1, 4.8, -1.42], [1, 6.9, -7]];

export function hangPhotos(pictures: readonly string[]): THREE.Group {
  const n = Math.min(pictures.length, PLACES.length);
  const root = new THREE.Group();
  const clay = new Clay(41);
  STRING.slice(1).forEach((b, i) => clay.beam(STRING[i], b, 0.024, 0.024, { color: '#a8946c', pattern: SMOOTH }));
  const ACROSS = 6;
  const [place, uv, index]: number[][] = [[], [], []];
  for (let i = 0; i < n; i++) {
    const { at: [right, top, z], wide, lean } = PLACES[i];
    const high = (wide * CELL_H) / CELL_W;
    /** From the middle of its upper edge. Hangs a little crooked, and the paper has curled. */
    const at = (x: number, y: number, out = 0): P3 => [
      right - wide / 2 + x * Math.cos(lean) - y * Math.sin(lean), top + x * Math.sin(lean) + y * Math.cos(lean),
      z + out + 0.05 * wide * (1 - Math.cos((x / wide) * Math.PI)) + 0.04 * (y / high) ** 2,
    ];
    const first = place.length / 3;
    for (let r = 0; r <= ACROSS; r++) for (let c = 0; c <= ACROSS; c++) {
      place.push(...at((c / ACROSS - 0.5) * wide, (-r / ACROSS) * high));
      uv.push(c / ACROSS, 1 - (i + r / ACROSS) / n);
      if (r < ACROSS && c < ACROSS) {
        const q = first + r * (ACROSS + 1) + c;
        index.push(q, q + ACROSS + 1, q + 1, q + 1, q + ACROSS + 1, q + ACROSS + 2);
      }
    }
    for (const x of [-0.36, 0.36]) {
      // The lowest hangs from the one above it.
      if (i === 2) clay.beam(at(x * wide, 0, 0.02), at(x * wide, 0.16, 0.02), 0.016, 0.016, { color: '#a8946c', pattern: SMOOTH });
      clay.beam(at(x * wide, 0.06, 0.02), at(x * wide, -0.08, 0.02), 0.045, 0.06, { color: '#c49a60', pattern: PLANKS });
    }
  }
  const string = new THREE.Mesh(clay.geometry(), clayed);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [CELL_W, CELL_H * n];
  const map = Object.assign(new THREE.CanvasTexture(canvas), { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 });
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#e9dcc0';
  c.fillRect(0, 0, canvas.width, canvas.height);
  pictures.slice(0, n).forEach((src, i) => {
    const image = new Image();
    image.onload = () => {
      c.drawImage(image, EDGE, CELL_H * i + EDGE, ...PHOTO);
      // The nights in them are dark: laid over itself like light, so that one sees who it is.
      c.globalCompositeOperation = 'screen';
      c.globalAlpha = 0.45;
      c.drawImage(image, EDGE, CELL_H * i + EDGE, ...PHOTO);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
      map.needsUpdate = true;
    };
    image.src = src;
  });
  const paper = new THREE.BufferGeometry();
  paper.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  paper.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  paper.setIndex(index);
  paper.computeVertexNormals();
  const photos = new THREE.Mesh(paper, new THREE.MeshStandardMaterial({ map, roughness: 0.75, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.6, side: THREE.DoubleSide }));
  root.add(string, photos);
  root.userData.dispose = () => { string.geometry.dispose(); paper.dispose(); map.dispose(); photos.material.dispose(); };
  return root;
}

/** The part of the last picture that has the people in it, in the shape of a photograph. Everything in pixels of the window. */
export function framed(people: { x: number; head: number; feet: number }[], w: number, h: number): [x: number, y: number, w: number, h: number] {
  const [pw, ph] = PHOTO;
  const most = Math.min(w, (h * pw) / ph);
  const seen = people.filter((p) => p.x > 0 && p.x < w && p.feet > 0 && p.head < h);
  if (!seen.length) return [(w - most) / 2, (h - (most * ph) / pw) / 2, most, (most * ph) / pw];
  const tall = Math.max(...seen.map((p) => p.feet - p.head));
  const [l, r] = [Math.min(...seen.map((p) => p.x)) - tall * 0.45, Math.max(...seen.map((p) => p.x)) + tall * 0.45];
  const [t, b] = [Math.min(...seen.map((p) => p.head)) - tall * 0.35, Math.max(...seen.map((p) => p.feet)) + tall * 0.3];
  const wide = Math.min(most, Math.max(r - l, ((b - t) * pw) / ph));
  const high = (wide * ph) / pw;
  const inside = (v: number, room: number) => Math.min(Math.max(0, v), room);
  return [inside((l + r) / 2 - wide / 2, w - wide), inside((t + b) / 2 - high / 2, h - high), wide, high];
}
