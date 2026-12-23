/** Puts what quality.ts decides into effect: how many pixels, how smooth, and how often the moon's shadow is drawn. */
import * as THREE from 'three';
import type { Post } from './post';
import { quality } from './quality';

export class Fit {
  /** Set while a film is made: this many pixels, and no judging how fast the machine is. */
  size?: [number, number];
  /** The menu's part of the pixels, on a machine that cannot keep up. */
  share = 1;
  private done = -1;
  private frame = 0;
  private mark: WebGLSync | null = null;

  constructor(private renderer: THREE.WebGLRenderer, private moon: THREE.DirectionalLight, private post: Post | undefined, private canvas: HTMLCanvasElement) {}

  /** The page has a new size, or the picture gets more or fewer pixels. */
  resize(): void {
    const [w, h] = this.size ?? [innerWidth, innerHeight];
    const { shadow, samples } = quality.now;
    this.done = quality.version;
    this.renderer.setPixelRatio(this.size ? 1 : quality.ratio(w, h) * this.share);
    this.renderer.setSize(w, h, false);
    const { post, moon } = this;
    if (post && post.scene.samples !== samples) {
      post.scene.samples = samples;
      post.scene.dispose();
    }
    post?.resize(this.canvas.width, this.canvas.height);
    if (moon.shadow.mapSize.x === shadow) return;
    moon.shadow.mapSize.setScalar(shadow);
    moon.shadow.map?.dispose();
    moon.shadow.map = null;
    this.frame = 0;
  }

  /** How long the card takes: puts a mark after everything this frame draws, and looks when it gets there. */
  private clock(): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const from = performance.now();
    queueMicrotask(() => {
      if (this.mark || gl.isContextLost()) return;
      const sent = performance.now();
      const mark = (this.mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0));
      if (!mark) return;
      gl.flush();
      const look = () => {
        const now = performance.now();
        const done = gl.isContextLost() || gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.SIGNALED;
        if (!done && now - from < 400) return void setTimeout(look, 1);
        gl.deleteSync(mark);
        this.mark = null;
        // The card starts while the page is still sending, so half of that counts.
        if (!document.hidden) quality.card((now - sent + (sent - from) / 2) / 1000);
      };
      setTimeout(look, 1);
    });
  }

  /** Once for each frame of a match, before anything is drawn. */
  update(dt: number, busy: number): void {
    if (!this.size) quality.frame(dt, busy);
    if (!this.size && this.frame % 12 === 0) this.clock();
    if (this.done !== quality.version) this.resize();
    // People move a few centimetres between two shadows, which nobody sees.
    if (this.frame++ % quality.now.every === 0) return;
    const { shadowMap } = this.renderer;
    shadowMap.autoUpdate = false;
    // Only for this frame of the match. The sets behind the menus use the same renderer.
    queueMicrotask(() => (shadowMap.autoUpdate = true));
  }
}
