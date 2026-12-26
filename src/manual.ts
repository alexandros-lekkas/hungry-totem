/**
 * All the controls in one picture, as they are on this device: the keyboard and the mouse with what each key does,
 * or the thumbs' buttons where they are in play. From the pause, and before the first chapter of the tutorial.
 */
import './manual.css';
import { pic } from './hud-icons';
import { DEEDS, capOf, keyOf, type Deed } from './settings';
import { icon } from './ui';

interface Does { picture: string; word: string }
/** What the one key and the one big button turn into, one after the other. */
const TURNS: Does[] = [
  { picture: pic('take'), word: 'Take' }, { picture: pic('heart'), word: 'Help up' }, { picture: pic('hide'), word: 'Hide' }, { picture: pic('boat'), word: 'Fix boat' },
];
const NEXT = 1300;
const WAVE = '<svg viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="11" r="5.5" fill="currentColor" stroke-width="3"/><path d="M7 9l9 14h16l9-14M24 23v10M24 33l-7 10M24 33l7 10"/></g></svg>';

/** `killer`: what F throws or does is not the same for him. */
export function doesOf(killer: boolean): Record<Deed, Does> {
  const go = (turn: number, word: string): Does => ({ picture: `<i style="rotate:${turn}deg">${icon('arrow')}</i>`, word });
  const [hit, grab] = [pic(killer ? 'swipe' : 'fist'), { picture: pic('take'), word: 'Grab' }];
  return {
    KeyW: go(0, 'Walk'), KeyA: go(-90, 'Left'), KeyS: go(180, 'Back'), KeyD: go(90, 'Right'),
    ShiftLeft: { picture: pic('run'), word: 'Run' }, Space: { picture: pic('jump'), word: 'Jump, dive' },
    Click: { picture: hit, word: killer ? 'Hit' : 'Hit, throw' }, Grab: grab,
    KeyR: { picture: hit, word: killer ? 'Hit' : 'Use, hit' }, KeyQ: grab,
    KeyE: TURNS[0], KeyF: killer ? { picture: pic('mask'), word: 'Trick' } : { picture: pic('coconut'), word: 'Throw' },
    KeyG: { picture: pic('drop'), word: 'Drop' }, KeyL: { picture: pic('lantern'), word: 'Light' }, Tab: { picture: icon('map'), word: 'Map' },
    KeyV: { picture: icon('view'), word: 'View' }, KeyB: { picture: WAVE, word: 'Wave' }, KeyT: { picture: icon('mic'), word: 'Talk' },
  };
}

/** The part of a keyboard a hand reaches, by the place of each key: [code, width]. Empty ones are only there so that it looks like one. */
const ROWS: [code: string, wide: number][][] = [
  [['Tab', 1.5], ...[...'QWERTYUIOP'].map((c): [string, number] => [`Key${c}`, 1])],
  [['', 1.75], ...[...'ASDFGHJKL'].map((c): [string, number] => [`Key${c}`, 1]), ['', 0.75]],
  [['ShiftLeft', 2.25], ...[...'ZXCVBNM'].map((c): [string, number] => [`Key${c}`, 1]), ['', 2.25]],
  [['', 3.25], ['Space', 5.5], ['', 2.75]],
];

const cap = (d: Deed, { picture, word }: Does, wide = 1): string => `<div class="cap${d === 'KeyE' ? ' turns' : ''}" style="--w:${wide}"><kbd>${capOf(d, icon)}</kbd><span>${picture}</span><b>${word}</b></div>`;

/** Where each key is now, also when somebody moved it. */
export function keyboard(killer: boolean): string {
  const does = doesOf(killer);
  const at = new Map<string, Deed>(DEEDS.filter(keyOf).map((d) => [keyOf(d), d]));
  const drawn = new Set<Deed>();
  const rows = ROWS.map((row) => `<div>${row.map(([code, wide]) => {
    const d = at.get(code);
    if (d) {
      drawn.add(d);
      return cap(d, does[d], wide);
    }
    return `<div class="cap blank" style="--w:${wide}"></div>`;
  }).join('')}</div>`).join('');
  const button = (code: string): string => {
    const d = at.get(code);
    if (!d) return '<li></li>';
    drawn.add(d);
    return `<li><span>${does[d].picture}</span><b>${does[d].word}</b></li>`;
  };
  const mouse = `<div class="mouse"><ul>${button('Click')}${button('Grab')}</ul><svg viewBox="0 0 120 170" aria-hidden="true"><rect x="8" y="5" width="104" height="160" rx="50"/><path d="M60 5v62M8 67h104"/><path class="wheel" d="M60 28v18"/></svg><p><i></i><b>Look</b><i></i></p></div>`;
  // A second key that gave way to another has none.
  const rest = DEEDS.filter((d) => !drawn.has(d) && keyOf(d));
  return `<div class="desk"><div class="keyset">${rows}${rest.length ? `<div class="others">${rest.map((d) => cap(d, does[d])).join('')}</div>` : ''}</div>${mouse}</div>`;
}

