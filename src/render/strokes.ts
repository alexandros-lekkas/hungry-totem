/** Paints the front and the back of somebody's clothes, side by side. The page and the worker both use it. */
import { VIEW } from './mould';
import type { Outfit } from './outfits';

export function strokes(o: Outfit, make: (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas, plain = false): ImageData {
  // A weak machine has fewer pixels on screen for anybody, and little room on the card.
  const size = (o.eyes.glow ? 1024 : 768) * (plain ? 0.625 : 1);
  const c = make(size * 2, size).getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  for (const back of [false, true]) {
    c.save();
    c.beginPath();
    c.rect(back ? size : 0, 0, size, size);
    c.clip();
    c.translate(back ? size * 1.5 : size / 2, size);
    c.scale(size / VIEW, -size / VIEW);
    o.paint!(c, back);
    c.restore();
  }
  c.fillStyle = '#fff';
  c.fillRect(0, 0, size * 0.02, size * 0.01);
  return c.getImageData(0, 0, size * 2, size);
}
