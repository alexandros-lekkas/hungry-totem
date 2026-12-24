/**
 * The first night on screen: one picture on the thing itself, one line from the totem, and a way to skip.
 * What is taught and when is decided by the host in src/sim/firstnight.ts. This only looks at `world.lesson`.
 */
import type * as THREE from 'three';
import { note } from './note';
import './tutorial.css';
import { pictured } from './acts';
import { face, icon, pic } from './hud-icons';
import { safe } from './safe';
import { onPress } from './still';
import { capOf, follow, type Deed } from './settings';
import { icon as button } from './ui';
import { HostSession, type Session } from './net/session';
import { makeLantern } from './render/models';
import { BOAT_REACH, IN_BOAT, REACH, isPart, nearestSpot, type GameEvent, type Player, type World } from './sim/game';
import { BOAT, HIDING_SPOTS, clamp, dist, type Vec2 } from './sim/island';
import { reach } from './sim/move';
import { stepsOf, type Lesson, type Step } from './sim/firstnight';

/** What the totem says when a step begins, and once more for whoever is stuck. The story climb owns these words. {name}: the friend. */
const LINES: Record<Step, [say: string, help?: string]> = {
  walk: ['Psst. Over here.', 'The big stone head. Over here.'],
  run: ['Now run.', 'Hold it while you walk.'],
  lantern: ['Take the lantern. Its owner is finished with it.', 'The lantern. Beside me.'],
  part: ['That fell off your boat. I may have pushed.', 'It shines. Pick it up.'],
  boat: ['Put it back on the boat. It is your only way off.', 'End of the pier. Your boat.'],
  hide: ['He heard you. Hide!', 'Into a bush. Before he sees you.'],
  friend: ['He got {name}. Help them up.', 'Stay close and hold it.'],
  lob: ['He is back. Coconut. His head.', 'Look at him. Then throw.'],
  heal: ['Not you too. Run!', 'You are hurt. Find the bandage.'],
  engine: ['All parts in. Start it.', 'Hold it until it runs.'],
  thief: ['{name} is a traitor! They took your part. Hit them!', 'Get close. Hit {name}.'],
  gift: ['Now you. Keep them here for me, and I let you live.', 'Yes or no?'],
  end: ['I may ask again. Nobody hears the answer.'],
};
/** On a phone there is no key to hold. */
const FINGERS: Partial<Record<Step, string>> = { run: 'Push the stick all the way.' };
const helpFor = (step: Step, touch: boolean): string | undefined => (touch ? FINGERS[step] : undefined) ?? LINES[step][1];
const AGAIN = 'Put it back. Quick.';
/** Said once you sit in the bush and watch him pass. */
const HIDDEN = 'He hunts by light and noise. Be neither.';
const PATCH = 'Three hits and you are down. Patch up.';

/** Seconds before an arrow shows the way, and before the totem says it once more. */
const LOST = 3;
const STUCK = 13;
const HURRY: Step[] = ['hide', 'lob', 'heal', 'thief', 'friend'];

interface Sign {
  /** Under your feet, not on a thing. */
  low?: boolean;
  at?: Vec2 & { y: number };
  html: string;
  /** Close enough to do it now. */
  near?: boolean;
}

interface Eyes {
  spot(x: number, y: number, z: number): { x: number; y: number; behind: boolean };
  lend(thing: THREE.Object3D): void;
  lent?: { x: number; y: number; z: number; power: number };
}

export class Tutorial {
  private box = document.createElement('div');
  private sign: HTMLElement;
  private wait: HTMLElement;
  private offer: HTMLElement;
  private skip: HTMLElement;
  private board: HTMLElement;
  private lamp?: THREE.Object3D;
  private n = -1;
  private from = 0;
  private helped = false;
  private patched = false;
  private robbed = false;
  private turning = 0;
  /** Whom the view turns to by itself for a moment. */
  watch?: Vec2;
  private says: GameEvent[] = [];
  private session?: Session;
  private cache = new Map<HTMLElement, string>();
  private bush = -1;

