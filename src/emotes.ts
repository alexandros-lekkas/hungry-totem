/**
 * Choosing an emote: a wheel of pictures round a point. Held open with B it follows the mouse, on phones and in the
 * room you tap one. In the room and on the results the emote goes through the lobby, in a match with your keys.
 * What the emotes do is in sim/emotes.ts, how they look in render/emotes.ts.
 */
import { hide, onPress } from './still';
import './emotes.css';
import type { Controls } from './input';
import { meant } from './settings';
import type { Lobby } from './net/lobby';
import type { Session } from './net/session';
import type { Stage } from './render/stage';
import { fetchSheet, keepSheet, putSheet, sheetOf } from './sheets';
import { EMOTE_PAUSE, Emote } from './sim/emotes';
import { masked } from './sim/gimmick';

/** Also shown in the centre of the wheel when aiming. */
const NAMES = ['Wave', 'Point', 'Come here', 'Hush', 'Thumbs up', 'Shiver', 'Sit', 'Dance', 'Your own'];
const REACH = 30;
const HAND = '<span><svg viewBox="0 0 48 48" aria-hidden="true"><g fill="currentColor" transform="rotate(-24 24 24)"><path d="M12 28V12a3 3 0 0 1 6 0v10h1V7a3 3 0 0 1 6 0v15h1V9a3 3 0 0 1 6 0v14h1v-8a3 3 0 0 1 6 0v15c0 18-21 20-28 8L4 25c-2-4 3-7 6-3z"/></g><path d="M33 4q8 1 11 9M6 38q3 5 9 6" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg></span>';

/** On your feet, or dead: only the other dead see it then, and everybody in the pictures at the end. */
const speaks = <P extends { status: string }>(p?: P): p is P => p?.status === 'up' || p?.status === 'ghost';
/** B, or the button in the room, held this long opens the wheel. Shorter, and you do whatever comes to your mind. */
const HOLD = 260;

export class Emoting {
  private box = document.createElement('div');
  private ring: HTMLButtonElement[] = [];
  private dot = document.createElement('i');
  private x = 0;
  private y = 0;
  private chosen = 0;
  private done?: (emote: number) => void;
  private held = false;
  private button?: HTMLButtonElement;
  /** Whose pictures are on it, and whose are wanted. */
  private shown = '';
  private wanted = '';
  /** Everything with a picture of you: the wheel and the buttons that open it. */
  private wears: HTMLElement[] = [this.box];

  constructor(private controls: Controls, canvas: HTMLElement, private stage: Stage, private now: () => { session?: Session; lobby?: Lobby; playing: boolean; look: number }) {
    const { box } = this;
    box.id = 'emotes';
    box.hidden = true;
    for (let i = 0; i < 9; i++) {
      const b = Object.assign(document.createElement('button'), { type: 'button', tabIndex: -1 });
      b.ariaLabel = NAMES[i];
      const name = () => { box.dataset.name = NAMES[i]; };
      const clear = () => { box.dataset.name = NAMES[this.chosen - 1] ?? ''; };
      b.addEventListener('focus', name);
      b.addEventListener('blur', clear);
      b.addEventListener('pointerenter', name);
      b.addEventListener('pointerleave', clear);
      b.append(document.createElement('span'));
      onPress(b, () => this.close(i + 1));
      b.style.setProperty('--n', String(i));
      this.ring.push(b);
    }
    box.append(this.dot, ...this.ring);
    document.body.append(box);
    // Beside the wheel: never mind.
    box.addEventListener('pointerdown', (e) => { if (e.target === box) this.close(0); });
    box.addEventListener('contextmenu', (e) => e.preventDefault());
    controls.wheel = this;
    addEventListener('keydown', (e) => this.key(e));
    addEventListener('keyup', (e) => { if (meant(e) === 'KeyB' && this.stage.covers) this.lift(); });
    addEventListener('blur', () => clearTimeout(this.wait));
    addEventListener('pointermove', (e) => { if (this.open && this.held && this.stage.covers) this.aim(e.clientX - this.x, e.clientY - this.y); });
    canvas.addEventListener('click', (e) => this.touchSelf(e));
    if (controls.touch) this.addButton();
    // Nobody would guess that one can press oneself.
    document.querySelector('#lobby .row')?.prepend(this.wave(true));
    document.getElementById('home2')?.before(this.wave());
  }

