/** What changed since last time: a slice of wood in the corner of the menu, and a long cloth beside the camp's post, with a sign for every version. The words are in news.ts, the pictures in public/news. */
import './whatsnew.css';
import { NEWS, REPOSITORY, release, type News } from './news';
import { icon } from './ui';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "23 December", and the year once it is over. */
export function dayName(day: string, now = new Date()): string {
  const [year, month, date] = day.split('-').map(Number);
  return `${date} ${MONTHS[month - 1]}${year === now.getFullYear() ? '' : ` ${year}`}`;
}
/** What somebody has seen once they have seen all of it. Points may still be added to an update. */
export const latest = (news: News[]): string => (news[0] ? [news[0].name, news[0].day, ...news[0].points].join('\n') : '');

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', textContent = ''): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { className, textContent });
/** In a tab of its own, so that a room stays open. */
const link = (href: string, words: string, about = words): HTMLAnchorElement => Object.assign(make('a', '', words), { href, target: '_blank', rel: 'noopener', ariaLabel: about });

/** So many versions are written at once, and so many lines of one are shown. */
const [LOT, FEW] = [8, 5];

/** A small lantern on the edge of the sign. */
const LAMP = '<svg class="lamp" viewBox="0 0 24 34" aria-hidden="true"><path d="M8 9V6a4 4 0 0 1 8 0v3" fill="none" stroke="#17110f" stroke-width="2.6"/><path d="M5 12h14l1 17H4z" fill="#ffe2a3" stroke="#17110f" stroke-width="2"/><path d="M12 16c3 4 3.600 9 0 10-3.600-1-3-6 0-10z" fill="#ffa43c"/><path d="M4 9h16v3.500H4zM3 28h18v4H3z" fill="#4b2f27" stroke="#17110f" stroke-width="2"/></svg>';

export class WhatsNew {
  readonly sign = Object.assign(document.createElement('button'), { id: 'fresh', type: 'button', className: 'btn round', innerHTML: `New${LAMP}` });
  private box = Object.assign(document.createElement('div'), { id: 'tidings', className: 'screen', hidden: true });
  private roll = Object.assign(document.createElement('div'), { className: 'roll', tabIndex: 0 });

  constructor(private news = NEWS) {
    if (!news.length) return;
    // Whoever is here for the first time has missed nothing, and has enough to look at.
    if (localStorage.getItem('news') === null && localStorage.getItem('name') === null && localStorage.getItem('practised') === null) {
      this.saw();
      this.sign.hidden = true;
    }
    this.show();
    this.sign.onclick = () => this.open();
    const out = Object.assign(document.createElement('button'), { type: 'button', className: 'btn round', innerHTML: icon('back'), ariaLabel: 'Back', onclick: () => this.close() });
    const sheet = make('div', 'banner');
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
    if (!this.roll.childElementCount) this.fill();
    this.box.hidden = false;
    this.roll.scrollTop = 0;
    // Arrow keys turn it from here.
    this.roll.focus({ preventScroll: true });
    this.saw();
    this.show();
  }
  /** Only now, a few versions at a time, and a picture only when it is nearly in sight. Its place is kept, so nothing jumps; until it comes, or without a line, the words are enough. */
  private fill(): void {
    let any = false;
    const near = new IntersectionObserver((seen) => {
      for (const { target, isIntersecting } of seen) if (isIntersecting) {
        near.unobserve(target);
        const img = Object.assign(new Image(960, 540), { alt: '', decoding: 'async' });
        img.onload = () => { any = true; this.roll.classList.remove('bare'); target.append(img); };
        // Not one of them came: no empty frames then.
        img.onerror = () => { if (!any) this.roll.classList.add('bare'); };
        img.src = `/news/${(target as HTMLElement).dataset.of}.webp`;
      }
    }, { root: this.roll, rootMargin: '1000px 0px' });
    const top = make('header');
    top.append(make('h1', '', 'What’s new'), link(`${REPOSITORY}/releases`, 'All releases'));
    // Whoever scrolls gets the next ones long before they reach the end of these, back to the first of all.
    const end = make('div', 'end'), cloth = make('div', 'cloth');
    cloth.append(top, end);
    this.roll.append(cloth);
    let shown = 0;
    const more = () => {
      const next = this.news.slice(shown, (shown += LOT)).map((news) => this.version(news));
      end.before(...next);
      for (const one of next) one.querySelectorAll('.shots > div').forEach((frame) => near.observe(frame));
      if (shown < this.news.length) return;
      far.disconnect();
      end.remove();
    };
    const far = new IntersectionObserver((seen) => {
      if (!seen.some((e) => e.isIntersecting)) return;
      more();
      // Asked again, in case the end is still near.
      if (shown < this.news.length) { far.unobserve(end); far.observe(end); }
    }, { root: this.roll, rootMargin: '1600px 0px' });
    more();
    if (shown < this.news.length) far.observe(end);
  }
  private version(news: News): HTMLElement {
    const one = make('section', news.pictures.length || news.points.length > 2 ? '' : 'small');
    const head = make('div', 'head');
    head.append(make('h2', '', news.name), make('time', '', dayName(news.day)), link(release(news), 'View release', `View release ${news.name}`));
    const body = make('div', 'body');
    const points = make('ul');
    points.append(...news.points.map((words) => make('li', '', words)));
    body.append(points);
    const rest = [...points.children].slice(FEW) as HTMLElement[];
    // One more line takes no more room than the button for it.
    if (rest.length > 1) {
      rest.forEach((line) => (line.hidden = true));
      const more = `${rest.length} more`, show = Object.assign(make('button', 'rest', more), { type: 'button', ariaExpanded: 'false', onclick: () => {
        const open = rest[0].hidden;
        rest.forEach((line) => (line.hidden = !open));
        show.ariaExpanded = `${open}`;
        show.textContent = open ? 'Less' : more;
      } });
      body.append(show);
    }
    if (news.pictures.length) {
      const shots = make('div', 'shots');
      shots.append(...news.pictures.map((picture) => {
        const frame = make('div');
        frame.dataset.of = picture;
        return frame;
      }));
      body.append(shots);
    }
    one.append(head, body);
    return one;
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
