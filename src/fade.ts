/** Fades something large that lies over the picture. While it shows it is a layer of its own, so its gradient or blur is painted once and only faded. */
export function fade(el: HTMLElement | SVGElement, share: number): void {
  const text = share < 0.004 ? '0' : Math.min(1, share).toFixed(2);
  if (el.dataset.fade === text) return;
  el.dataset.fade = text;
  el.style.opacity = text;
  el.style.visibility = text === '0' ? 'hidden' : '';
  el.style.willChange = text === '0' ? '' : 'transform, opacity';
}
