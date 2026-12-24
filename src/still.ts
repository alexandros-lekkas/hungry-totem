/** Writes to the page only when something changes. The browser works its styles out again even for a value that was there already. */
export function hide(el: HTMLElement, on: boolean): void {
  if (el.hidden !== on) el.hidden = on;
}
export function mark(el: HTMLElement, name: string, value: string): void {
  if (el.dataset[name] !== value) el.dataset[name] = value;
}
/** Did this finger come off where it went down? The browser keeps telling the button, however far it slid. */
export const stayed = (el: HTMLElement, e: PointerEvent): boolean => el.contains(document.elementFromPoint(e.clientX, e.clientY));
/** For buttons one needs while playing. Phones make no click of a second finger while the first one steers. */
export function onPress(el: HTMLButtonElement, act: () => void): void {
  el.onclick = act;
  el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch' && !el.disabled && stayed(el, e)) act(); });
}