  constructor(private view: Eyes, private touch: boolean, private press: (key: string) => void) {
    this.box.id = 'night';
    this.box.hidden = true;
    this.box.innerHTML = `<div class="thing"><i>${icon('arrow')}</i><div></div></div><div class="late"></div>
      <div class="offer" hidden><button data-key="KeyF">${icon('snake')}<span>Betray them</span></button><button data-key="KeyE">${pic('boat')}<span>Leave together</span></button></div>
      <div class="school"><div class="lesson-sign"><span>TUTORIAL</span><i><u></u></i></div><button class="btn skip" type="button"></button></div>`;
    const [sign, wait, offer, school] = this.box.children as unknown as HTMLElement[];
    const [board, skip] = school.children as unknown as HTMLElement[];
    this.board = board;
    Object.assign(this, { sign, wait, offer, skip });
    [this.sign, this.wait, this.offer, this.skip] = [sign, wait, offer, skip];
    document.getElementById('hud')!.append(this.box);
    onPress(skip as HTMLButtonElement, () => this.leave());
    addEventListener('keydown', (e) => { if (e.code === 'Enter' && !e.repeat && !this.box.hidden && document.getElementById('pause')!.hidden) this.leave(); });
    for (const b of offer.querySelectorAll('button')) {
      const cap = document.createElement('kbd');
      if (!touch) b.prepend(cap);
      // Keys can be moved in the middle of the night, too.
      follow(() => (cap.innerHTML = capOf(b.dataset.key as Deed, button)));
      b.addEventListener('pointerdown', () => this.press(b.dataset.key!));
    }
  }

  /** Has somebody in this browser done it to the end? */
  static get seen(): boolean {
    return !!localStorage.getItem('taught');
  }

  private get host(): HostSession | undefined {
    return this.session instanceof HostSession ? this.session : undefined;
  }

  /** Only whoever runs the match can end it, for everybody. */
  private leave(): void {
    if (this.host?.night) note('step', { what: 'lesson skipped', ms: performance.now() });
    this.host?.night?.skip();
  }

  /** What the totem has to say, for the same road as everything else it says. */
  takeEvents(): GameEvent[] {
    return this.says.splice(0);
  }

  private say(text: string, world: World, me: number): void {
    const friend = world.players.at(-2)!.name;
    this.says.push({ type: 'tip', to: me, text: text.replace('{name}', friend), mood: 1 });
  }

  update(session: Session | undefined, time: number): void {
    const lesson = session?.world.lesson;
    const hud = document.getElementById('hud')!;
    if (!session || !lesson) {
      if (!this.box.hidden) {
        this.box.hidden = true;
        delete hud.dataset.night;
        this.view.lent = undefined;
      }
      this.lamp = this.watch = undefined;
      this.n = -1;
      return;
    }
    const { world, me } = session;
    const p = world.players[me];
    if (this.session !== session) {
      this.session = session;
      this.n = -1;
      this.lamp = undefined;
      this.robbed = false;
      const kind = this.host ? `${this.touch ? '' : '<kbd>Enter</kbd>'}Skip` : `${safe(world.players[0].name)} can skip`;
      this.skip.innerHTML = kind;
      this.skip.classList.toggle('guest', !this.host);
    }
    this.box.hidden = false;
    hud.dataset.night = lesson.step;
    this.board.firstElementChild!.textContent = lesson.step === 'end' && this.host?.night?.room !== false ? 'NOW THE MATCH' : 'TUTORIAL';
    this.board.style.setProperty('--at', String(Math.min(1, (lesson.n + 1) / stepsOf(this.host?.night?.room ?? true))));
    if (this.n !== lesson.n) {
      this.n = lesson.n;
      this.from = time;
      this.helped = this.patched = false;
      this.bush = -1;
      this.stood = undefined;
      const missing = world.items.some((i) => isPart(i) && i.holder !== IN_BOAT);
      this.say(lesson.step === 'engine' && this.robbed && missing ? AGAIN : LINES[lesson.step][0], world, me);
      this.robbed ||= lesson.step === 'thief';
    }
    const { step } = lesson;
    if (step === 'heal' && lesson.item !== undefined && !this.patched) {
      this.patched = true;
      this.from = time;
      this.say(PATCH, world, me);
    }
    if (step === 'hide' && p.hiding >= 0 && !this.patched) {
      this.patched = true;
      this.turning = time + 1.6;
      this.say(HIDDEN, world, me);
    }
    // Out of the bush you watch him: what he hears, he goes for.
    this.watch = step === 'hide' && p.hiding >= 0 && time < this.turning ? world.players.find((q) => q.role === 'killer') : undefined;
    const done = lesson.done.includes(me);
    const since = time - this.from;
    const help = helpFor(step, this.touch);
    if (since > STUCK && !done && !this.helped && help) {
      this.helped = true;
      this.say(help, world, me);
    }
    this.lantern(lesson, p);
    this.show(done && step !== 'hide' ? undefined : this.what(world, lesson, p, time), since, step);
    // Who is still at it, while you wait for them.
    const late = done && step !== 'gift' && step !== 'hide' ? world.players.filter((q) => q !== p && !q.bot && q.status === 'up' && !lesson.done.includes(q.id)) : [];
    this.set(this.wait, late.length ? `${icon('tick')}${late.map((q) => `<span>${icon(face(q.look))}</span>`).join('')}` : '');
    this.offer.hidden = step !== 'gift' || done;
  }

