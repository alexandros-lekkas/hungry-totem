/** Works out where things are only for what shows, and only when something moved: the same matrices as three.js makes, without doing all of them again for every picture. */
import * as THREE from 'three';

/** `placed`: place, turn and size its matrix was made from. `moves` counts its changes, `after` those of what it hangs on. */
type Kept = THREE.Object3D & { placed?: Float64Array; moves?: number; after?: number; on?: THREE.Object3D | null };
const plain = THREE.Object3D.prototype.updateMatrixWorld;

/** One thing and all that shows on it. */
export function settle(o: Kept): void {
  // Skinned meshes and cameras have more to do.
  if (o.updateMatrixWorld !== plain) return o.updateMatrixWorld(true);
  const parent = o.parent as Kept | null;
  if (o.matrixAutoUpdate) {
    const { position: p, quaternion: q, scale: s } = o;
    const k = (o.placed ??= new Float64Array(10).fill(NaN));
    if (k[0] !== p.x || k[1] !== p.y || k[2] !== p.z || k[3] !== q.x || k[4] !== q.y || k[5] !== q.z || k[6] !== q.w || k[7] !== s.x || k[8] !== s.y || k[9] !== s.z) {
      k[0] = p.x; k[1] = p.y; k[2] = p.z; k[3] = q.x; k[4] = q.y; k[5] = q.z; k[6] = q.w; k[7] = s.x; k[8] = s.y; k[9] = s.z;
      o.updateMatrix();
    }
  }
  const after = parent?.moves ?? 0;
  if (o.matrixWorldNeedsUpdate || o.moves === undefined || o.after !== after || o.on !== parent) {
    if (o.matrixWorldAutoUpdate) {
      if (parent) o.matrixWorld.multiplyMatrices(parent.matrixWorld, o.matrix);
      else o.matrixWorld.copy(o.matrix);
    }
    o.matrixWorldNeedsUpdate = false;
    o.moves = (o.moves ?? 0) + 1;
    o.after = after;
    o.on = parent;
  }
  const { children } = o;
  // Whoever is hidden, or lost in the mist, works itself out when it comes back.
  for (let i = 0; i < children.length; i++) if (children[i].visible && !children[i].userData.gone) settle(children[i]);
}

/** From now on this scene is worked out that way. */
export function thriftyScene(scene: THREE.Scene): void {
  scene.updateMatrixWorld = () => {
    for (const o of scene.children) if (o.visible) settle(o);
  };
}
