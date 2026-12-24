/** Whether anything stands in front of a name, asked of the graphics card, which knows every leaf. The answer comes a picture or two later. */
import * as THREE from 'three';

/** Nothing is drawn: what passes this test is what lies BEHIND something else. */
const BEHIND = new THREE.SpriteMaterial({ colorWrite: false, depthWrite: false, depthFunc: THREE.GreaterDepth, transparent: true, fog: false });
/** So long a name stays away after the last leaf, in seconds. */
const CALM = 0.2;
/** A card that never answers changes nothing: after so many pictures the name is shown as if nobody had asked. */
const PATIENCE = 90;

export class Covered {
  /** Where the name is, and as big as its letters. */
  readonly plate = new THREE.Sprite(BEHIND);
  private query: WebGLQuery | null = null;
  private asked = false;
  private asking = false;
  private pictures = 0;
  private clear = 0;

  constructor(camera: THREE.Camera) {
    this.plate.visible = false;
    this.plate.onBeforeRender = (renderer, _scene, by) => {
      if (this.asked || by !== camera) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      this.query ??= gl.createQuery();
      if (!this.query) return;
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, this.query);
      this.asking = true;
    };
    this.plate.onAfterRender = (renderer) => {
      if (!this.asking) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      gl.endQuery(gl.ANY_SAMPLES_PASSED);
      this.asking = false;
      this.asked = true;
      this.gl = gl;
    };
  }
  private gl?: WebGL2RenderingContext;

  /** Every picture. `wanted`: the name would be shown if nothing were in the way. True when it is whole. */
  whole(wanted: boolean, dt: number): boolean {
    this.plate.visible = wanted;
    if (!wanted) {
      this.clear = this.pictures = 0;
      return false;
    }
    const { gl, query } = this;
    if (this.asked && gl && query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
      const covered = !!gl.getQueryParameter(query, gl.QUERY_RESULT);
      this.asked = false;
      this.pictures = 0;
      this.clear = covered ? 0 : Math.max(this.clear, 1e-6);
    } else if (++this.pictures > PATIENCE) {
      // Also after the card was reset: the old question is lost.
      this.query = null;
      this.asked = false;
      this.pictures = 0;
      this.clear = CALM;
    }
    if (this.clear > 0) this.clear += dt;
    return this.clear >= CALM;
  }
}
