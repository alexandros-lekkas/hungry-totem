/** iOS sometimes keeps the portrait status bar's height out of the installed window,
 * even sideways. Older phones report screen in portrait in both orientations.
 * Never borrow space from Safari's bars, split view, zoom or a keyboard. */
export function measureHeight(): number {
  const h = innerHeight;
  if (!(navigator as Navigator & { standalone?: boolean }).standalone) return h;
  const w = innerWidth;
  const full = w === screen.width ? screen.height : w === screen.height ? screen.width : h;
  return full > h && full - h <= 100 && (window.visualViewport?.scale ?? 1) === 1 ? full : h;
}

// Once per resize, before the renderer. Avoid layout reads in every projection.
let measured: number | undefined;
export const pictureHeight = () => measured ?? innerHeight;
export const setPictureHeight = (height: number) => { measured = height; };
