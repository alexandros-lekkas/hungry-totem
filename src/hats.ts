/** By the fire, over your name: what you may put on your head, and dark shapes for what you may not yet. Nothing at all until you own the first. */
import './hats.css';
import { icon } from './hud-icons';
import { THINGS, type Thing, type Wardrobe } from './wardrobe';

const INK = 'stroke="#1c1512" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
const DRAWN: Record<Thing, string> = {
  cap: `<g ${INK}><path d="M6 18c4-8 32-8 36 0l-6 7H12z" fill="#d9d0b8"/><path d="M11 24h26v8H11z" fill="#26374e"/><path d="M12 32c6 7 18 7 24 0z" fill="#15191f"/></g><circle cx="24" cy="28" r="2.600" fill="#e0ad40"/>`,
  coconut: `<g ${INK}><path d="M6 31C6 6 42 6 42 31z" fill="#7a4d30"/><path d="M4.500 31h39v5h-39z" fill="#f0e7d2"/></g><g fill="#2b1a10"><circle cx="19" cy="20" r="2"/><circle cx="29" cy="20" r="2"/></g>`,
  hook: `<path d="M9 31h20c14 0 14-19 3-19-5 0-7 3-7 6" fill="none" stroke="#1c1512" stroke-width="9.500" stroke-linecap="round"/><path d="M9 31h20c14 0 14-19 3-19-5 0-7 3-7 6" fill="none" stroke="#b4bfc5" stroke-width="4.800" stroke-linecap="round"/><circle cx="8" cy="31" r="4" fill="none" stroke="#1c1512" stroke-width="6"/><circle cx="8" cy="31" r="4" fill="none" stroke="#b4bfc5" stroke-width="2.600"/>`,
  leaves: `<g fill="#6b9a3c" ${INK}><path d="M24 39C15 31 6 28 4 20c9-1 17 7 20 19z"/><path d="M24 39c9-8 18-11 20-19-9-1-17 7-20 19z"/><path d="M24 39c-8-13-6-25 0-32 6 7 8 19 0 32z"/></g>`,
};
/** What was done for it, in pictures the match has too. */
const HOW: Record<Thing, string> = { cap: 'boat', coconut: 'coconut', hook: 'face-fisherman', leaves: 'eye' };
const NAME: Record<Thing, string> = { cap: 'Get away', coconut: 'Floor the killer', hook: 'Get off his hook', leaves: 'Hide right under his nose' };

export class Hats {
  constructor(private box: HTMLElement, private mine: Wardrobe) { this.draw(); }
  draw(): void {
    const { own, on } = this.mine;
    this.box.hidden = !own.length;
    this.box.replaceChildren(...THINGS.map((thing) => {
      const has = own.includes(thing);
      const b = Object.assign(document.createElement('button'), { type: 'button', className: has ? 'has' : 'not', ariaLabel: NAME[thing] });
      b.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${DRAWN[thing]}</svg>${has ? '' : `<i>${icon(HOW[thing])}</i>`}`;
      if (has) b.setAttribute('aria-pressed', String(thing === on));
      // Once more takes it off. A dark one shows what to do for it.
      b.onclick = () => { if (has) this.mine.wear(thing === on ? undefined : thing); else b.classList.toggle('asked'); };
      return b;
    }));
  }
}
