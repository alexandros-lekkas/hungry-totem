/**
 * Phone controls. The left thumb gets a stick wherever it lands, and only walks with it. The right thumb looks around, has a button
 * that runs (held, or tapped until the stick is let go) and one big button that turns into whatever can be done now. It presses the same keys as everything else, so the game knows no difference.
 */
import { hide, mark, stayed } from './still';
import './touch.css';
import { act, pictured } from './acts';
import { icon as portrait } from './hud-icons';
import { TRICKS, type Player, type World } from './sim/game';
import { FACE_SLIPS, FACE_TIME, FACE_WAIT, HIMSELF, POSED, THINGS, masked, posing, watched } from './sim/gimmick';
import { did, knows } from './known';
import { clamp, dist } from './sim/island';
import { WIND, angleBetween, radiusOf } from './sim/move';
import { carryOffer, lessonOf, ownOffer, victim, wordOf } from './sim/offer';
import { frightens } from './sim/offer';
import { thumbOffer } from './thumb';
import { atWorks } from './sim/vaults';
import { pocketOf } from './sim/gadgets';
import { useOf } from './sim/uses';
import { CONFESS_TIME, listener } from './sim/weight';
import { SIGN_NAMES, icon as sign, type IconName } from './ui';

/** What the thumbs can do to the game. */
export interface Hands {
  readonly active: boolean;
  yaw: number;
  sense: number;
  tilt(by: number): void;
  press(key: string): void;
  lift(key: string): void;
  unlock(): void;
}

/** From the middle of the stick to its edge. */
const EDGE = 54;
/** A finger that strays further than this pulls the stick along, so turning back is always quick. */
const LEASH = 76;
const SWING = 1.1;
/** Off the run button sooner than this, it was a tap: he runs on by himself. */
const TAP = 300;

interface Deed {
  key: string;
  picture: string;
  /** Said by screen readers only. */
  name: string;
  /** Gold: there is something to do here. Red: someone is in reach. Plain: what the hands do anyway. */
  /** Dark: what only the traitor does. */
  tone: 'gold' | 'red' | 'dark' | 'plain';
  hold?: boolean;
  /** How far along it is, 0 to 1. */
  share?: number;
  /** What is learned by pressing it, and the word that stands on it until then. */
  lesson?: string;
  word?: string;
  /** Happens when the finger comes off, so it can aim first. */
  aims?: boolean;
  /** And holds the musket up to the cheek until then. */
  sights?: boolean;
}

const EDGE_INK = '#24161a';
const drawn = (inside: string) => `<svg class="ui-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5.4" stroke-linejoin="round" stroke-linecap="round">${inside}</g></svg>`;
/** Pictures only a button needs: what happens, not what it is called. */
const OWN: Record<string, string> = {
  jump: drawn('<path d="M24 32V8M12 19L24 7l12 12" stroke-width="7"/><path d="M9 42h30" stroke-width="5"/>'),
  throw: drawn('<path d="M5 42C6 32 11 25 19 21" stroke-width="5.5"/><path d="M17 44c0-6 3-11 8-14" stroke-width="5"/><path d="M4 28c2-5 6-9 11-11" stroke-width="5"/><circle cx="33" cy="16" r="10.5" fill="currentColor" stroke-width="3"/>'),
  swipe: drawn('<path d="M12 6c-1 14 0 25 5 36M24 5c-1 14 0 26 5 38M36 6c-1 14 0 25 5 36" stroke-width="6.4" transform="rotate(24 24 24) translate(-2.5 0)"/>'),
  bush: drawn(`<path d="M8 41c-6-3-6-13 1-15 0-8 8-12 13-8 5-6 16-3 16 6 8 1 9 13 2 17z" fill="#8fa54a" stroke="${EDGE_INK}" stroke-width="3.6"/><path d="M13 27c2-4 6-5 9-3M30 24c3-1 6 1 7 4" stroke="#b9cb70" stroke-width="3"/><g fill="#fff6e2" stroke="${EDGE_INK}" stroke-width="2.6"><ellipse cx="19.500" cy="33" rx="4.2" ry="4.800"/><ellipse cx="30.500" cy="33" rx="4.2" ry="4.800"/></g><g fill="${EDGE_INK}" stroke="none"><circle cx="20.500" cy="33.500" r="1.900"/><circle cx="31.500" cy="33.500" r="1.900"/></g>`),
  tell: drawn(`<path d="M5 21C5 11 13 5 24 5s19 6 19 16-8 15-19 15h-4l-9 7 1-10C8 30 5 26 5 21z" fill="#b596e0" stroke="${EDGE_INK}" stroke-width="3.4"/><path d="M14 31c0-12 3-21 10-21s10 9 10 21z" fill="#3a2a3c" stroke="${EDGE_INK}" stroke-width="2.4"/><g fill="#fff" stroke="none"><ellipse cx="20.500" cy="21" rx="2.200" ry="3.200"/><ellipse cx="27.500" cy="21" rx="2.200" ry="3.200"/></g>`),
  down: drawn('<path d="M24 7v32M10 26l14 14 14-14" stroke-width="9"/>'),
};
/** The same pictures as on the signs in the world, then the flat signs all screens share, and portraits for what they do not have. */
const icon = (name: string) => act(name) ?? OWN[name] ?? ((SIGN_NAMES as string[]).includes(name) ? sign(name as IconName) : portrait(name));
const buzz = (time: number | number[]) => void navigator.vibrate?.(time);
const plain = (key: string, picture: string, name: string): Deed => ({ key, picture: icon(picture), name, tone: 'plain' });
const NO_ZOOM = { passive: false } as const;