  /** While the show runs (src/show) nobody needs to find themselves first. */
  crowd?: { active: boolean; cheer(seat: number, emote: number): void };

  get open(): boolean { return !this.box.hidden; }

  /** Called with every picture: B opens it in a match, and letting go chooses. */
  update(): void {
    const { controls } = this;
    const { session, playing } = this.now();
    const mine = session?.world.players[session.me];
    if (this.button) hide(this.button, !playing || !mine || !speaks(mine));
    if (this.stage.covers) return;
    const down = playing && controls.held('KeyB');
    if (down && !this.held && !this.open && speaks(mine)) this.show(innerWidth / 2, innerHeight / 2, (n) => (controls.emote = n), mine.role === 'killer' && !masked(mine));
    else if (!down && this.held && this.open) this.close(this.chosen);
    else if (this.open && (!playing || !speaks(mine))) this.close(0);
    this.held = down;
  }

  /** Called with every picture, also in the menu and while a match loads: you yourself are on the pictures, whoever you change into. */
  dress(): void {
    const { session, look } = this.now();
    const mine = session?.world.players[session.me];
    const who = mine ? sheetOf(mine, session!.world.killerLook) : sheetOf({ role: 'survivor', look }, '');
    if (who === this.wanted) return;
    this.wanted = who;
    // The ones before stay until the new ones are here, and for good when there is no line.
    void fetchSheet(who).then((came) => {
      if (who !== this.wanted) return;
      if (!came) return void setTimeout(() => { if (who === this.wanted) this.wanted = ''; }, 20_000);
      if (who === this.shown) return;
      this.shown = who;
      for (const el of this.wears) putSheet(el, who);
      keepSheet(who);
    });
  }

  /** The mouse moved while the wheel is open. */
  steer(dx: number, dy: number): void {
    let [x, y] = [this.dx + dx, this.dy + dy];
    const far = Math.hypot(x, y);
    if (far > 74) [x, y] = [(x / far) * 74, (y / far) * 74];
    this.aim(x, y);
  }
  private dx = 0;
  private dy = 0;
  /** A place on the wheel, from its middle. A stick gives it straight away. */
  aim(x: number, y: number): void {
    this.dx = x;
    this.dy = y;
    const n = this.ring.filter((b) => !b.hidden).length;
    const turn = (Math.atan2(x, -y) / (2 * Math.PI) + 1 + 0.5 / n) % 1;
    this.chosen = Math.hypot(x, y) < REACH ? 0 : Math.floor(turn * n) + 1;
    const name = NAMES[this.chosen - 1] ?? '';
    if (this.box.dataset.name !== name) this.box.dataset.name = name;
    this.ring.forEach((b, i) => b.classList.toggle('on', i + 1 === this.chosen));
    this.dot.style.translate = `${Math.max(-74, Math.min(74, x))}px ${Math.max(-74, Math.min(74, y))}px`;
  }

  private show(x: number, y: number, done: (emote: number) => void, own = false): void {
    const { box, ring } = this;
    this.learnt();
    // Opened before the first pictures are here: they come in as they load.
    this.dress();
    if (!this.shown) putSheet(box, this.wanted);
    box.classList.toggle('free', !this.controls.active || this.controls.touch);
    ring[8].hidden = !own;
    const n = own ? 9 : 8;
    ring.forEach((b, i) => b.style.setProperty('--a', `${(i / n) * 360}deg`));
    box.hidden = false;
    // Whole, also when you stand near the edge.
    const room = (ring[0].offsetWidth || 80) * 2.2;
    this.x = Math.max(room, Math.min(innerWidth - room, x));
    this.y = Math.max(room, Math.min(innerHeight - room, y));
    box.style.setProperty('--x', `${this.x}px`);
    box.style.setProperty('--y', `${this.y}px`);
    this.done = done;
    this.aim(0, 0);
  }

