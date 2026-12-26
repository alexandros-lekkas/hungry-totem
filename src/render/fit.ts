import { measureHeight } from '../glass';
/** Puts what quality.ts decides into effect: how many pixels, how smooth, and how often the moon's shadow is drawn. */
import * as THREE from 'three';
import type { Post } from './post';
import { PHONE, quality } from './quality';

export class Fit {
  /** Set while a film is made: this many pixels, and no judging how fast the machine is. */
  size?: [number, number];
  /** The menu's part of the pixels, on a machine that cannot keep up. */
  share = 1;
  private done = -1;
  private frame = 0;
  private mark: WebGLSync | null = null;
  /** Pixels of the 3D picture for each of the page. */
  sharp = 1;

  constructor(private renderer: THREE.WebGLRenderer, private moon: THREE.DirectionalLight, public post: Post | undefined, private canvas: HTMLCanvasElement) {}

  /** The page has a new size, or the picture gets more or fewer pixels. */
  resize(): void {
    const [w, h] = this.size ?? [innerWidth, measureHeight()];
    const { shadow, samples } = quality.now;
    this.done = quality.version;
    this.sharp = this.size ? 1 : quality.ratio(w, h) * this.share;
    this.renderer.setPixelRatio(this.sharp);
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

  /** The card's own stopwatch. Only some browsers have it, and on phones, which draw in tiles, it says little. */
  private watch?: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private timing = false;
  private stopwatch(gl: WebGL2RenderingContext, ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }, tell: (seconds: number, exact: boolean) => void): void {
    if (this.timing || gl.isContextLost() || gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return;
    const query = gl.createQuery();
    if (!query) return;
    this.timing = true;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    queueMicrotask(() => {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      const from = performance.now();
      const look = () => {
        const lost = gl.isContextLost();
        if (!lost && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE) && performance.now() - from < 1000) return void setTimeout(look, 8);
        // Another program or a change of its clock can spoil it.
        const fair = !lost && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(ext.GPU_DISJOINT_EXT);
        if (fair && !document.hidden) tell(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e9, true);
        gl.deleteQuery(query);
        this.timing = false;
      };
      setTimeout(look, 8);
    });
  }

  /** How long the card takes: puts a mark after everything this frame draws, and looks when it gets there. */
  clock(tell: (seconds: number, exact: boolean) => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.watch ??= PHONE ? null : gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (this.watch) return this.stopwatch(gl, this.watch, tell);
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
        if (!document.hidden) tell((now - sent + (sent - from) / 2) / 1000, false);
      };
      setTimeout(look, 1);
    });
  }

  /** Once for each frame of a match, before anything is drawn. */
  update(dt: number, busy: number): void {
    if (!this.size) quality.frame(dt, busy);
    if (!this.size && this.frame % (quality.curious ? 3 : 12) === 0) this.clock((s, exact) => quality.card(s, exact));
    if (this.done !== quality.version) this.resize();
    // People move a few centimetres between two shadows, which nobody sees.
    if (this.frame++ % quality.now.every === 0) return;
    const { shadowMap } = this.renderer;
    shadowMap.autoUpdate = false;
    // Only for this frame of the match. The sets behind the menus use the same renderer.
    queueMicrotask(() => (shadowMap.autoUpdate = true));
  }
}
