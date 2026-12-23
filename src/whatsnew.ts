/** What changed since last time: a slice of wood in the corner of the menu, and a sheet of cloth over the camp. The words are in news.ts. */
import './whatsnew.css';
import { NEWS, type News } from './news';
import { icon } from './ui';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "23 December", and the year once it is over. */
export function dayName(day: string, now = new Date()): string {
  const [year, month, date] = day.split('-').map(Number);
  return `${date} ${MONTHS[month - 1]}${year === now.getFullYear() ? '' : ` ${year}`}`;
}
/** What somebody has seen once they have seen all of it. Lines may still be added to a day. */
export const latest = (news: News[]): string => (news[0] ? [news[0].day, ...news[0].lines].join('\n') : '');

/** A small lantern on the edge of the sign. */
const LAMP = '<svg class="lamp" viewBox="0 0 24 34" aria-hidden="true"><path d="M8 9V6a4 4 0 0 1 8 0v3" fill="none" stroke="#17110f" stroke-width="2.6"/><path d="M5 12h14l1 17H4z" fill="#ffe2a3" stroke="#17110f" stroke-width="2"/><path d="M12 16c3 4 3.600 9 0 10-3.600-1-3-6 0-10z" fill="#ffa43c"/><path d="M4 9h16v3.500H4zM3 28h18v4H3z" fill="#4b2f27" stroke="#17110f" stroke-width="2"/></svg>';

export class WhatsNew {
  readonly sign = Object.assign(document.createElement('button'), { id: 'fresh', type: 'button', className: 'btn round', innerHTML: `New${LAMP}` });
  private box = Object.assign(document.createElement('div'), { id: 'tidings', className: 'screen', hidden: true });
  private roll = Object.assign(document.createElement('div'), { className: 'roll', tabIndex: 0 });

  constructor(private news = NEWS) {
    if (!news.length) return;
    // Whoever is here for the first time has missed nothing.
    if (localStorage.getItem('news') === null && localStorage.getItem('name') === null && localStorage.getItem('practised') === null) this.saw();
    this.show();
    this.sign.onclick = () => this.open();
    const out = Object.assign(document.createElement('button'), { type: 'button', className: 'btn round', innerHTML: icon('back'), ariaLabel: 'Back', onclick: () => this.close() });
    const sheet = Object.assign(document.createElement('div'), { className: 'note' });
    sheet.append(this.roll);
    this.box.append(sheet, out);
    this.box.setAttribute('role', 'dialog');
    this.box.setAttribute('aria-modal', 'true');
    this.box.ariaLabel = 'What is new';
    this.box.addEventListener('click', (e) => { if (e.target === this.box) this.close(); });
    document.getElementById('menu')!.append(this.sign);
    document.body.append(this.box);
    // Before the menu hears of it.
    addEventListener('keydown', (e) => {
      if (!this.isOpen || e.code !== 'Escape' || e.repeat) return;
      e.stopImmediatePropagation();
      this.close();
    }, { capture: true });
  }

  get isOpen(): boolean { return !this.box.hidden; }

  open(): void {
    if (!this.roll.childElementCount) this.roll.append(...this.news.map(({ day, lines }) => {
      const one = document.createElement('section');
      one.append(Object.assign(document.createElement('h2'), { textContent: dayName(day) }), Object.assign(document.createElement('ul')));
      one.lastElementChild!.append(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      return one;
    }));
    this.box.hidden = false;
    this.roll.scrollTop = 0;
    // Arrow keys turn it from here.
    this.roll.focus({ preventScroll: true });
    this.saw();
    this.show();
  }
  close(): void {
    if (!this.isOpen) return;
    this.box.hidden = true;
    this.sign.focus({ preventScroll: true });
  }

  private saw(): void {
    localStorage.setItem('news', latest(this.news));
  }
  private show(): void {
    const lit = localStorage.getItem('news') !== latest(this.news);
    this.sign.classList.toggle('lit', lit);
    this.sign.ariaLabel = lit ? 'What is new, unread' : 'What is new';
  }
}
