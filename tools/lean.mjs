/**
 * Used by vite.config.ts: takes out of the physics engine what this game never asks for (soft bodies, vehicles, joints,
 * rays, saving itself), a quarter of what a browser has to download and read. Nothing is compiled again: a function that
 * nothing can reach any more becomes an empty one that stops the game if it is called after all, and every other
 * function, its number and all data stay byte for byte, so things fall exactly as before.
 */
import { lean as less } from 'three-speedrun/vite';

/** Doors of the engine that src/sim never opens. `_new` stays where a World makes one of its own. */
const UNUSED = [
  /^rawserializationpipeline_(?!new$)/, /^rawdeserializedworld_/, /^rawdebugrenderpipeline_(?!new$)/,
  /^rawkinematiccharactercontroller_/, /^rawcharactercollision_/, /^rawdynamicraycastvehiclecontroller_/, /^rawpidcontroller_/,
  /^rawsoftbody(builder|material|tearevent)_/, /^rawsoftrecoverysettings_/, /^rawsoftbodyset_(?!(new|len|contains|forEachSoftBodyHandle)$)/,
  /^rawgenericjoint_/, /^raw(impulse|multibody)jointset_(?!new$)/, /^rawbroadphase_(?!new$)/,
  // Questions about one shape, and shapes we do not use.
  /^rawshape_(cast|contact|contains|intersects|project)/, /^rawshape_(compound|cone$|convex|half[sS]pace|polyline|round(Cone|Convex|Cylinder|Triangle)|segment|tri|voxels)/,
  /^rawcolliderset_co(Cast|Contains|Intersects|Project|ContactCollider|ContactShape|CombineVoxelStates|PropagateVoxelChange|SetVoxel)/,
  /^rawcolliderset_createDeformableCollider$/,
];

/** @param {Uint8Array} file @returns {Uint8Array} */
export const lean = (file) => less(file, UNUSED);