  close(emote: number): void {
    if (!this.open) return;
    if (this.box.contains(document.activeElement)) this.back?.focus({ preventScroll: true });
    this.back = undefined;
    this.box.hidden = true;
    if (emote) this.done?.(emote);
    this.done = undefined;
  }

  // --- In the room and on the results -------------------------------------------------------------------------------

  private wave(room = false): HTMLButtonElement {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: room ? 'btn round wave' : 'btn wave', innerHTML: room ? HAND + '<b>Hold</b>' : '<span></span><i>Emotes</i>' });
    b.ariaLabel = 'Emotes';
    this.wears.push(b);
    if (room) this.tapped = b;
    const open = () => {
      const me = this.self() ?? { x: innerWidth / 2, y: innerHeight * 0.25, feet: innerHeight * 0.75, own: false };
      this.show(me.x, (me.y + me.feet) / 2, this.say, me.own);
      // Keys and gamepads go on from here, and come back to where they were.
      this.back = b;
      this.ring[0].focus({ preventScroll: true });
    };
    if (!room) { b.onclick = open; return b; }
    // In the room it is B: short, or held.
    let long = false;
    b.addEventListener('pointerdown', () => {
      long = false;
      clearTimeout(this.wait);
      this.wait = setTimeout(() => { if (!this.self()) return; long = true; open(); }, HOLD);
    });
    for (const gone of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(gone, () => clearTimeout(this.wait));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.onclick = () => { if (!long) this.any(); long = false; };
    return b;
  }
  private back?: HTMLButtonElement;

  /** You on the set: in the room by your place in the list, on the results by your number. */
  private self(): { x: number; y: number; feet: number; own: boolean } | undefined {
    const { stage } = this;
    if (this.crowd?.active) {
      const w = this.now().session?.world;
      const mine = w?.players[this.now().session!.me];
      return { x: innerWidth / 2, y: innerHeight * 0.25, feet: innerHeight * 0.75, own: mine?.role === 'killer' };
    }
    if (!stage.covers || !['menu', 'lobby', 'end'].includes(stage.showing ?? '')) return;
    const { session, lobby } = this.now();
    const ended = stage.showing === 'end';
    const spot = ended ? stage.spots().find((s) => s.id === session?.me) : stage.spots()[stage.showing === 'lobby' ? lobby?.me ?? 0 : 0];
    return spot && { ...spot, own: ended && session?.world.players[session.me].role === 'killer' };
  }

  private wait?: ReturnType<typeof setTimeout>;
  private last = 0;
  private at = -9999;
  /** Those not seen yet. When all have been, it begins anew. */
  private bag: number[] = [];
  /** Any one of the eight, never the same twice running. */
  private any(): void {
    this.teach();
    // The room shows one a second from each.
    if (performance.now() - this.at < EMOTE_PAUSE * 1000) return;
    let left = this.bag.filter((n) => n !== this.last);
    if (!left.length) left = (this.bag = [1, 2, 3, 4, 5, 6, 7, 8]).filter((n) => n !== this.last);
    const n = left[Math.floor(Math.random() * left.length)];
    this.bag = this.bag.filter((m) => m !== n);
    this.say(n);
  }

  private tapped?: HTMLButtonElement;
  private taught = false;
  private quiet?: ReturnType<typeof setTimeout>;
  /** A tap shows nothing of the wheel. One word over the button says how, until it has been opened that way once. */
  private teach(): void {
    if (this.stage.showing !== 'lobby' || this.taught || globalThis.localStorage?.getItem('wheel')) return;
    this.tapped?.classList.add('hold');
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => this.tapped?.classList.remove('hold'), 3500);
  }
  private learnt(): void {
    if (this.stage.showing !== 'lobby' || this.taught) return;
    this.taught = true;
    globalThis.localStorage?.setItem('wheel', '1');
    this.tapped?.classList.remove('hold');
  }

  /** B goes down and up again, in the room and on the results. */
  private press(): void {
    const me = this.self();
    if (!me || this.held || this.open) return;
    // At home the wheel would lie on Play.
    if (this.stage.showing === 'menu') return this.any();
    this.held = true;
    const open = () => { const me = this.self(); if (me && this.held) this.show(me.x, (me.y + me.feet) / 2, this.say, me.own); };
    clearTimeout(this.wait);
    if (this.stage.showing === 'end' || this.crowd?.active) open();
    else this.wait = setTimeout(open, HOLD);
  }
  private lift(): void {
    if (!this.held) return;
    clearTimeout(this.wait);
    this.held = false;
    if (this.open) this.close(this.chosen);
    else if (this.self() && this.stage.showing !== 'end' && !this.crowd?.active) this.any();
  }
  private padDown = false;
  private padHolds = false;
  /** Down on the cross is B in the room as in a match. The stick still walks over the buttons. Says whether it took the gamepad. */
  pad(pad: Gamepad | undefined): boolean {
    const down = !!pad?.buttons[13]?.pressed;
    if (down && !this.padDown && this.stage.covers && this.stage.showing === 'lobby' && !this.open && !document.querySelector('#settings:not([hidden]), #manual:not([hidden]), #tidings:not([hidden])')) {
      this.padHolds = true;
      this.press();
    }
    this.padDown = down;
    if (!this.padHolds) return false;
    if (this.open && pad) for (const i of [0, 2]) if (Math.hypot(pad.axes[i], pad.axes[i + 1]) > 0.5) this.aim(pad.axes[i] * 74, pad.axes[i + 1] * 74);
    if (!down) { this.padHolds = false; this.lift(); }
    return true;
  }

  private say = (emote: number): void => {
    this.last = emote;
    this.at = performance.now();
    const { lobby, session } = this.now();
    const ended = this.stage.showing === 'end';
    // In a room it shows once the host has passed it on.
    if (lobby) lobby.emote(emote);
    else {
      this.stage.emote(ended ? session!.me : 0, emote);
      this.crowd?.cheer(session?.me ?? 0, emote);
    }
  };

  private touchSelf(e: MouseEvent): void {
    const me = this.self();
    if (!me) return;
    const tall = me.feet - me.y;
    if (Math.abs(e.clientX - me.x) < tall * 0.3 && e.clientY > me.y - tall * 0.05 && e.clientY < me.feet + tall * 0.06) {
      if (this.stage.showing === 'menu') this.any();
      else this.show(me.x, (me.y + me.feet) / 2, this.say, me.own);
    }
  }

  private key(e: KeyboardEvent): void {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea')) return;
    if (e.key === 'Escape' && this.open) return this.close(0);
    const me = this.self();
    if (!me) return;
    const n = Number(/^Digit([1-9])$/.exec(meant(e))?.[1] ?? 0);
    if (n && (n < Emote.own || me.own)) this.say(n);
    if (meant(e) === 'KeyB') this.press();
  }

  // --- Phones --------------------------------------------------------------------------------------------------------

  private addButton(): void {
    const b = (this.button = Object.assign(document.createElement('button'), { className: 'say', tabIndex: -1 }));
    b.ariaLabel = 'Emotes';
    b.innerHTML = HAND;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const { session, playing } = this.now();
      const mine = session?.world.players[session.me];
      if (playing && speaks(mine)) this.show(innerWidth / 2, innerHeight / 2, (n) => (this.controls.emote = n), mine.role === 'killer' && !masked(mine));
    });
    document.getElementById('thumbs')?.append(b);
  }
}
