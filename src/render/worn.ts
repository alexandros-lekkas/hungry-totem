/**
 * Three keeps every material with a shader of its own in a list, until it is told to let go. Each island and each match brings
 * new ones. They are let go only once the new ones are drawn: the last of a kind takes its finished shader with it, and to
 * build that again would stop the page.
 */
import * as THREE from 'three';

export class Worn {
  private old = new Set<THREE.ShaderMaterial>();

  /** Before something is taken out of the scene. It may still be in use elsewhere: `free` finds out. */
  note(root: THREE.Object3D): void {
    each(root, (m) => this.old.add(m));
  }

  /** Lets go of all that was noted and is in none of these any more. */
  free(...roots: THREE.Object3D[]): number {
    for (const root of roots) each(root, (m) => this.old.delete(m));
    const { size } = this.old;
    for (const m of this.old) m.dispose();
    this.old.clear();
    return size;
  }
}

function each(root: THREE.Object3D, what: (m: THREE.ShaderMaterial) => void): void {
  root.traverse((o) => {
    for (const m of [(o as THREE.Mesh).material].flat()) if (m instanceof THREE.ShaderMaterial) what(m);
  });
}