  private set(el: HTMLElement, html: string): void {
    if (this.cache.get(el) === html) return;
    this.cache.set(el, html);
    el.innerHTML = html;
  }

  // --- The lantern you have not picked up yet -----------------------------------------------------------------

  private lantern(lesson: Lesson, p: Player): void {
    const at = p.lantern ? undefined : lesson.lamp;
    if (at && !this.lamp) {
      this.lamp = makeLantern();
      this.lamp.position.set(at.x, at.y + 0.42, at.z);
      this.view.lend(this.lamp);
    }
    if (this.lamp) this.lamp.visible = !!at;
    this.view.lent = at && { x: at.x, y: at.y + 0.6, z: at.z, power: 7 };
  }

  // --- What to do, drawn on the thing to do it with --------------------------------------------------------------

  /** The same sign that hangs on the thing once you are there (render/interact.ts). The key comes only when it does something. */
  private deed(key: Deed, does: string, uses = '', near = false): string {
    const [picture, badge] = pictured({ does, uses });
    const cap = this.touch ? '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-width="4" opacity=".55"/><circle cx="24" cy="24" r="8" fill="currentColor"/></svg>' : capOf(key, button);
    return `<div class="deed"><span data-of="${picture}">${pic(picture)}</span>${badge && `<em>${pic(badge)}</em>`}${near ? `<kbd>${cap}</kbd>` : ''}</div>`;
  }

  private stood?: Vec2;

  private what(world: World, lesson: Lesson, p: Player, time: number): Sign | undefined {
    const { step, at, item, who } = lesson;
    if (step === 'gift' || step === 'end' || p.status !== 'up' || p.limp > 0) return undefined;
    if (p.hiding >= 0) return undefined;
    if (step === 'walk' && at) {
      // The keys lie under your feet and go after the first steps: his lantern shows the way.
      this.stood ??= { x: p.x, z: p.z };
      if (!this.touch && dist(this.stood, p) > 2 && time - this.from < STUCK) return undefined;
      if (!this.sees(at)) return { html: this.touch ? `<em class="swipe">${icon('finger')}</em>` : `<em class="swipe">${icon('mouse')}</em>` };
      return { ...(this.touch ? { at: { ...at, y: at.y + 1.5 } } : { low: true }), html: this.touch ? '<em class="stick"><i></i></em>' : `<div class="wasd">${(['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const).map((k) => `<kbd>${capOf(k, button)}</kbd>`).join('')}</div>` };
    }
    if (step === 'run' && at) return { ...(!this.touch ? { low: true } : this.sees(at) && { at: { ...at, y: at.y + 1.5 } }), html: this.touch ? '<em class="stick far"><i></i></em>' : `<kbd class="hold">${capOf('ShiftLeft', button)}</kbd><em>${pic('run')}</em>` };
    if (step === 'lantern' && at) return { at: { ...at, y: at.y + 1 }, near: reach(p, at) < REACH, html: this.deed('KeyE', 'lantern', 'take') };
    if (step === 'hide') {
      const free = (i: number) => !world.players.some((q) => q !== p && q.hiding === i);
      const here = nearestSpot(p);
      if (here >= 0 && free(here)) this.bush = here;
      if (this.bush < 0 || !free(this.bush)) this.bush = HIDING_SPOTS.map((h, i) => ({ i, d: dist(h, p) })).filter(({ i }) => free(i)).sort((a, b) => a.d - b.d)[0]?.i ?? -1;
      const spot = HIDING_SPOTS[this.bush];
      return spot && { at: { x: spot.x, y: spot.y + 1.7, z: spot.z }, near: here === this.bush, html: this.deed('KeyE', 'hide') };
    }
    if (step === 'friend') {
      const friend = world.players[who!];
      return friend.status === 'down' ? { at: { x: friend.x, y: friend.y + 1.1, z: friend.z }, near: reach(p, friend) < REACH, html: this.deed('KeyE', 'heart') } : undefined;
    }
    if (step === 'lob') {
      const him = world.players.at(-1)!;
      const near = dist(p, him) < 13;
      return him.limp > 0 ? undefined : { at: { x: him.x, y: him.y + 2.9, z: him.z }, near, html: this.deed('KeyF', 'throw', 'coconut', near) };
    }
    if (step === 'thief') {
      const thief = world.players[who!];
      if (thief.carry < 0) return undefined;
      return { at: { x: thief.x, y: thief.y + 2.3, z: thief.z }, near: dist(p, thief) < 2.5, html: this.deed('Click', 'fist', '', dist(p, thief) < 2.5) };
    }
    if (item !== undefined && step === 'heal') {
      const i = world.items[item];
      return { at: { x: i.x, y: i.y + 0.8, z: i.z }, near: reach(p, i) < REACH, html: this.deed('KeyE', 'heart', 'bandage') };
    }
    if (step === 'heal') return undefined;
    // The boat, and whatever is missing from it.
    const part = world.items.find((i) => isPart(i) && i.holder !== IN_BOAT);
    if (part && part.holder < 0) return { at: { x: part.x, y: part.y + 0.9, z: part.z }, near: reach(p, part) < REACH, html: this.deed('KeyE', 'take', part.kind) };
    const mine = part && part.holder === p.id;
    const near = dist(p, BOAT) < BOAT_REACH;
    return { at: { x: BOAT.x, y: 2.5, z: BOAT.z }, near, html: this.deed('KeyE', 'boat', part && !mine ? '' : part?.kind ?? 'run') };
  }

