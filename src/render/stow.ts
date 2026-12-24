/**
 * Large lists of numbers that only the graphics card needs. Once it has them the browser keeps the page's copy outside the page,
 * where it does not count towards what a phone allows one, and they come back only when the card has lost its memory.
 */
import * as THREE from 'three';
import { PLAIN } from './quality';

interface Stowed { mesh: THREE.Mesh; lists: Map<THREE.BufferAttribute, Blob> }
const all = new Set<Stowed>();
const nothing = () => undefined;

/** One at a time and between pictures, because each has to be copied once. */
let line: Promise<unknown> = Promise.resolve();
const soon = (work: () => void) => (line = line.then(() => new Promise<void>((done) => setTimeout(() => { work(); done(); }, 30))));

/** `names`: lists of this mesh that nobody reads or changes any more. */
export function stow(mesh: THREE.Mesh, names: readonly string[]): void {
  if (!PLAIN || typeof document === 'undefined') return;
  const it: Stowed = { mesh, lists: new Map() };
  all.add(it);
  mesh.geometry.addEventListener('dispose', () => void all.delete(it));
  for (const name of names) watch(it, mesh.geometry.attributes[name] as THREE.BufferAttribute);
}
function watch(it: Stowed, list: THREE.BufferAttribute): void {
  list.onUpload(() => {
    list.onUpload(nothing);
    const { array } = list;
    void soon(() => {
      // Another island by now, or the card has lost it again.
      if (!all.has(it) || lost) return watch(it, list);
      if (!it.lists.has(list)) it.lists.set(list, new Blob([array as Float32Array<ArrayBuffer>]));
      list.array = new Float32Array(0);
    });
  });
}

let lost = false;
async function back(it: Stowed): Promise<void> {
  const away = [...it.lists].filter(([list]) => !list.array.length);
  const read = await Promise.all(away.map(async ([list, blob]) => [list, new Float32Array(await blob.arrayBuffer())] as const));
  for (const [list, array] of read) {
    list.array = array;
    watch(it, list);
  }
  it.mesh.visible = true;
}
if (typeof document !== 'undefined') {
  document.addEventListener('webglcontextlost', () => {
    lost = true;
    // Not drawn before its lists are here again.
    for (const it of all) if ([...it.lists.keys()].some((list) => !list.array.length)) it.mesh.visible = false;
  }, true);
  document.addEventListener('webglcontextrestored', () => {
    lost = false;
    for (const it of all) if (!it.mesh.visible) back(it).catch((e) => console.error('A shape did not come back', e));
  }, true);
}
