/**
 * Before a match: two pages, and nothing goes on by itself. The first is the card (loading.ts): who you are. The second shows every
 * way off this island side by side. Who has pressed Enter on it is ready (ready.ts). Only ever about yourself: the ways are the same
 * for everybody, and nothing here takes longer for one role than for another.
 */
import './pages.css';
import { ways } from '../hud-ways';
import type { World } from '../sim/game';
import { tonightStrip } from '../tonight';

const $ = <T extends HTMLElement = HTMLElement>(id: string, box: ParentNode = document) => box.querySelector<T>(`#${id}`)!;
const PICTURES: Record<number, string> = { 1: 'boat', 2: 'balloon', 3: 'lighthouse' };
/** So many pictures of each way, one after the other. */
const MOMENTS = 3;
const ARROW = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M41.5 24.5L27 10.5l-.4 8.6-19-.6-.6 11 19.5-.3.5 8.8z" fill="currentColor" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/></svg>';

export class Pages {
  private go?: () => void;
  private box?: HTMLElement;
  private of = '';
  /** 0: shut. */
  page = 0;

  constructor() {
    // First of all listeners: what turns a page is not also a blow or a jump.
    addEventListener('keydown', this.key, true);
    addEventListener('keyup', this.key, true);
  }

  open(world: World, me: number, go: () => void): void {
    const { role } = world.players[me];
    const all = ways(world);
    // A balloon night is told by the balloon among the ways.
    const strip = world.out ? '' : tonightStrip(world);
    const of = [world.map, me, role, world.killerLook, strip, ...all.map(({ way, needs }) => way + needs)].join();
    // Asked again once the island stands: whoever is reading stays where they are.
    if (this.page && of === this.of) return void (this.go &&= go);
    this.close();
    this.of = of;
    this.go = go;
    // What to do for each way is told to those who want to leave. He only has to know the ways.
    const box = (this.box = Object.assign(document.createElement('div'), { id: 'pages' }));
    box.innerHTML = `<section id="ways-out" data-n="${all.length}"><h2>${role === 'killer' ? 'Let nobody escape' : 'Escape the island'}</h2>
      ${role === 'traitor' ? '<p>You are the traitor: stop them.</p>' : ''}
      <ul>${all.map(({ way, name, words, sign, needs }) => `<li><figure>${Array.from({ length: MOMENTS }, (_, i) => `<img src="/art/way-${PICTURES[way]}-${i + 1}.webp" alt="" decoding="async">`).join('')}<i>${sign}</i><span>${needs}</span></figure><h3>${name}</h3>${role === 'killer' ? '' : `<p>${words}</p>`}</li>`).join('')}</ul>${strip}</section>
      <footer><div id="ready-place" data-ready></div><button class="btn quiet" id="skip" type="button" tabindex="-1">Skip</button><button class="btn main" id="next" type="button" aria-label="Enter">${document.body.classList.contains('fingers') ? '' : '<b>Enter</b>'}${ARROW}</button></footer>`;
    $('skip', box).onclick = () => this.ready();
    $('next', box).onclick = () => this.next();
    $('card').append(box);
    $('card').classList.add('paged');
    this.turn(1);
  }

  /** Enter, the button, or A on a controller. */
  next(): void {
    if (this.page === 1) this.turn(2);
    else if (this.page === 2) this.ready();
  }
  private ready(): void {
    const go = this.go;
    this.go = undefined;
    if (this.page) this.turn(2);
    go?.();
  }
  /** Ready, the others still read. */
  sent(): void {
    this.box?.classList.add('sent');
  }
  close(): void {
    this.box?.remove();
    this.box = this.go = undefined;
    this.page = 0;
    $('card').classList.remove('paged');
    delete $('card').dataset.page;
  }

  private turn(page: number): void {
    this.page = page;
    $('card').dataset.page = String(page);
  }
  private key = (e: KeyboardEvent): void => {
    if (!this.page || (e.code !== 'Enter' && e.code !== 'NumpadEnter' && e.code !== 'Space')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === 'keydown' && !e.repeat) this.next();
  };
}
export const pages = new Pages();