export class Touch {
  /** Where the stick is pushed, -1 to 1. */
  readonly stick = { x: 0, y: 0, run: false };
  /** Which way the thumb leans, and how far. */
  private lean = { x: 0, y: 0, pull: 0 };
  /** The finger on the run button. `was`: he ran already when it came down. */
  private runs = { id: -1, at: 0, was: false };
  private fast = false;
  private spent = false;
  private walk = { id: -1, x: 0, y: 0 };
  private look = { id: -1, x: 0, y: 0, time: 0, slack: 0 };
  private box = document.createElement('div');
  private base: HTMLElement;
  private haunt = 'ghost';
  /** My voice goes out of the walkie-talkie right now (voice.ts). Held but muted, it does not. */
  onAir = false;
  private act: HTMLButtonElement;
  private jump: HTMLButtonElement;
  private toss: HTMLButtonElement;
  private trick: HTMLButtonElement;
  private lamp: HTMLButtonElement;
  private pocket: HTMLButtonElement;
  private pause: HTMLButtonElement;
  private sprint: HTMLButtonElement;
  /** A finger that shows how, one for each half of the screen. */
  private how = (['move', 'look'] as const).map((what) => Object.assign(document.createElement('div'), { className: `how ${what}`, hidden: true, innerHTML: `${sign('finger')}<b>${what === 'move' ? 'Walk' : 'Look'}</b>` }));
  private now = document.createElement('div');
  private taught = '';
  private deeds = new Map<HTMLElement, Deed | undefined>();
  private pressed = new Map<HTMLElement, Deed>();
  private gripping = false;
  private gripFrom = 0;
  /** A second tap must not undo the first: hide and come out, pick up and put down. */
  private calmUntil = 0;
  private awake?: WakeLockSentinel;
  private playing = false;
  /** In a room with friends, match or not. */
  private company = false;
  /** Before a lock the buttons make room for it. */
  private aside = false;
  /** He is on the ground. */
  private lies = false;
  /** Still waiting for full screen. */
  private small = false;
  private last?: { hp: number; status: string; snared: boolean; hurt: number; hold: number };

