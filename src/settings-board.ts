/** The board people choose their settings on, the same one from the menu and from the pause. What they choose is in settings.ts. */
import './settings.css';
import { nudge } from './padmenu';
import { busy } from './net/newpage';
import { LEVEL, PHONE, quality, type Choice } from './render/quality';
import { DEEDS, RANGE, SECOND, capOf, choose, follow, moveKey, reset, settings, swaying, usable, type Deed } from './settings';
import { beside, deeper, icon, range } from './ui';
import type { Whole } from './whole';
import raft from './ui/raft.webp';
import keydark from './ui/keydark.webp';
import knob from './ui/round.webp';

const NAMES: Record<Deed, string> = {
  KeyW: 'Forward', KeyS: 'Back', KeyA: 'Left', KeyD: 'Right', ShiftLeft: 'Run', Space: 'Jump', Click: 'Hit', Grab: 'Grab',
  KeyE: 'Use', KeyF: 'Throw, trick', KeyG: 'Drop', KeyL: 'Lantern', Tab: 'Map', KeyV: 'View', KeyB: 'Emotes', KeyT: 'Talk', KeyQ: 'Grab', KeyR: 'Pocket, hit',
};
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', html = ''): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { className, innerHTML: html });

type Sliders = keyof typeof RANGE;

export class SettingsBoard {
  readonly box = Object.assign(make('div', 'screen'), { id: 'settings', hidden: true });
  private main = make('div', 'board sets');
  private keys = make('div', 'board sets keys');
  private out = make('button', 'btn round', icon('back'));
  /** Each row brings its control back to what is chosen. */
  private rows: (() => void)[] = [];
  /** The key that waits for a new one. */
  private asks?: Deed;
  private from?: Element | null;
  private mics: MediaDeviceInfo[] = [];
  /** Its wood, fetched before anybody opens it, or slow browsers show the words first. */
  private wood = [raft, keydark, knob].map((src) => Object.assign(new Image(), { src }));

