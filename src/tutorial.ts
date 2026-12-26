/**
 * How to play on screen: one picture on the thing itself, one line from the totem, and the door.
 * What is taught and when is decided by the chapters in src/sim/school/. This only draws `world.lesson`.
 */
import type * as THREE from 'three';
import { note } from './note';
import './tutorial.css';
import { lookSign, walkKeys } from './who';
import { pictured } from './acts';
import { icon, pic } from './hud-icons';
import { capOf, follow, type Deed } from './settings';
import { icon as button } from './ui';
import { onPress } from './still';
import { HostSession, type Session } from './net/session';
import { makeLantern } from './render/models';
import type { GameEvent, Player } from './sim/game';
import { offThumbs } from './render/offthumbs';
import { clamp, dist, type Vec2 } from './sim/island';
import type { SchoolLesson, Sign } from './sim/school/chapter';

/** Seconds before an arrow shows the way, and before the totem says it once more. */
const LOST = 3;
const STUCK = 13;

/** The chapters somebody in this browser has done. */
const learnt = (): string[] => {
  try {
    const all: unknown = JSON.parse(localStorage.getItem('school') ?? '[]');
    return Array.isArray(all) ? all.filter((c) => typeof c === 'string') : [];
  } catch { return []; }
};
export const hasDone = (id: string): boolean => learnt().includes(id) || (id === 'first' && Tutorial.seen);

/** Without `at` it hangs over you, `low` under your feet. */
interface Drawn { at?: Sign['at']; low?: boolean; html: string; near: boolean }

interface Eyes {
  spot(x: number, y: number, z: number): { x: number; y: number; behind: boolean };
  lend(thing: THREE.Object3D): void;
  lent?: { x: number; y: number; z: number; power: number };
}

export class Tutorial {
  private box = document.createElement('div');
  private sign: HTMLElement;
  private offer: HTMLElement;
  private door: HTMLElement;
  private school: HTMLElement;
  private lamp?: THREE.Object3D;
  private n = -1;
  private line = -1;
  private from = 0;
  private helped = false;
  /** Whom the view turns to by itself for a moment. */
  watch?: Vec2;
  private says: GameEvent[] = [];
  private session?: Session;
  private cache = new Map<HTMLElement, string>();

  constructor(private view: Eyes, private touch: boolean, private press: (key: string) => void) {
    this.box.id = 'night';
    this.box.hidden = true;
    this.box.innerHTML = `<div class="thing"><i>${icon('arrow')}</i><div></div></div>
      <div class="offer" hidden><button data-key="KeyF">${icon('snake')}<span>Sell a friend</span></button><button data-key="KeyE">${pic('people')}<span>Stay loyal</span></button></div>
      <div class="school"><div class="lesson-sign"><span>TUTORIAL</span><i><u></u></i><b>${icon('tick')}</b></div><button class="btn skip" type="button">${touch ? '' : '<kbd>Enter</kbd>'}Leave</button></div>`;
    [this.sign, this.offer, this.school] = this.box.children as unknown as HTMLElement[];
    this.door = this.school.lastElementChild as HTMLElement;
    document.getElementById('hud')!.append(this.box);
    onPress(this.door as HTMLButtonElement, () => this.leave());
    addEventListener('keydown', (e) => { if (e.code === 'Enter' && !e.repeat && !this.box.hidden && document.getElementById('pause')!.hidden) this.leave(); });
    for (const b of this.offer.querySelectorAll('button')) {
      const cap = document.createElement('kbd');
      if (!touch) b.prepend(cap);
      // Keys can be moved in the middle of the night, too.
      follow(() => (cap.innerHTML = capOf(b.dataset.key as Deed, button)));
      b.addEventListener('pointerdown', () => this.press(b.dataset.key!));
    }
  }

  /** Has somebody in this browser done the first chapter to the end? */
  static get seen(): boolean {
    return !!localStorage.getItem('taught');
  }

  private leave(): void {
    const night = this.session instanceof HostSession ? this.session.night : undefined;
    if (night) note('step', { what: `lesson left: ${night.id} ${night.step}`, ms: performance.now() });
    night?.leave();
  }

  /** What the totem has to say, for the same road as everything else it says. */
  takeEvents(): GameEvent[] {
    return this.says.splice(0);
  }

  private say(text: string, me: number): void {
    this.says.push({ type: 'tip', to: me, text, mood: 1 });
  }

