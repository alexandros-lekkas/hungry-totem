/** Writes to the page only when something changes. The browser works its styles out again even for a value that was there already. */
export function hide(el: HTMLElement, on: boolean): void {
  if (el.hidden !== on) el.hidden = on;
}
export function mark(el: HTMLElement, name: string, value: string): void {
  if (el.dataset[name] !== value) el.dataset[name] = value;
}