  constructor(private touch: boolean, whole: Whole) {
    // A single group fits even when the phone is held sideways.
    const tabs = make('div', 'categories');
    const [sees, hears, display] = ['Camera', 'Audio', 'Display'].map((name, index) => {
      const group = make('div', 'category');
      group.id = 'options-' + name;
      const button = make('button', '', name);
      button.setAttribute('aria-controls', group.id);
      group.hidden = index !== 0;
      button.setAttribute('aria-pressed', String(!group.hidden));
      button.onclick = () => {
        for (const other of tabs.querySelectorAll('button')) {
          const chosen = other === button;
          other.setAttribute('aria-pressed', String(chosen));
          this.main.querySelector<HTMLElement>('#' + other.getAttribute('aria-controls'))!.hidden = !chosen;
        }
        this.box.scrollTop = 0;
        this.show();
      };
      tabs.append(button);
      return group;
    });
    this.main.append(tabs, sees, hears, display);
    sees.append(
      this.slider(touch ? 'finger' : 'look', 'Look speed'),
      this.toggle('Invert up and down', () => settings.flip, (on) => choose('flip', on)),
      this.pick('View', [['no', 'Third person'], ['yes', 'First person']], () => (settings.first ? 'yes' : 'no'), (v) => choose('first', v === 'yes')),
      this.slider('fov', 'Field of view'),
      this.toggle('Camera shake', swaying, (on) => choose('sway', on)),
    );
    display.append(
      this.slider('light', 'Brightness'),
      ...(PHONE || LEVEL !== 'high' ? [] : [this.toggle('Reactions', () => settings.faces, (on) => choose('faces', on))]),
      this.steady(),
    );
    hears.append(this.slider('sounds', 'Sounds'), this.slider('music', 'Music'), this.slider('voices', 'Voices'), this.talk(), this.microphone(), this.toggle('Voice and name in clips', () => settings.clips === true, (on) => choose('clips', on)));
    // An iPhone needs its home screen for that, and gets the guide.
    if (whole.way === 'safari' || whole.way === 'chrome') {
      const row = make('div', 'set', '<span>Full screen</span>');
      const b = make('button', 'btn round', icon('whole'));
      b.ariaLabel = 'Full screen';
      b.onclick = () => whole.open();
      row.append(b);
      display.append(row);
    } else if ((!touch || whole.way === 'full') && document.fullscreenEnabled) {
      display.append(this.toggle('Full screen', () => !!document.fullscreenElement, (on) => void (on ? document.documentElement.requestFullscreen() : document.exitFullscreen()).catch(() => undefined)));
      document.addEventListener('fullscreenchange', () => this.show());
    }
    const foot = make('div', 'row');
    if (!touch) foot.append(Object.assign(make('button', 'btn', 'Keys'), { id: 'rekey', onclick: () => this.turn(true) }));
    foot.append(this.fresh(() => { quality.choose('auto'); reset('rest'); }));
    display.prepend(this.pick('Quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ...(PHONE ? [] : [['ultra', 'Ultra'] as [string, string]])], () => quality.choice, (v) => quality.choose(v as Choice)));
    this.main.append(foot);
    this.fillKeys();
    this.out.ariaLabel = 'Back';
    this.out.onclick = () => this.back();
    this.box.append(this.main, this.keys, this.out);
    this.keys.hidden = true;
    document.body.append(this.box);
    deeper(this.box);
    for (const w of this.wood) void w.decode().catch(() => undefined);
    for (const b of this.box.querySelectorAll('button')) b.type = 'button';
    beside(this.box, () => { if (!this.asks) this.close(); });
    // Before the game hears of it.
    addEventListener('keydown', (e) => this.key(e), { capture: true });
    addEventListener('mousedown', (e) => this.mouse(e), { capture: true });
    addEventListener('mouseup', (e) => { if (!this.box.hidden && e.button > 2) e.preventDefault(); });
    follow(() => { if (!this.box.hidden) this.show(); });
    navigator.mediaDevices?.addEventListener?.('devicechange', () => void this.listen());
  }

  get isOpen(): boolean { return !this.box.hidden; }

  open(): void {
    this.from = document.activeElement;
    this.box.hidden = false;
    this.turn(false);
    this.main.querySelector<HTMLButtonElement>('.categories [aria-pressed=true]')?.focus({ preventScroll: true });
    void this.listen();
  }
  /** `begins`: a match closes it, so the page stays. The menu loads it again afterwards. */
  close(begins = false): void {
    if (this.box.hidden) return;
    this.ask();
    this.box.hidden = true;
    // Ultra comes with the page, so it is loaded again, but never out of a match.
    if (quality.swap && !begins && !busy.soon()) return location.reload();
    (this.from as HTMLElement | null)?.focus?.();
  }
  /** One step back: from the keys to the board, from the board to where you came from. */
  back(): void {
    if (this.asks) this.ask();
    else if (!this.keys.hidden) this.turn(false);
    else this.close();
  }

  private turn(keys: boolean): void {
    this.keys.hidden = !keys;
    const returning = this.main.hidden && !keys;
    this.main.hidden = keys;
    if (keys) this.keys.querySelector('button')?.focus({ preventScroll: true });
    else if (returning) this.main.querySelector<HTMLButtonElement>('#rekey')?.focus({ preventScroll: true });
    this.box.scrollTop = 0;
    this.show();
  }
  private show(): void {
    for (const row of this.rows) row();
  }

  // --- Rows ------------------------------------------------------------------------------------------------------

  private slider(key: Sliders, name: string): HTMLElement {
    const row = make('label', 'set', `<span>${name}</span>`);
    const [min, max] = RANGE[key];
    // Speeds are felt in steps of so many times faster, so the middle is the speed everybody starts with.
    const speed = key === 'look' || key === 'finger';
    const input = Object.assign(make('input', 'range'), { type: 'range', min: speed ? '-1' : String(min), max: speed ? '1' : String(max), step: 'any' });
    input.id = `set-${key}`;
    const bar = range(input);
    const [to, of] = speed
      ? [(v: number) => (v < 0 ? min ** -v : max ** v), (v: number) => (v < 1 ? -Math.log(v) / Math.log(min) : Math.log(v) / Math.log(max))]
      : [(v: number) => v, (v: number) => v];
    input.addEventListener('input', () => choose(key, to(Number(input.value))));
    // Arrow keys go in steps one can see.
    input.addEventListener('keydown', (e) => {
      const way = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (!way) return;
      e.preventDefault();
      nudge(input, way);
    });
    this.rows.push(() => {
      const at = of(settings[key] as number);
      if (Math.abs(Number(input.value) - at) > 1e-6) input.value = String(at);
      bar.show();
    });
    row.append(input);
    return row;
  }

  private toggle(name: string, is: () => boolean, set: (on: boolean) => void): HTMLElement {
    return this.pick(name, [['off', 'Off'], ['on', 'On']], () => (is() ? 'on' : 'off'), (v) => set(v === 'on'));
  }

  private pick(name: string, all: [value: string, name: string][], is: () => string, set: (value: string) => void): HTMLElement {
    const row = make('div', 'set', `<span>${name}</span>`);
    const picks = make('div', 'picks');
    picks.setAttribute('role', 'radiogroup');
    picks.ariaLabel = name;
    for (const [value, words] of all) {
      const one = make('label');
      const input = Object.assign(make('input'), { type: 'radio', name: `set-${name}`, value, onchange: () => { set(value); this.show(); } });
      one.append(input, make('span', '', words));
      picks.append(one);
      this.rows.push(() => (input.checked = is() === value));
    }
    row.append(picks);
    return row;
  }

  /** Only on machines where pictures have been left out. */
  private steady(): HTMLElement {
    const row = this.toggle('Steady picture', () => quality.calm !== false, (on) => quality.choose(on ? 'calm' : 'rough'));
    this.rows.push(() => (row.hidden = quality.calm === undefined));
    return row;
  }

  private talk(): HTMLElement {
    const row = this.pick('Mic', [['open', 'Always on'], ['push', '']], () => (settings.push ? 'push' : 'open'), (v) => choose('push', v === 'push'));
    const push = row.querySelectorAll('.picks span')[1];
    this.rows.push(() => (push.innerHTML = this.touch ? 'Hold to talk' : `Hold <kbd class="key small">${capOf('KeyT', icon)}</kbd> to talk`));
    return row;
  }

  /** Which one, when there are several. The browser names them only to a page that may use them. */
  private microphone(): HTMLElement {
    const row = make('div', 'set mics', '<button class="btn round" aria-label="Previous microphone"></button><span></span><button class="btn round" aria-label="Next microphone"></button>');
    const [last, name, next] = [...row.children] as [HTMLButtonElement, HTMLElement, HTMLButtonElement];
    last.innerHTML = icon('left');
    next.innerHTML = icon('right');
    const at = () => Math.max(0, this.mics.findIndex((m) => m.deviceId === settings.mic));
    const step = (way: number) => choose('mic', this.mics[(at() + way + this.mics.length) % this.mics.length].deviceId);
    last.onclick = () => step(-1);
    next.onclick = () => step(1);
    this.rows.push(() => {
      row.hidden = this.mics.length < 2;
      // "Headset (Jabra Link 380) (0b0e:24c8)": the numbers help nobody.
      name.textContent = this.mics[at()]?.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)/i, '') ?? '';
      name.title = name.textContent;
    });
    return row;
  }
  private async listen(): Promise<void> {
    const all = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []);
    this.mics = (all ?? []).filter((d) => d.kind === 'audioinput' && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications');
    if (this.isOpen) this.show();
  }

