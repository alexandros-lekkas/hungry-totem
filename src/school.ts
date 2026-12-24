/** The chapters of How to play, each a picture to press. Whatever has been done has a tick and can be done again. */
import './school.css';
import { icon } from './hud-icons';
import { CHAPTERS } from './sim/school';
import type { ChapterCard } from './sim/school/chapter';
import { hasDone } from './tutorial';

export function fillSchool(box: HTMLElement, open: (card: ChapterCard, pick?: string, from?: string) => void): void {
  box.replaceChildren(...CHAPTERS.map((card) => {
    const one = document.createElement('div');
    one.className = `chapter${hasDone(card.id) ? ' done' : ''}`;
    one.innerHTML = `<button type="button"><img src="/art/school-${card.id}.webp" width="480" height="300" alt="" /><span>${card.title}</span><b>${icon('tick')}</b></button>`;
    (one.firstElementChild as HTMLElement).onclick = () => open(card, card.picks?.[0]);
    if (card.picks) {
      const row = document.createElement('div');
      row.className = 'whose';
      row.append(...card.picks.map((pick) => {
        const face = document.createElement('button');
        Object.assign(face, { type: 'button', className: 'who-face', innerHTML: icon(`face-${pick}`), onclick: () => open(card, pick, hasDone(card.id) ? 'trick' : undefined) });
        face.setAttribute('aria-label', pick);
        return face;
      }));
      one.append(row);
    }
    return one;
  }));
}
