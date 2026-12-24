/** What the best quality puts in place of the game's own. Empty on all others: ultra.ts fills it before the first picture, and only comes when it is chosen. */
import type * as THREE from 'three';
import type { Post } from './post';

export interface Lit { scene: THREE.Scene; moon: THREE.DirectionalLight; ambient: THREE.HemisphereLight; fog: THREE.FogExp2; lights: THREE.PointLight[]; lanterns: THREE.Object3D[]; red: number }
export const LIFT: {
  post?: new (renderer: THREE.WebGLRenderer) => Post;
  /** The last word on the shader of everything that is not water or sky. */
  surface?: (shader: THREE.WebGLProgramParametersWithUniforms) => void;
  /** For people and killers: what their shader needs, and its last line. */
  folk?: string;
  skin?: (shader: THREE.WebGLProgramParametersWithUniforms) => void;
  /** Once, with the lamps still dark; then in every picture, after the game has set its own light. */
  lamps?: (lit: Lit) => void;
  light?: (lit: Lit) => void;
  sea?: (shader: THREE.WebGLProgramParametersWithUniforms) => void;
  /** Before the picture itself: what the water will show. */
  mirror?: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, water: THREE.Object3D, size: THREE.WebGLRenderTarget) => void;
} = {};
