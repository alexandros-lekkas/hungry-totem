/** The part of meshoptimizer that comes with Three.js, which thin.worker.ts uses. */
declare module 'three/addons/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    simplifyWithAttributes(
      index: Uint32Array, positions: Float32Array, positionStride: number, attributes: Float32Array, attributeStride: number, weights: number[],
      lock: Uint8Array | null, targetCount: number, targetError: number, flags?: ('LockBorder' | 'Sparse' | 'ErrorAbsolute' | 'Prune' | 'Regularize' | 'Permissive')[],
    ): [Uint32Array, number];
  };
}
