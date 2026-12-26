/** The chapters of How to play, each a picture to press. Whatever has been done has a tick and can be done again. */
import './school.css';
import { icon } from './hud-icons';
import { CHAPTERS } from './sim/school';
import type { ChapterCard } from './sim/school/chapter';
import { hasDone } from './tutorial';

type Open = (card: ChapterCard, pick?: string, from?: string) => void;
const from = (card: ChapterCard) => (hasDone(card.id) ? 'trick' : undefined);

/** Who to be, large enough for a thumb. Back goes to the chapters (main.ts). */
function choose(box: HTMLElement, card: ChapterCard, open: Open): void {
  box.classList.add('whos');
  box.replaceChildren(...card.picks!.map((pick) => {
    const one = document.createElement('div');
    one.className = 'chapter';
    one.innerHTML = `<button type="button"><img src="/art/face-${pick}.webp" width="288" height="288" alt="" /><span>${pick[0].toUpperCase()}${pick.slice(1)}</span></button>`;
    (one.firstElementChild as HTMLElement).onclick = () => open(card, pick, from(card));
    return one;
  }));
  box.scrollTop = 0;
  box.querySelector('button')!.focus({ preventScroll: true });
}

export function fillSchool(box: HTMLElement, open: Open): void {
  box.classList.remove('whos');
  box.replaceChildren(...CHAPTERS.map((card) => {
    const one = document.createElement('div');
    one.className = `chapter${hasDone(card.id) ? ' done' : ''}`;
    one.innerHTML = `<button type="button"><img src="/art/school-${card.id}.webp" width="480" height="300" alt="" /><span>${card.title}</span><b>${icon('tick')}</b></button>`;
    (one.firstElementChild as HTMLElement).onclick = () => (card.picks ? choose(box, card, open) : open(card));
    if (card.picks) {
      const row = document.createElement('div');
      row.className = 'whose';
      row.append(...card.picks.map((pick) => {
        const face = document.createElement('button');
        Object.assign(face, { type: 'button', className: 'who-face', innerHTML: icon(`face-${pick}`), onclick: () => open(card, pick, from(card)) });
        face.setAttribute('aria-label', pick);
        return face;
      }));
      one.append(row);
    }
    return one;
  }));
}
