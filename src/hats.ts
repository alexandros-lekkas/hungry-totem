/** By the fire, at your name: the badge you wear. One tap shows all of them, dark for what you may not have yet. Nothing at all until you own the first. */
import './hats.css';
import { icon } from './hud-icons';
import { THINGS, type Thing, type Wardrobe } from './wardrobe';

const PIN = (ground: string, rim: string, picture: string) => `<circle cx="24" cy="24" r="21" fill="${rim}" stroke="#1c1512" stroke-width="2.4"/><circle cx="24" cy="24" r="16.5" fill="${ground}"/>${picture}`;
const ROUND = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
/** As in render/badge.ts. */
const DRAWN: Record<Thing, string> = {
  cap: PIN('#22406b', '#d9a63a', `<g ${ROUND} stroke="#f0c04c" stroke-width="3.2"><path d="M24 17v16M15.5 26c1 5 5 7.5 8.5 7.5s7.5-2.5 8.5-7.5M19.5 21h9"/></g><circle cx="24" cy="14.5" r="2.8" fill="#f0c04c"/>`),
  coconut: PIN('#3d8f86', '#f2ead6', '<path d="M14.5 27.5c0-14 19-14 19 0z" fill="#6b3f22"/><path d="M13.5 28.5h21" stroke="#f7f0de" stroke-width="3.6" stroke-linecap="round"/><g fill="#2b1a10"><circle cx="21" cy="22.5" r="1.7"/><circle cx="27" cy="22.5" r="1.7"/></g>'),
  hook: PIN('#a5362c', '#c6ced2', `<path d="M27.5 15v12.5c0 8-11 7.5-11-.5v-2.5" ${ROUND} stroke="#eef2f3" stroke-width="3.8"/><circle cx="27.5" cy="15" r="3" fill="#eef2f3"/>`),
  leaves: PIN('#efe3bd', '#5f8a35', '<g transform="rotate(40 24 24)"><path d="M24 11.5q15 12.5 0 22.5q-15-10 0-22.5z" fill="#6a9a3a"/><path d="M24 36V19" fill="none" stroke="#35591f" stroke-width="2.6" stroke-linecap="round"/></g>'),
};
const NONE = '<circle cx="24" cy="24" r="19" fill="#1c151280" stroke="#efe3bd" stroke-width="3" stroke-dasharray="6 5"/>';
/** What was done for it, in pictures the match has too. */
const HOW: Record<Thing, string> = { cap: 'boat', coconut: 'coconut', hook: 'face-fisherman', leaves: 'eye' };
const NAME: Record<Thing, string> = { cap: 'Get away', coconut: 'Floor the killer', hook: 'Get off his hook', leaves: 'Hide right under his nose' };
const drawing = (inside: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${inside}</svg>`;

export class Hats {
  private open = false;
  constructor(private box: HTMLElement, private mine: Wardrobe) {
    // Anywhere else puts them away again.
    addEventListener('pointerdown', (e) => { if (this.open && !this.box.contains(e.target as Node)) { this.open = false; this.draw(); } });
    this.draw();
  }
  draw(): void {
    const { own, on } = this.mine;
    this.box.hidden = !own.length;
    const all = document.createElement('div');
    all.hidden = !this.open;
    all.append(...THINGS.map((thing) => {
      const has = own.includes(thing);
      const b = Object.assign(document.createElement('button'), { type: 'button', className: has ? 'has' : 'not', ariaLabel: NAME[thing] });
      b.innerHTML = `${drawing(DRAWN[thing])}${has ? '' : `<i>${icon(HOW[thing])}</i>`}`;
      if (has) b.setAttribute('aria-pressed', String(thing === on));
      // Once more takes it off. A dark one shows what to do for it.
      b.onclick = () => {
        if (!has) return void b.classList.toggle('asked');
        this.open = false;
        this.mine.wear(thing === on ? undefined : thing);
      };
      return b;
    }));
    const mine = Object.assign(document.createElement('button'), { type: 'button', className: 'mine', ariaLabel: 'Badge', innerHTML: drawing(on ? DRAWN[on] : NONE), onclick: () => { this.open = !this.open; this.draw(); } });
    mine.setAttribute('aria-expanded', String(this.open));
    this.box.replaceChildren(all, mine);
    if (!this.open) return;
    // The whole row inside the window, wherever you stand.
    const { left, right } = all.getBoundingClientRect();
    all.style.translate = `${Math.max(0, 8 - left) - Math.max(0, right - innerWidth + 8)}px`;
  }
}