  constructor(private canvas: HTMLElement, private hands: Hands) {
    this.box.id = 'thumbs';
    this.box.innerHTML = '<div class="stick"><i></i></div>';
    this.base = this.box.firstElementChild as HTMLElement;
    const add = (name: string, picture = '', label = '') => {
      const b = Object.assign(document.createElement('button'), { className: name, innerHTML: `<span>${picture && icon(picture)}</span>`, tabIndex: -1, hidden: name !== 'stop' });
      if (label) b.ariaLabel = label;
      this.box.append(b);
      return b;
    };
    this.act = add('act');
    this.jump = add('jump', 'jump', 'Jump');
    this.toss = add('toss');
    this.trick = add('trick');
    this.pocket = add('pocket');
    this.lamp = add('lamp', 'lantern', 'Lantern');
    this.pause = add('stop', 'pause', 'Pause');
    this.sprint = add('sprint', 'run', 'Run');
    this.deeds.set(this.jump, plain('Space', 'jump', 'Jump')).set(this.lamp, plain('KeyL', 'lantern', 'Lantern'));
    this.jump.dataset.key = 'Space';
    this.lamp.dataset.key = 'KeyL';
    this.now.hidden = true;
    this.box.append(...this.how, this.now);
    document.getElementById('hud')!.append(this.box);
    for (const b of [this.act, this.jump, this.toss, this.trick, this.lamp, this.pocket]) b.addEventListener('pointerdown', (e) => this.push(b, e));
    this.sprint.addEventListener('pointerdown', (e) => this.dash(e));
    // A look around may begin there.
    this.pause.addEventListener('pointerdown', (e) => { if (this.hands.active && this.look.id < 0) this.aim(e, 9); });
    this.pause.addEventListener('pointerup', (e) => { if (this.playing && stayed(this.pause, e)) this.hands.unlock(); });
    canvas.addEventListener('pointerdown', (e) => this.land(e));
    addEventListener('pointermove', (e) => this.move(e));
    addEventListener('pointerup', (e) => this.leave(e, true));
    addEventListener('pointercancel', (e) => this.leave(e, false));
    // Safari keeps the screen on only for whoever has just touched it, and a slow room opens later than that.
    for (const type of ['pointerup', 'touchend']) addEventListener(type, () => {
      if ((this.playing || this.company) && !this.awake) void this.stayAwake();
    }, { capture: true, passive: true });
    // Turning the phone lets go. Bars that come or go, below or at the side, must not stop a run.
    const upright = () => innerHeight > innerWidth;
    let was = upright();
    addEventListener('resize', () => {
      if (upright() === was) return;
      was = upright();
      this.rest();
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.playing && !this.company) return;
      if (document.hidden) { if (this.playing) this.hands.unlock(); }
      // The lock on the screen went when the page did.
      else {
        this.awake = undefined;
        void this.stayAwake();
      }
    });
    // Leaving full screen on Android is how people look for a way out. On an iPad a swipe down does it, which is only looking around.
    document.addEventListener('fullscreenchange', () => {
      if (/Android/.test(navigator.userAgent) && !document.fullscreenElement && this.playing) this.hands.unlock();
    });
    this.keepStill();
  }

  /** No zoom, no scrolling, no magnifying glass, no swipe back to the last page. */
  private keepStill(): void {
    const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
    document.addEventListener('gesturestart', stop, NO_ZOOM);
    document.addEventListener('dblclick', stop, NO_ZOOM);
    document.addEventListener('touchmove', (e) => {
      if (e.touches.length > 1 || !(e.target as HTMLElement).closest?.('.screen')) stop(e);
    }, NO_ZOOM);
    for (const place of [this.canvas, this.box]) place.addEventListener('touchstart', stop, NO_ZOOM);
  }

  // --- A match begins, stops, goes on -----------------------------------------------------

  start(): void {
    this.playing = true;
    this.last = undefined;
    (document.activeElement as HTMLElement | null)?.blur?.();
    scrollTo(0, 0);
    void this.stayAwake();
    // Hides the browser's bars where it can. iPhones only do that from the home screen.
    this.fill();
  }

  /** Browsers allow this only just after a tap, and loading can take longer. Then the next finger that comes off asks again. */
  private fill(): void {
    // Apple's browsers would take playing for typing and stop the page (whole.ts). Only they have `standalone`.
    this.small = !('standalone' in navigator) && !document.fullscreenElement && Math.min(innerWidth, innerHeight) < 600 && !!document.documentElement.requestFullscreen;
    if (this.small && navigator.userActivation?.isActive !== false) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { this.small = false; }, () => undefined);
  }

  stop(): void {
    this.playing = this.small = false;
    this.rest();
    this.mayDim();
  }

  /** While friends wait for each other nobody touches the screen, and a phone that goes dark drops out of the room. */
  among(friends: boolean): void {
    if (friends === this.company) return;
    this.company = friends;
    if (friends) void this.stayAwake();
    else this.mayDim();
  }
  private mayDim(): void {
    if (this.playing || this.company) return;
    void this.awake?.release().catch(() => undefined);
    this.awake = undefined;
  }

  private async stayAwake(): Promise<void> {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if ((this.playing || this.company) && !this.awake) this.awake = lock;
      else await lock?.release();
    } catch { /* Low battery, or an old phone. */ }
  }

  /** Takes every finger off. */
  private rest(): void {
    this.walk.id = this.look.id = this.runs.id = -1;
    this.fast = false;
    this.lean = { x: 0, y: 0, pull: 0 };
    this.go();
    this.base.classList.remove('on');
    this.base.removeAttribute('style');
    for (const [b, deed] of this.pressed) {
      b.classList.remove('down');
      this.hands.lift(deed.key);
      if (deed.sights) this.lower();
    }
    this.pressed.clear();
    this.drop();
  }

  /** The thumb on Fire holds the gun up while it aims. Off it fires, and the gun stays up until the ball is out. */
  private lower(after = 0): void {
    clearTimeout(this.lowers);
    if (after) this.lowers = setTimeout(() => this.lower(), after);
    else this.hands.lift('Grab');
  }
  private lowers: ReturnType<typeof setTimeout> | undefined;

  private drop(): void {
    if (this.gripping) this.hands.lift('KeyQ');
    this.gripping = false;
  }

  // --- Fingers -------------------------------------------------------------------------------

  private land(e: PointerEvent): void {
    if (!this.hands.active) return;
    const tall = innerHeight > innerWidth;
    if (this.walk.id < 0 && e.clientX < innerWidth * (tall ? 0.5 : 0.42) && e.clientY > innerHeight * (tall ? 0.4 : 0.25)) {
      // Near the rim of the screen there is no room to push, so the stick stands a little further in.
      const x = Math.max(e.clientX, 46);
      const y = Math.min(e.clientY, innerHeight - 46);
      this.walk = { id: e.pointerId, x, y };
      this.base.classList.add('on');
      this.steer(e.clientX, e.clientY);
    } else if (this.look.id < 0) this.aim(e, 0);
  }

  private aim(e: PointerEvent, slack: number): void {
    this.look = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, slack };
  }

  private move(e: PointerEvent): void {
    if (e.pointerId === this.walk.id) return this.steer(e.clientX, e.clientY);
    const { look } = this;
    if (e.pointerId !== look.id) return;
    const dx = e.clientX - look.x;
    const dy = e.clientY - look.y;
    // A thumb on a button rolls a little without meaning to look.
    if (look.slack && Math.hypot(dx, dy) < look.slack) return;
    const first = look.slack > 0;
    const gap = Math.max(4, e.timeStamp - look.time);
    Object.assign(look, { x: e.clientX, y: e.clientY, time: e.timeStamp, slack: 0 });
    if (first) return;
    // Slow for aiming, quick for turning round.
    const rate = (0.0046 + 0.0024 * Math.min(1, Math.hypot(dx, dy) / gap / 0.9)) * this.hands.sense;
    this.hands.yaw -= dx * rate;
    this.hands.tilt(dy * rate * 0.8);
  }

  private steer(px: number, py: number): void {
    const { walk, base } = this;
    // Tablets have a bigger stick, as in touch.css.
    const size = Math.min(innerWidth, innerHeight) >= 700 ? 1.3 : 1;
    const [edge, leash] = [EDGE * size, LEASH * size];
    let x = px - walk.x;
    let y = py - walk.y;
    const far = Math.hypot(x, y);
    if (far > leash) {
      walk.x += x * (1 - leash / far);
      walk.y += y * (1 - leash / far);
      x = px - walk.x;
      y = py - walk.y;
    }
    const out = Math.min(far, edge);
    const [ux, uy] = far ? [x / far, y / far] : [0, 0];
    const pull = clamp((far / edge - 0.12) / 0.6, 0, 1);
    this.lean = { x: ux, y: uy, pull };
    this.go();
    for (const [key, value] of [['left', walk.x], ['top', walk.y], ['--x', ux * out], ['--y', uy * out]] as const) base.style.setProperty(key, `${value}px`);
    base.style.bottom = 'auto';
  }

  /** What the stick and the run button come to. Whoever runs, runs: a thumb that is not quite at the rim costs no speed. */
  private go(): void {
    const { x, y, pull } = this.lean;
    const run = this.fast && pull > 0.3;
    const by = run ? 1 : pull;
    Object.assign(this.stick, { x: x * by, y: y * by, run });
    this.base.classList.toggle('run', run);
    this.sprint.classList.toggle('on', this.fast);
  }

  /** Held, he runs until the finger is off. Tapped, until the stick is let go, he is out of breath, or a second tap. */
  private dash(e: PointerEvent): void {
    if (!this.hands.active) return;
    if (this.look.id < 0) this.aim(e, 9);
    if (this.spent || this.runs.id >= 0) return;
    if (this.sprint.dataset.word) did('thumb sprint');
    this.runs = { id: e.pointerId, at: performance.now(), was: this.fast };
    this.sprint.classList.add('down');
    buzz(10);
    this.fast = true;
    this.go();
  }

  private slow(): void {
    this.runs.id = -1;
    this.sprint.classList.remove('down');
    if (!this.fast) return;
    this.fast = false;
    this.go();
  }

  private leave(e: PointerEvent, meant: boolean): void {
    if (this.small && meant && this.playing) {
      this.fill();
      this.small = false;
    }
    if (e.pointerId === this.walk.id) {
      this.walk.id = -1;
      this.lean = { x: 0, y: 0, pull: 0 };
      if (this.runs.id < 0) this.fast = false;
      this.go();
      this.base.classList.remove('on');
      this.base.removeAttribute('style');
    }
    if (e.pointerId === this.look.id) this.look.id = -1;
    if (e.pointerId === this.runs.id) {
      const tap = meant && !this.runs.was && performance.now() - this.runs.at < TAP;
      if (!tap) this.slow();
      this.runs.id = -1;
      this.sprint.classList.remove('down');
    }
    for (const [b, deed] of this.pressed) {
      if (Number(b.dataset.finger) !== e.pointerId) continue;
      this.pressed.delete(b);
      b.classList.remove('down');
      if (deed.aims && meant) this.hands.press(deed.key);
      this.hands.lift(deed.key);
      if (deed.sights) this.lower(meant ? 550 : 0);
    }
  }

  private push(b: HTMLButtonElement, e: PointerEvent): void {
    const deed = this.deeds.get(b);
    if (!this.hands.active || !deed) return;
    // The same finger can go on to look around.
    if (this.look.id < 0 && b !== this.lamp) this.aim(e, 9);
    // Holding undoes nothing, and a thumb that is down already would wait for ever.
    if (b === this.act && performance.now() < this.calmUntil && deed.key !== 'Space' && !deed.hold) return;
    if (b.dataset.word && b.dataset.lesson) did(`thumb ${b.dataset.lesson}`);
    b.dataset.finger = String(e.pointerId);
    b.classList.add('down');
    buzz(8);
    // Jumping takes the gun down, and the shot with it.
    if (b === this.jump) for (const [other, { sights }] of this.pressed) if (sights) {
      this.pressed.delete(other);
      other.classList.remove('down');
      this.lower();
    }
    this.pressed.set(b, deed);
    if (deed.sights) {
      clearTimeout(this.lowers);
      this.hands.press('Grab');
    }
    if (deed.key === 'KeyQ') {
      if (this.gripping) this.drop();
      else {
        this.gripping = true;
        this.gripFrom = performance.now();
        this.hands.press('KeyQ');
      }
      this.pressed.set(b, { ...deed, key: '' });
    } else if (!deed.aims) this.hands.press(deed.key);
    if (b === this.act && deed.key !== 'Space' && deed.key !== 'Click' && !deed.hold) this.calmUntil = performance.now() + 380;
  }

  // --- What the buttons are right now ------------------------------------------------------------

  private set(b: HTMLButtonElement, deed: Deed | undefined): void {
    const old = this.deeds.get(b);
    if (old?.key === deed?.key && old?.picture === deed?.picture && old?.tone === deed?.tone && old?.hold === deed?.hold) return;
    this.deeds.set(b, deed);
    hide(b, !deed);
    if (!deed) return;
    if (old?.picture !== deed.picture) {
      const span = b.firstElementChild!;
      // Painted at once: a gold button without its picture says nothing.
      span.innerHTML = deed.picture.replaceAll('<img ', '<img decoding="sync" ');
      // Restarts the small jump that says "this has changed".
      if (deed.tone !== 'plain') span.getAnimations().forEach((a) => { a.cancel(); a.play(); });
    }
    b.ariaLabel = deed.name;
    mark(b, 'key', deed.key);
    b.dataset.tone = deed.tone;
    b.classList.toggle('hold', !!deed.hold);
  }

  /** `trip`: milliseconds until the host has answered a key. `sure`: a throw or a shot would hit him now. */
  update(world: World, me: number, trip = 0, sure = false): void {
    const p = world.players[me];
    if (!p) return;
    const now = performance.now();
    this.feelIt(world, p);
    const up = p.status === 'up' && p.hiding < 0;
    const mayAct = world.phase === 'play' && p.limp <= 0 && !(p.role === 'killer' && world.killerWait > 0);
    // Letting go before the host's answer is here would throw whom he has just picked up.
    if (this.gripping && p.grip < 0 && now - this.gripFrom > Math.max(350, trip + 150)) this.drop();

    const prey = this.prey(world, p);
    // A lesson that tells him to lie still offers no blow meanwhile.
    const deed = mayAct && world.lesson?.step !== 'lure' ? this.best(world, p, prey) : undefined;
    this.set(this.act, deed);
    this.word(this.act, deed);
    // Held down, he goes on swinging, and turns to who is right in front of him.
    if (this.pressed.get(this.act)?.key === 'Click' && p.role === 'killer') {
      if (prey) this.hands.yaw += angleBetween(p.aim, Math.atan2(prey.x - p.x, prey.z - p.z)) * 0.12;
      if (p.cooldown <= 0) this.hands.press('Click');
    }
    const share = deed?.hold ? deed.share ?? 0 : p.role === 'killer' && deed?.key === 'Click' ? 1 - clamp(p.cooldown / SWING, 0, 1) : 1;
    this.full(this.act, share);

    // Knocked down, every jump gets him up sooner: it is the one button he has then.
    const lies = up && p.role === 'killer' && p.limp > 0 && world.phase === 'play';
    hide(this.jump, !lies && (!up || !mayAct || deed?.key === 'Space'));
    if (lies !== this.lies) {
      this.lies = lies;
      this.jump.classList.toggle('sure', lies);
      this.word(this.jump, lies ? { lesson: 'up', word: 'Get up' } : {});
    }
    const held = world.items[p.carry];
    // The big button helps a fallen friend up. Whichever of the two beside it is free carries them.
    const friend = mayAct && !this.gripping ? carryOffer(world, p) : undefined;
    const carry: Deed | undefined = friend && { key: 'KeyQ', picture: `${icon(friend.does)}<em>${icon(friend.uses!)}</em>`, name: friend.text, tone: 'gold', lesson: friend.lesson, word: friend.text };
    const spare = p.role === 'traitor' && !p.caught ? this.toss : this.trick;
    this.set(this.toss, carry && spare === this.toss ? carry : !up || !mayAct ? undefined
      : held?.kind === 'musket' && p.role !== 'killer' ? held.loaded ? { key: 'Click', picture: portrait('ball'), name: 'Fire', tone: 'red', aims: true, sights: true, lesson: 'musket', word: 'Fire' } : undefined
      : held ? { key: 'Click', picture: icon('throw'), name: 'Throw', tone: 'plain', aims: true, lesson: 'toss', word: 'Throw' }
      : p.role === 'survivor' && p.food > 0 ? { key: 'KeyF', picture: icon('coconut'), name: 'Throw food', tone: 'plain', aims: true, lesson: 'lob', word: 'Throw' } : undefined);
    const trick = !up || !mayAct || p.carry >= 0 || p.grip >= 0 ? '' : p.role === 'killer' ? world.killerLook : p.role === 'traitor' && !p.caught ? 'whisper' : '';
    // Lit when it would work on someone right now.
    const own = trick && p.role !== 'survivor' ? ownOffer(world, p) : undefined;
    // In a borrowed face the button wears it too, and takes it off.
    const worn = (trick === 'clown' && masked(p)) || (trick === 'junkman' && posing(p));
    // Would somebody see him fold up? Then an eye, else the button lights up.
    const folds = trick === 'junkman' && !worn && p.trick <= 0 && world.killerWait <= 0;
    const eyed = folds && watched(world, p);
    const safe = folds && !eyed;
    // The step of a chapter that wants his trick lights the button up.
    const asked = world.lesson?.sign;
    const told = asked?.key === 'KeyF' && dist(p, asked.at) < (asked.reach ?? 2);
    this.set(this.trick, carry && spare === this.trick ? carry : worn ? { key: 'KeyF', picture: `${portrait(posing(p) ? THINGS[p.guise! - POSED] : `face-${p.guise}`)}<em>${icon('close')}</em>`, name: posing(p) ? 'Get up' : 'Take it off', tone: 'plain' } : own?.does === 'steal' ? { key: 'KeyF', picture: `${icon('mask')}<em>${icon(own.uses!)}</em>`, name: own.text, tone: 'dark' } : trick ? { ...plain('KeyF', { fisherman: 'hook', clown: 'gift', hermit: 'snare', junkman: 'take', whisper: 'tell' }[trick], 'Trick'), ...(trick === 'clown' ? { picture: `${icon('mask')}<em>${icon('gift')}</em>` } : trick === 'whisper' ? { picture: victim(world, p) ? `${icon(`face-${world.killerLook}`)}<em>${icon('tell')}</em>` : icon('scream') } : eyed ? { picture: `${icon('take')}<em>${icon('eye')}</em>` } : {}), tone: told || safe ? 'gold' : !own || own.lesson ? 'plain' : own.dark ? 'dark' : 'gold' } : undefined);
    this.word(this.trick, carry && spare === this.trick ? carry : own?.does === 'steal' ? { lesson: 'steal', word: 'Steal' } : told && trick && !worn ? { lesson: `school ${trick}`, word: { fisherman: 'Hook', clown: 'Disguise', hermit: 'Trap', junkman: 'Turn into a part', whisper: 'Tell' }[trick] } : trick && !worn ? { lesson: `trick ${trick}`, word: { fisherman: 'Hook', clown: 'Disguise', hermit: 'Trap', junkman: 'Turn into a part', whisper: 'Tell' }[trick] } : {});
    this.word(this.toss, this.deeds.get(this.toss));
    this.toss.classList.toggle('food', !held);
    this.toss.classList.toggle('sure', sure);
    this.trick.classList.toggle('worn', worn);
    this.trick.classList.toggle('slips', worn && p.trick < FACE_WAIT - FACE_SLIPS);
    if (trick) this.full(this.trick, worn ? clamp((p.trick - FACE_WAIT + FACE_TIME) / FACE_TIME, 0, 1) : 1 - clamp(p.trick / TRICKS[trick], 0, 1));
    const toy = pocketOf(world, p);
    const use = toy && useOf(toy.kind);
    this.set(this.pocket, up && mayAct && use ? { key: 'KeyR', picture: portrait(toy.kind === 'walkie' && this.onAir ? 'walkie on' : toy.kind), name: use.deed, tone: 'plain', aims: use.aims, lesson: `pocket ${toy.kind}`, word: use.deed } : undefined);
    // Fallen or hidden with the finger on it: the button is gone, so nothing may go on, least of all a microphone.
    if (!this.deeds.get(this.pocket) && this.pressed.delete(this.pocket)) {
      this.pocket.classList.remove('down');
      this.hands.lift('KeyR');
    }
    this.word(this.pocket, this.deeds.get(this.pocket));
    this.pocket.classList.toggle('on', toy?.kind === 'walkie' ? this.onAir : p.using > 0);
    hide(this.lamp, !up || p.role === 'killer');
    this.lamp.classList.toggle('on', p.lantern);
    const aside = up && mayAct && atWorks(p, this.aside ? 2.5 : 2.1);
    if (aside !== this.aside) this.box.classList.toggle('aside', (this.aside = aside));
    hide(this.base, p.hiding >= 0 || p.status === 'escaped');
    // Out of breath the button goes dark and fills up again. It has to be pressed anew, or he would stutter on every little rest.
    const mayRun = up && !lies && !aside && !masked(p);
    this.spent = p.tired;
    if (p.tired || !mayRun) this.slow();
    hide(this.sprint, !mayRun);
    this.word(this.sprint, { lesson: 'sprint', word: 'Run' });
    this.full(this.sprint, p.tired ? p.stamina / WIND : p.stamina / 100);
    for (const e of [this.sprint, this.base]) e.classList.toggle('spent', p.tired);
    // Red before it runs out, not only after.
    this.base.classList.toggle('tired', p.tired || p.stamina < 30);
    this.base.style.setProperty('--left', `${Math.round(p.stamina)}%`);
  }

  /** What somebody new has never done yet (hud.ts). */
  show({ move, look }: { move: boolean; look: boolean }): void {
    hide(this.how[0], !move);
    hide(this.how[1], !look);
  }

  /** On the button itself, until it has been pressed twice. */
  private word(b: HTMLElement, { lesson, word = '' }: Pick<Deed, 'lesson' | 'word'> = {}): void {
    const text = lesson && !knows(lesson) && !knows(`thumb ${lesson}`) ? word : '';
    if (b.dataset.lesson !== lesson) b.dataset.lesson = lesson ?? '';
    if ((b.dataset.word ?? '') === text) return;
    b.dataset.word = text;
    const at = b.querySelector('.word') ?? b.appendChild(Object.assign(document.createElement('b'), { className: 'word' }));
    at.textContent = text;
  }

  /** The one thing worth knowing now (hud.ts says when). */
  teach(what: string): void {
    if (what === this.taught) return;
    this.taught = what;
    this.word(this.jump, what === 'jump' ? { lesson: 'jump', word: 'Jump' } : what === 'wall' ? { lesson: 'wall', word: 'Twice' } : {});
    this.word(this.lamp, what === 'lamp' ? { lesson: 'lamp', word: 'Light' } : {});
    const word = { map: 'Map', heavy: 'Together', load: 'Stand still', cough: 'Out of breath' }[what] ?? '';
    this.now.className = `how ${what}`;
    this.now.innerHTML = word && `${what === 'heavy' ? icon('people') : what === 'load' ? icon('musket') : what === 'cough' ? icon('noise') : sign('finger')}<b>${word}</b>`;
    hide(this.now, !word);
  }

  private full(b: HTMLElement, share: number): void {
    const text = `${Math.round(share * 50) * 2}%`;
    if (b.dataset.full === text) return;
    b.dataset.full = text;
    b.style.setProperty('--full', text);
    b.classList.toggle('wait', share < 1);
  }

  /** Someone he could hit by swinging now. Of a killer in disguise the button says nothing. */
  private prey(world: World, p: Player): Player | undefined {
    const far = p.role === 'killer' ? 3.4 : 1.6;
    return world.players
      .filter((q) => q !== p && q.status === 'up' && q.hiding < 0 && (p.role === 'killer' || (q.role === 'killer' && (q.guise ?? HIMSELF) === HIMSELF)) && dist(p, q) < far && Math.abs(q.y - p.y) < 1.7)
      .filter((q) => Math.abs(angleBetween(p.aim, Math.atan2(q.x - p.x, q.z - p.z))) < 0.95)
      .sort((a, b) => dist(a, p) - dist(b, p))[0];
  }

  /** The one thing worth doing right now. */
  private best(world: World, p: Player, prey?: Player): Deed | undefined {
    if (p.grip >= 0 || this.gripping) return { key: 'KeyQ', picture: icon('throw'), name: 'Throw', tone: 'gold', lesson: 'hurl', word: 'Throw' };
    const killer = p.role === 'killer';
    const swing: Deed = { key: 'Click', picture: icon(killer ? 'swipe' : 'fist'), name: 'Hit', tone: prey && !(killer && p.cooldown > 0) ? 'red' : 'plain', ...(prey && { lesson: 'hit', word: 'Hit' }) };
    const free = p.status === 'up' && p.hiding < 0 && p.snared <= 0 && p.heldBy < 0;
    if (free && prey && p.carry < 0) return swing;
    const offer = thumbOffer(world, p);
    if (offer) {
      const { hold, goes, share, text } = offer;
      // The thing itself is the bigger picture when it is about taking it.
      const [big, small] = pictured(offer);
      const key = offer.key === 'hit' ? 'Click' : offer.key === 'grab' ? 'KeyQ' : offer.key === 'Space' ? 'Space' : `Key${offer.key}`;
      // The hands stay shut by themselves here, so a tap is enough to grab.
      // Nothing to press now: plain wood, and the ring runs by itself.
      if (goes) return { key, picture: icon(big) + (small ? `<em>${icon(small)}</em>` : ''), name: text, tone: 'plain', hold: true, share, lesson: lessonOf(offer), word: wordOf(offer) };
      return { key, lesson: lessonOf(offer), word: wordOf(offer), picture: icon(big) + (small ? `<em>${icon(small)}</em>` : ''), name: text, tone: 'gold', hold: hold && key !== 'KeyQ', share };
    }
    if (p.status === 'ghost') {
      // He lies there already: a shout is lost on him, so nothing shines.
      if ((frightens(world, p)?.limp ?? 0) > 0) return plain('KeyF', 'ghost', 'Boo');
      if (p.trick <= 0) this.haunt = ownOffer(world, p)?.does ?? 'ghost';
      const name = this.haunt === 'hurl' ? 'Throw' : 'Boo';
      return p.trick > 0 ? plain('KeyF', this.haunt, name) : { key: 'KeyF', picture: icon(this.haunt), name, tone: 'gold' };
    }
    if (!free) return undefined;
    const ear = listener(world.players, p);
    if (ear) return { key: 'KeyE', picture: `${icon(`face-${ear.look % 8}`)}<em>${icon('no heart')}</em>`, name: 'Confess', tone: 'dark', hold: true, share: p.hold / CONFESS_TIME };
    if (p.carry >= 0) return { ...plain('KeyG', 'drop', 'Drop'), lesson: 'drop', word: 'Drop', picture: `${portrait(world.items[p.carry].kind)}<em>${icon('down')}</em>` };
    const near = radiusOf(p) + 0.6;
    const [x, z] = [p.x + Math.sin(p.aim) * 1.05, p.z + Math.cos(p.aim) * 1.05];
    if (world.props.some((o) => Math.hypot(o.x - x, (o.y - p.y - 0.7) * 0.6, o.z - z) < near)) return { key: 'KeyQ', picture: icon('take'), name: 'Grab', tone: 'gold', lesson: 'grab', word: 'Grab' };
    return swing;
  }

  /** What happens to you, felt in the hand. */
  private feelIt(world: World, p: Player): void {
    const hurt = p.role === 'killer' ? world.players.reduce((sum, q) => sum + q.hp, 0) : 0;
    const now = { hp: p.hp, status: p.status, snared: p.snared > 0, hurt, hold: p.hold };
    const was = this.last;
    this.last = now;
    if (!was) return;
    if (p.status !== was.status) buzz(p.status === 'down' ? [70, 50, 140] : 40);
    else if (p.hp < was.hp) buzz(60);
    else if (hurt < was.hurt) buzz(30);
    else if (now.snared && !was.snared) buzz([30, 40, 30]);
    else if (was.hold > 3.4 && !p.hold) buzz(25);
  }
}