  private sees({ x, y, z }: Vec2 & { y: number }): boolean {
    const s = this.view.spot(x, y + 0.8, z);
    return !s.behind && s.x > innerWidth * 0.12 && s.x < innerWidth * 0.88;
  }

  private show(sign: Sign | undefined, since: number, step: Step): void {
    const el = this.sign;
    // Within reach the sign on the thing itself says it, as in every match.
    el.hidden = !sign || (!!sign.near && step !== 'thief' && step !== 'lob');
    if (!sign || el.hidden) return;
    this.set(el.lastElementChild as HTMLElement, sign.html);
    el.classList.toggle('near', !!sign.near);
    el.classList.toggle('stuck', since > STUCK);
    el.classList.toggle('free', !sign.at);
    const [w, h] = [innerWidth / 2, innerHeight / 2];
    let [x, y] = [0, h * 0.36];
    let edge = false;
    if (sign.low) y = h - 26;
    if (sign.at) {
      const s = this.view.spot(sign.at.x, sign.at.y, sign.at.z);
      [x, y] = [s.x - w, s.y - h];
      if (s.behind) [x, y] = [-x, Math.abs(y) + h * 0.3];
      const [rx, ry] = [w - (this.touch ? 62 : 130), h * (this.touch ? 0.42 : 0.62)];
      const out = Math.max(Math.abs(x) / rx, Math.abs(y) / ry);
      edge = s.behind || Math.abs(x) > rx;
      if (edge) [x, y] = [x / out, clamp(y / out, -h * 0.3, ry)];
      // Right in front of your nose it stays where you can read it.
      else y = clamp(y, -h * (this.touch && h > w ? 0.3 : 0.5), ry);
      // On a phone on its side it keeps off the thumb's buttons.
      if (edge && this.touch && w > h && x > 0) [x, y] = [Math.min(x, w - 200), Math.min(y, h - 150)];
      if (edge && since < (HURRY.includes(step) ? 0.8 : LOST)) el.hidden = true;
    }
    el.classList.toggle('edge', edge);
    el.style.transform = `translate(${Math.round(w + x)}px, ${Math.round(h + y)}px)`;
    (el.firstElementChild as HTMLElement).style.transform = edge ? `rotate(${Math.atan2(x, -y)}rad)` : '';
  }
}