/** The real buttons, each in its place, with a word beside it. */
function thumbs(killer: boolean): HTMLElement {
  const box = document.getElementById('thumbs')!.cloneNode(true) as HTMLElement;
  box.className = 'shown';
  box.removeAttribute('style');
  box.querySelectorAll('.how, .pocket').forEach((e) => e.remove());
  const stick = box.querySelector<HTMLElement>('.stick')!;
  stick.className = 'stick';
  stick.hidden = false;
  stick.removeAttribute('style');
  stick.insertAdjacentHTML('beforeend', '<strong>Walk</strong><strong>Run past the ring</strong>');
  const does = doesOf(killer);
  const put = (name: string, { picture, word }: Does, tone = 'plain') => {
    const b = box.querySelector<HTMLElement>(`.${name}`)!;
    b.className = name;
    b.hidden = false;
    b.removeAttribute('style');
    b.dataset.tone = tone;
    b.innerHTML = `<span>${picture}</span><strong>${word}</strong>`;
  };
  put('act', killer ? does.Click : TURNS[0], killer ? 'red' : 'gold');
  put('jump', does.Space);
  if (killer) put('trick', does.KeyF);
  else put('toss', does.KeyF);
  box.querySelector<HTMLElement>(killer ? '.toss' : '.trick')!.remove();
  if (killer) box.querySelector('.lamp')!.remove();
  else {
    box.querySelector('.act')!.classList.add('turns');
    put('lamp', does.KeyL);
  }
  const wave = box.querySelector<HTMLElement>('.say');
  if (wave) {
    wave.hidden = false;
    wave.insertAdjacentHTML('beforeend', '<strong>Wave</strong>');
  }
  put('stop', { picture: icon('pause'), word: 'Pause' });
  box.insertAdjacentHTML('beforeend', `<div class="swipes">${icon('finger')}<strong>Look</strong></div><div class="chart">${icon('map')}<strong>Map</strong></div>`);
  const mic = document.getElementById('mic');
  if (mic && !mic.hidden && mic.checkVisibility?.() !== false) box.insertAdjacentHTML('beforeend', `<div class="talk">${icon('mic')}<strong>Talk</strong></div>`);
  // A row of its own leaves space for every caption, even with voice on.
  const tools = document.createElement('div');
  tools.className = 'tools';
  for (const name of ['talk', 'say', 'lamp', 'stop', 'chart']) {
    const tool = box.querySelector('.' + name);
    if (tool) tools.append(tool);
  }
  box.append(tools);
  return box;
}

export class Manual {
  readonly box = Object.assign(document.createElement('div'), { id: 'manual', className: 'screen', hidden: true });
  private done?: () => void;
  private turning = 0;
  private from?: Element | null;

  constructor(private touch: boolean) {
    document.body.append(this.box);
    // One press anywhere is enough, but not the one that opened it.
    this.box.addEventListener('click', () => this.close());
    addEventListener('keydown', (e) => {
      if (this.box.hidden || e.repeat) return;
      if (!['Escape', 'Enter', 'Space'].includes(e.code)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.close();
    }, { capture: true });
  }

  get isOpen(): boolean { return !this.box.hidden; }

  /** Comes back once it is closed. `go`: what the button says. */
  open(killer = false, go = 'Back'): Promise<void> {
    this.done?.();
    this.from = document.activeElement;
    if (this.touch) this.box.replaceChildren(thumbs(killer));
    else this.box.innerHTML = keyboard(killer);
    this.box.insertAdjacentHTML('beforeend', `<p class="six">${killer ? 'Stop the crew. If half escape, you lose.' : 'Half the crew must escape. In a game of six, that’s three.'}</p><button class="btn main" type="button">${go}</button>`);
    this.box.hidden = false;
    this.box.querySelector<HTMLElement>('.btn')!.focus({ preventScroll: true });
    let n = 0;
    clearInterval(this.turning);
    this.turning = window.setInterval(() => {
      const { picture, word } = TURNS[++n % TURNS.length];
      for (const e of this.box.querySelectorAll('.turns')) {
        e.querySelector('span')!.innerHTML = picture;
        e.querySelector(':scope > :is(b, strong)')!.textContent = word;
      }
    }, NEXT);
    return new Promise((done) => (this.done = done));
  }

  close(): void {
    if (this.box.hidden) return;
    clearInterval(this.turning);
    this.box.hidden = true;
    this.box.replaceChildren();
    (this.from as HTMLElement | null)?.focus?.({ preventScroll: true });
    const { done } = this;
    this.done = undefined;
    done?.();
  }
}