  /** Takes back what its board shows. The first press only asks. */
  private fresh(back: () => void): HTMLElement {
    const b = make('button', 'btn quiet', 'Reset');
    let sure = 0;
    const calm = () => { clearTimeout(sure); sure = 0; b.textContent = 'Reset'; b.classList.remove('sure'); };
    b.onclick = () => {
      if (sure) { calm(); return back(); }
      b.textContent = this.keys.hidden ? 'Reset all?' : 'Reset keys?';
      b.classList.add('sure');
      sure = window.setTimeout(calm, 3000);
    };
    return b;
  }

  // --- Keys --------------------------------------------------------------------------------------------------------

  private fillKeys(): void {
    const cap = (d: Deed, b: HTMLButtonElement) => {
      b.dataset.deed = d;
      b.onclick = () => { if (this.asks !== d) this.ask(d); };
      this.rows.push(() => {
        b.lastElementChild!.innerHTML = this.asks === d ? '?' : capOf(d, icon);
        b.classList.toggle('asks', this.asks === d);
      });
      return b;
    };
    for (const d of DEEDS) {
      const more = SECOND[d];
      if (more) {
        // Two ways to do it, and each can be changed.
        const row = make('div', 'set two', `<span>${NAMES[d]}</span>`);
        for (const k of [more, d]) row.append(cap(k, Object.assign(make('button', '', '<kbd class="key"></kbd>'), { ariaLabel: NAMES[k] })));
        this.keys.append(row);
      } else if (!Object.values(SECOND).includes(d)) this.keys.append(cap(d, make('button', 'set', `<span>${NAMES[d]}</span><kbd class="key"></kbd>`)));
    }
    const foot = make('div', 'row');
    foot.append(this.fresh(() => reset('keys')));
    const hint = make('p', 'key-help');
    hint.setAttribute('role', 'status');
    this.rows.push(() => {
      hint.textContent = this.asks ? 'Press a key or mouse button · Esc cancels' : 'Choose a key to change';
    });
    this.keys.append(hint, foot);
  }
  private ask(d?: Deed): void {
    this.asks = d;
    this.show();
  }
  private take(code: string): void {
    const d = this.asks;
    if (!d || !usable(code)) return;
    this.asks = undefined;
    moveKey(d, code);
  }

  private key(e: KeyboardEvent): void {
    if (this.box.hidden) return;
    if (this.asks) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') this.ask();
      else if (!e.repeat) this.take(e.code);
    } else if (e.code === 'Escape' && !e.repeat) {
      e.stopImmediatePropagation();
      this.back();
    }
  }
  private mouse(e: MouseEvent): void {
    if (this.box.hidden) return;
    if (e.button) e.preventDefault();
    if (!this.asks) return;
    // The left button counts on the key that waits. Anywhere else it means something else.
    const here = (e.target as Element).closest<HTMLElement>('[data-deed]')?.dataset.deed === this.asks;
    if (e.button === 0 && !here) return this.ask();
    e.stopImmediatePropagation();
    this.take(['Click', 'Mouse1', 'Grab', 'Mouse3', 'Mouse4'][e.button] ?? '');
  }
}
