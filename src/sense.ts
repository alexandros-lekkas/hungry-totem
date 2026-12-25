/** Whom the killer senses: a heart that beats where they are, or at the edge of the screen on that side. No sign to read. */

/** Where on the screen it beats, in CSS pixels, and how wide. (x, y) is the place as the camera has it, `behind` when it lies at his back. */
export function beating(x: number, y: number, behind: boolean, w: number, h: number, far: number): { x: number; y: number; wide: number; aside: boolean } {
  const least = Math.min(w, h);
  const aside = behind || x < 0 || x > w;
  // Behind him the picture is the wrong way round. The edge only says: turn this way.
  const right = behind ? x < w / 2 : x > w / 2;
  const wide = Math.round(aside ? least * 0.5 : Math.min(least * 0.5, Math.max(least * 0.26, (least * 5) / Math.max(far, 1))));
  return { x: Math.round(aside ? (right ? w : 0) : x), y: Math.round(aside ? h * 0.46 : Math.min(h * 0.8, Math.max(h * 0.2, y))), wide, aside };
}