  update(session: Session | undefined, time: number): void {
    // An older page may still teach its guests. It draws that for itself only.
    const lesson = session instanceof HostSession ? session.world.lesson : undefined;
    const hud = document.getElementById('hud')!;
    if (!session || !lesson) {
      if (!this.box.hidden) {
        this.box.hidden = true;
        delete hud.dataset.night;
        this.view.lent = undefined;
      }
      this.session = this.lamp = this.watch = undefined;
      return;
    }
    const { world, me } = session;
    const p = world.players[me];
    if (this.session !== session) {
      this.session = session;
      this.n = this.line = -1;
      this.school.classList.remove('did');
      this.lamp = undefined;
    }
    this.box.hidden = false;
    hud.dataset.night = lesson.step;
    this.school.classList.toggle('free', lesson.free);
    this.school.firstElementChild!.firstElementChild!.textContent = lesson.free ? 'DONE' : 'TUTORIAL';
    (this.school.firstElementChild as HTMLElement).style.setProperty('--at', String(lesson.n / lesson.of));
    if (this.n !== lesson.n) {
      // Something was just done, and not merely begun.
      if (this.n >= 0) {
        this.school.classList.remove('did');
        void this.school.offsetWidth;
        this.school.classList.add('did');
      }
      this.n = lesson.n;
      this.from = time;
      this.helped = false;
      this.stood = undefined;
      if (lesson.free) this.keep(lesson.chapter);
      // Nothing more to say: what it said about the last step is over too.
      if (lesson.free && this.line === lesson.line) document.getElementById('tip')!.hidden = true;
    }
    if (this.line !== lesson.line) {
      this.line = lesson.line;
      this.from = time;
      if (lesson.say) {
        let words = lesson.say;
        if (lesson.chapter === 'first' && lesson.step === 'walk') words = 'Walk to the totem.';
        if (lesson.chapter === 'stop' && lesson.step === 'coconut') words = 'Throw a coconut at the killer.';
        if (lesson.chapter === 'save' && lesson.step === 'treat') words = `Throw a coconut to heal ${world.players[1].name}.`;
        this.say(words, me);
      }
    }
    this.watch = lesson.watch;
    const since = time - this.from;
    const help = (this.touch ? lesson.finger : undefined) ?? lesson.help;
    if (since > STUCK && !lesson.ok && !this.helped && help) {
      this.helped = true;
      this.say(help, me);
    }
    this.lantern(lesson, p);
    this.show(lesson.sign && p.status === 'up' && p.limp <= 0 && p.hiding < 0 ? this.what(lesson.sign, p, since) : undefined, since, lesson.sign);
    this.offer.hidden = !lesson.offer;
  }

  private keep(id: string): void {
    if (id === 'first') localStorage.setItem('taught', '1');
    localStorage.setItem('school', JSON.stringify([...new Set([...learnt(), id])]));
  }

  private set(el: HTMLElement, html: string): void {
    if (this.cache.get(el) === html) return;
    this.cache.set(el, html);
    el.innerHTML = html;
  }

  // --- The lantern you have not picked up yet -----------------------------------------------------------------

  private lantern(lesson: SchoolLesson, p: Player): void {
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

  private what({ at, picture, key, badge, reach = 2 }: Sign, p: Player, since: number): Drawn | undefined {
    const near = !!key && dist(p, at) < reach;
    const seen = this.sees({ ...at, y: at.y - 1.5 });
    if (picture === 'walk') {
      // The keys lie under your feet and go after the first steps: the lantern shows the way.
      this.stood ??= { x: p.x, z: p.z };
      if (!this.touch && dist(this.stood, p) > 2 && since < STUCK) return undefined;
      if (!seen) return { near, html: this.touch ? `<em class="swipe">${icon('finger')}</em>` : lookSign };
      return { ...(this.touch ? { at } : { low: true }), near, html: this.touch ? `<em>${icon('totem')}</em>` : walkKeys() };
    }
    if (picture === 'run') return { ...(!this.touch ? { low: true } : seen && { at }), near, html: this.touch ? '<em class="stick run"><i></i></em>' : `<kbd class="hold">${capOf('ShiftLeft', button)}</kbd><em>${pic('run')}</em>` };
    return { at, near, html: key || badge ? this.deed(key ?? 'KeyE', picture, badge, near) : `<em>${pic(picture)}</em>` };
  }

  private sees({ x, y, z }: Vec2 & { y: number }): boolean {
    const s = this.view.spot(x, y + 0.8, z);
    return !s.behind && s.x > innerWidth * 0.12 && s.x < innerWidth * 0.88;
  }

  private show(sign: Drawn | undefined, since: number, told?: Sign): void {
    const el = this.sign;
    // Within reach the sign on the thing itself says it, as in every match.
    el.hidden = !sign || (sign.near && told?.key === 'KeyE');
    if (!sign || el.hidden) return;
    this.set(el.lastElementChild as HTMLElement, sign.html);
    el.classList.toggle('near', sign.near);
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
      else y = clamp(y, -h * 0.5, ry);
      if (this.touch) [x, y] = offThumbs(x, y, w, h, edge);
      if (edge && since < (told?.hurry ? 0.8 : LOST)) el.hidden = true;
    }
    el.classList.toggle('edge', edge);
    el.style.transform = `translate(${Math.round(w + x)}px, ${Math.round(h + y)}px)`;
    (el.firstElementChild as HTMLElement).style.transform = edge ? `rotate(${Math.atan2(x, -y)}rad)` : '';
  }
}
