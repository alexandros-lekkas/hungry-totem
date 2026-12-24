/** How long your name stands open by itself when you come into a room. */
export const OPEN = 8000;

/**
 * Your own name opens for writing, for a moment: larger, the old one selected, so the first letter replaces it. Who does nothing keeps it,
 * and gets the keys back for talking and waving. Where typing means a keyboard over half the screen it only shows itself; a tap opens it.
 */
export class Naming {
  private was = '';
  private timer = 0;
  private unseen = false;

  constructor(private sign: HTMLElement, private box: HTMLInputElement) {
    const stay = () => {
      clearTimeout(this.timer);
      this.unseen = false;
    };
    box.addEventListener('input', stay);
    // Pressed by hand it stays open for as long as somebody writes.
    box.addEventListener('pointerdown', stay);
    box.addEventListener('blur', () => this.close());
  }

  get on(): boolean { return this.sign.classList.contains('opens'); }

  open(keys: boolean): void {
    this.was = this.box.value;
    this.sign.classList.add('opens');
    clearTimeout(this.timer);
    this.unseen = true;
    if (!keys) return;
    this.box.focus({ preventScroll: true });
    this.box.select();
  }

  /** It hangs there for everybody to see. Only now the moment begins, however long the page took. */
  seen(): void {
    if (!this.unseen) return;
    this.unseen = false;
    this.timer = window.setTimeout(() => this.close(), OPEN);
  }

  close(): void {
    clearTimeout(this.timer);
    this.unseen = false;
    if (!this.on) return;
    this.sign.classList.remove('opens');
    // Emptied and left: still the old name, not Tourist.
    if (!this.box.value.trim() && this.was) {
      this.box.value = this.was;
      this.box.dispatchEvent(new Event('input'));
    }
    this.box.blur();
  }
}
