/** Paints clothes off to the side: some of them take a third of a second. */
import { outfitFor } from './mould';
import { strokes } from './strokes';

onmessage = ({ data: { key, plain } }: MessageEvent<{ key: string; plain: boolean }>) => {
  let picture: ImageData | undefined;
  try {
    picture = strokes(outfitFor(key), (w, h) => new OffscreenCanvas(w, h), plain);
  } catch {
    // An old browser: the page paints it itself.
  }
  postMessage({ key, picture }, { transfer: picture ? [picture.data.buffer] : [] });
};
