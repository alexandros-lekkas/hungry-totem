/**
 * Before a match: one card. Who you are (loading.ts), what you can do as short films (shows.ts), and a big Ready with a ring that runs down
 * and then presses it by itself (ready.ts). Only ever about yourself, and nothing here takes longer for one role than for another.
 */
import './pages.css';
import { ways } from '../hud-ways';
import { mapSign } from '../map-icons';
import { PLAIN } from '../render/quality';
import type { World } from '../sim/game';
import { whoIs } from '../who';
import { dropFilms, filmOf, showRow } from './shows';
import { inTurn } from './turns';

const $ = <T extends HTMLElement = HTMLElement>(id: string, box: ParentNode = document) => box.querySelector<T>(`#${id}`)!;
/** Whoever tapped twice in the menu has not read anything yet. */
const SOON = 600;
/** The radio calls the balloon: seen side by side, two signs did not say so to anybody. */
const CALLS = `<em>${mapSign('radio')}</em><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h16M13 5.5l6.5 6.5-6.5 6.5"/></svg>`;
const RING = '<span id="ring" aria-hidden="true"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/><circle cx="24" cy="24" r="20" pathLength="100"/></svg><b></b></span>';

export class Pages {
  private go?: () => void;
  private box?: HTMLElement;
  private of = '';
  private since = 0;
  private solo = false;
  up = false;

  constructor() {
    // First of all listeners: what says Ready is not also a blow or a jump.
    addEventListener('keydown', this.key, true);
    addEventListener('keyup', this.key, true);
  }

  open(world: World, me: number, go: () => void): void {
    const who = whoIs(world.players[me].role, world.killerLook);
    const all = ways(world);
    const of = [world.map, me, who, ...all.map(({ way, needs }) => way + needs)].join();
    // Asked again once the island stands: whoever is reading stays where they are.
    if (this.up && of === this.of) return void (this.go &&= go);
    this.close();
    this.of = of;
    this.go = go;
    this.since = performance.now();
    // Which parts this boat lacks, and on a balloon night both ways, with what the second one takes. The traitor has them at the same pier.
    const both = all.length > 1 ? `<u class="ways">${all.map(({ way, sign }) => `<span>${way === 2 ? CALLS : ''}<em>${sign}</em></span>`).join('')}</u>` : '';
    const over = { 'survivor-free': `<u>${all[0].needs}</u>`, 'survivor-escape': both, 'traitor-steal': both };
    const under = { 'survivor-escape': all[1]?.words ?? '', 'traitor-steal': both ? 'Two ways out' : '', 'junkman-part': 'Takers lose two hearts.' };
    this.solo = world.players.every((p, i) => i === me || p.bot);
    const touch = document.body.classList.contains('fingers');
    const enter = touch ? '' : '<kbd class="key small">Enter</kbd>';
    const box = (this.box = Object.assign(document.createElement('div'), { id: 'pages' }));
    box.innerHTML = `<ul id="shows">${showRow(who, touch, over, under)}</ul>
      <footer><div id="ready-place" data-ready></div><button class="btn main" id="next" type="button" aria-keyshortcuts="Enter Space"><span>${this.solo ? 'Play now' : 'Ready'}</span>${enter}${RING}</button></footer>`;
    $('next', box).onclick = () => this.next();
    $('card').append(box);
    $('card').classList.add('paged');
    $('card').classList.add('read');
    // Some browsers start a film only when told to. Where none may play, its still stays.
    for (const still of box.querySelectorAll('img')) still.onerror = () => still.remove();
    const films = [...box.querySelectorAll('video')];
    const play = async (film: HTMLVideoElement): Promise<void> => {
      const src = await filmOf(film.dataset.clip!);
      // The match may have begun meanwhile.
      if (this.box !== box) return;
      if (film.src !== src) film.src = src;
      await film.play();
    };
    for (const film of films) {
      film.muted = true;
      film.onplaying = () => film.classList.add('on');
      if (PLAIN) film.loop = film.autoplay = false;
      (PLAIN ? filmOf(film.dataset.clip!) : play(film)).catch(() => {});
    }
    // Three at once are too many for a weak machine.
    if (PLAIN) inTurn(films, play, () => this.box === box);
    this.up = true;
  }

  /** Enter, the button, or A on a controller. */
  next(): void {
    if (!this.up || performance.now() - this.since < SOON) return;
    const go = this.go;
    this.go = undefined;
    go?.();
  }
  /** So much of the time to read is left, in seconds. */
  time(left: number, of: number): void {
    const ring = this.box && $('ring', this.box);
    const now = String(Math.ceil(left));
    if (!ring || ring.dataset.left === now) return;
    ring.dataset.left = now;
    ring.style.setProperty('--left', String((100 * Math.max(0, Math.ceil(left) - 1)) / of));
    ring.querySelector('b')!.textContent = now + 's';
  }
  /** Ready, the others still read. */
  sent(): void {
    if (!this.box) return;
    this.box.classList.add('sent');
    const next = $<HTMLButtonElement>('next', this.box);
    next.disabled = true;
    next.querySelector('span')!.textContent = this.solo ? 'Loading' : 'Waiting';
  }
  close(): void {
    if (this.box) dropFilms();
    this.box?.remove();
    this.box = this.go = undefined;
    this.up = false;
    $('card').classList.remove('paged');
  }

  private key = (e: KeyboardEvent): void => {
    if (!this.up || (e.code !== 'Enter' && e.code !== 'NumpadEnter' && e.code !== 'Space')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === 'keydown' && !e.repeat) this.next();
  };
}
export const pages = new Pages();
