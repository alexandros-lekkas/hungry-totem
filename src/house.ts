/**
 * The host's board in the room. It closes only when the host says so. Three big choices for whoever just wants to play. Under "More" there is a tile for every
 * single thing, and a tile opens its few choices. Normal is the game as it always is. Outside, on the post, a small board says to everybody
 * what is not as always tonight; the host opens this one with it.
 */
import './house.css';
import { act, houseSign, type HouseSign } from './acts';
import type { Night } from './deck';
import { COMPUTER, type Lobby } from './net/lobby';
import { NIGHT, type Words } from './nightwords';
import { CHAOS, cleanRules, keepRules, nightIn, nightsToChoose, sameRules, seatsFor, type Rules } from './rules';
import { facePicture, fit } from './screens';
import type { KillerLook } from './sim/game';
import { says, telling } from './told';
import { capOf } from './settings';
import { beside, icon, deeper } from './ui';

const $ = (id: string) => document.getElementById(id)!;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', html = ''): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { className, innerHTML: html });

const tells = <T extends HTMLElement>(thing: T, name: string, what: string): T => (says(thing, `${name}|${what}`), thing);

const SURPRISE: Words = [houseSign('dice'), 'Surprise', 'You never know what the night brings.'];
const lookOf = (night?: Night): Words => (night === undefined ? SURPRISE : NIGHT[night] ?? [SURPRISE[0], night, SURPRISE[2]]);
const NORMAL: Words = [act('lantern')!, 'Normal', 'Fix the boat. One of you hunts.'];
const GENTLE: Words = [houseSign('feather'), 'Gentle', 'Bots go easy on you.'];
const ISLAND: [Rules['island'], HouseSign, string, string][] = [
  ['small', 'small', 'Small', 'Less ground. The killer is never far.'],
  [undefined, 'normal', 'Medium', 'As large as your group needs.'],
  ['large', 'large', 'Large', 'More ground, for you and the killer.'],
];
/** Which one, not who plays him. */
const KILLERS: Record<KillerLook, [name: string, tell: string]> = {
  fisherman: ['Fisherman', 'Hides in the sea and throws a hook.'],
  clown: ['Clown', 'Looks like a friend.'],
  hermit: ['Hermit', 'Hides in plants and sets traps.'],
  junkman: ['Junkman', 'Turns into a boat part and waits.'],
};
const BOTS = 'Computer players.';

interface Choice { look: string | Node; name: string; tell: string; now: boolean; set(): void }
/** One thing to change. `other`: it is not as in the big choice above it. */
interface Thing { id: string; name: string; other: boolean; all: Choice[] }

export class HouseBoard {
  private box = Object.assign(make('div', 'screen'), { id: 'house', hidden: true });
  private main = make('div', 'board');
  private line = Object.assign(make('p', 'tell'), { ariaHidden: 'true' });
  private told = telling(this.line, this.box, () => this.words());
  private out = Object.assign(make('button', 'btn round', icon('back')), { type: 'button', id: 'house-back' });
  /** The line, and beside it the way back. */
  private foot = make('div', 'foot');
  private small = $('tonight') as HTMLButtonElement;
  private from?: Element | null;
  /** The tiles are there. */
  private wide = false;
  /** The thing whose choices are open, and the one that was changed last. */
  private page?: string;
  private last?: string;
  /** How far the board was rolled when a tile was opened. */
  private rolled = 0;
  /** A finger is on the board, and somebody came or went meanwhile. */
  private held = false;
  private late = false;
  /** Chaos was chosen then: its card does not go from under the finger. */
  private chaos = false;

  private signs?: HTMLImageElement[];

  /** `usual`: a small room is filled up to so many. `changed`: something was chosen here. */
  constructor(private room: () => Lobby | undefined, private usual: number, private changed: () => void) {
    this.out.ariaLabel = 'Back';
    this.out.onclick = () => this.back();
    this.foot.append(this.line, this.out);
    this.box.append(this.main);
    document.body.append(this.box);
    deeper(this.box);
    beside(this.box, () => this.close());
    this.box.addEventListener('pointerdown', () => void (this.held = true), { capture: true });
    this.box.addEventListener('click', () => void (this.held = false), { capture: true });
    // A press comes just after the finger is up.
    for (const up of ['pointerup', 'pointercancel']) addEventListener(up, () => void (this.held && setTimeout(() => { this.held = false; if (this.late) this.show(); }, 80)));
    addEventListener('keydown', (e) => {
      if (this.box.hidden || e.code !== 'Escape' || e.repeat) return;
      e.stopImmediatePropagation();
      this.back();
    }, { capture: true });
    this.small.onclick = () => this.open();
    const voice = $('lobby').querySelector<HTMLElement>('.row .voice');
    const problem = () => voice?.dataset.mic === 'no' ? `${voice.ariaLabel}|You can still listen.` : '';
    const hint = telling($('told'), $('lobby'), problem);
    if (!voice) return;
    // Permission can come back long after the pointer has left the button.
    const update = () => { says(voice, problem() || 'Voice|Talk with friends. In the match only nearby.'); hint.show(); };
    voice.addEventListener('change', update);
    update();
  }

  get isOpen(): boolean { return !this.box.hidden; }
  open(): void {
    this.held = false;
    const lobby = this.room();
    if (!lobby?.hosting) return;
    this.from = document.activeElement;
    this.box.hidden = false;
    this.page = this.last = undefined;
    // Something in there is changed that none of the three says.
    this.wide = this.things(lobby).some((t) => t.other) || this.counted(lobby);
    this.show();
    this.box.scrollTop = 0;
    this.main.querySelector<HTMLElement>('.choice')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  }
  close(): void {
    if (this.box.hidden) return;
    this.box.hidden = true;
    (this.from as HTMLElement | null)?.focus?.();
  }
  /** From the choices to the board, from the board to the room. */
  back(): void {
    if (!this.page) return this.close();
    const from = this.page;
    this.page = undefined;
    this.show();
    this.box.scrollTop = this.rolled;
    $(`house-${from}`)?.focus({ preventScroll: true });
  }

  /** Somebody came or went, or something was chosen. */
  show(): void {
    // The signs come with the room, not with the first change: else a guest first sees an empty box.
    if (this.room() && !this.signs) {
      this.signs = ['house-2', 'house-balloon'].map((name) => Object.assign(document.createElement('img'), { src: `/art/${name}.webp` }));
      for (const sign of this.signs) void sign.decode?.()?.catch(() => undefined);
    }
    const lobby = this.room();
    this.outside(lobby);
    if (this.box.hidden) return;
    if (!lobby?.hosting) return this.close();
    // New buttons under a finger would lose its press.
    if ((this.late = this.held)) return;
    const at = document.activeElement?.id;
    const rolled = this.box.scrollTop;
    const things = this.things(lobby);
    const open = things.find((t) => t.id === this.page);
    if (open) {
      const row = make('div', `choices${open.all.length > 6 ? ' many' : ''}`);
      row.dataset.row = open.id;
      row.append(...open.all.map((c, i) => this.button(`house-${open.id}-${i}`, c, c.now, () => {
        this.last = open.id;
        c.set();
        this.show();
      })));
      // One long name, and the short ones beside it do not shout.
      if (open.all.some((c) => c.name.length > 10)) row.classList.add('long');
      this.main.replaceChildren(make('h2', '', open.name), row, this.foot);
    } else {
      this.page = undefined;
      this.main.replaceChildren(this.three(lobby), this.more(lobby), ...(this.wide ? [this.tiles(lobby, things)] : []), this.foot);
    }
    this.told.show();
    // Something is changed: a tick, and one step back.
    const done = this.page ? this.last === this.page : !!this.last || !this.big(lobby);
    if (this.out.classList.toggle('done', done) !== (this.out.dataset.is === 'done')) {
      this.out.innerHTML = icon((this.out.dataset.is = done ? 'done' : 'back'));
      this.out.ariaLabel = done ? 'Done' : 'Back';
    }
    if (at) document.getElementById(at)?.focus({ preventScroll: true });
    // All of it is new, and stands where it stood.
    this.box.scrollTop = rolled;
  }

  /** What the line says while nothing is pointed at: what was changed last, or else what is chosen. */
  private words(): string {
    const lobby = this.room?.();
    if (!lobby?.hosting) return '';
    const things = this.things(lobby);
    if (!this.page && this.last === 'bots') return `Bots|${BOTS}`;
    const thing = things.find((t) => t.id === (this.page ?? this.last)) ?? (this.big(lobby) ? undefined : things.find((t) => t.other));
    const now = thing?.all.find((c) => c.now) ?? this.big(lobby);
    if (now) return `${now.name}|${now.tell}`;
    return `Bots|${BOTS}`;
  }

  private choose(change: { [K in keyof Rules]: Rules[K] | undefined }, all = false): void {
    const lobby = this.room();
    if (!lobby?.hosting) return;
    lobby.choose(cleanRules({ ...(all ? {} : lobby.rules), ...change }));
    keepRules(lobby.rules);
    this.changed();
  }

  private button(id: string, { look, name, tell }: Pick<Choice, 'look' | 'name' | 'tell'>, now: boolean, press: () => void): HTMLButtonElement {
    const b = tells(Object.assign(make('button', 'choice'), { type: 'button', id }), name, tell);
    b.setAttribute('aria-pressed', String(now));
    b.style.setProperty('--fit', fit(name, 7.5));
    b.append(...(typeof look === 'string' ? make('i', 'look', look).childNodes : [look]), Object.assign(make('span'), { textContent: name }));
    b.onclick = press;
    return b;
  }

  /** The three, and what each makes of the rules. */
  private get bigs(): [Words, Rules][] {
    return [[NORMAL, {}], [GENTLE, { gentle: true }], ...(nightsToChoose().includes(CHAOS as Night) ? [[NIGHT[CHAOS], { night: CHAOS as Night }] as [Words, Rules]] : [])];
  }
  /** The one it is now. With any single thing changed it is none of them. */
  private big(lobby: Lobby): { name: string; tell: string; rules: Rules } | undefined {
    const now = this.bigs.find(([, rules]) => sameRules(rules, lobby.rules));
    return now && (now[0] !== NORMAL || lobby.picked === undefined) ? { name: now[0][1], tell: now[0][2], rules: now[1] } : undefined;
  }

  private three(lobby: Lobby): HTMLElement {
    const row = make('div', 'three');
    const now = this.big(lobby)?.name;
    for (const [[look, name, tell], rules] of this.bigs) row.append(this.button(`house-${name}`, { look, name, tell }, name === now, () => {
      if (name === 'Normal' && lobby.picked !== undefined) lobby.pick(undefined)
      this.last = name;
      this.choose(rules, true);
      this.show();
    }));
    return row;
  }

  private more(lobby: Lobby): HTMLElement {
    const b = Object.assign(make('button', 'more', `<span>${this.wide ? 'Less' : 'More'}</span><i></i>`), { type: 'button', id: 'house-more' });
    b.ariaExpanded = String(this.wide);
    b.classList.toggle('changed', !this.wide && (this.things(lobby).some((t) => t.other) || this.counted(lobby)));
    b.onclick = () => { this.wide = !this.wide; this.show(); };
    return b;
  }

  private night = ({ rules, who }: Lobby): Night | undefined => nightIn(rules, seatsFor(rules, Math.max(1, who.length), this.usual));
  private counted = (lobby: Lobby): boolean => lobby.rules.bots !== undefined;

  /** Every single thing, with what it can be. */
  private things(lobby: Lobby): Thing[] {
    const { rules } = lobby;
    const asBig = this.big(lobby)?.rules ?? {};
    const tonight = this.night(lobby);
    const pick = (who?: number) => () => { lobby.pick(who); this.changed(); };
    return [
      { id: 'who', name: 'Who hunts', other: lobby.picked !== undefined, all: [
        { look: houseSign('dice'), name: 'Anyone', tell: 'Luck decides who hunts.', now: lobby.picked === undefined, set: pick() },
        ...lobby.who.map((m, i): Choice => ({ look: facePicture(m.look), name: m.name, tell: `${i === lobby.me ? 'You hunt' : 'This one hunts'}. Only you know.`, now: lobby.picked === i, set: () => {
          // The places may have changed while the finger was down.
          const n = lobby.who.findIndex((w) => w.peer === m.peer && w.name === m.name);
          if (n >= 0) pick(n)();
        } })),
        ...(lobby.fits(COMPUTER) ? [{ look: houseSign('bot'), name: 'A bot', tell: 'A bot hunts. Only you know.', now: lobby.picked === COMPUTER, set: pick(COMPUTER) }] : []),
      ] },
      { id: 'killer', name: 'Killer', other: rules.killer !== asBig.killer, all: [
        { look: SURPRISE[0], name: SURPRISE[1], tell: 'Luck decides which killer comes.', now: !rules.killer, set: () => this.choose({ killer: undefined }) },
        ...(Object.keys(KILLERS) as KillerLook[]).map((killer): Choice => ({ look: facePicture(killer), name: KILLERS[killer][0], tell: KILLERS[killer][1], now: rules.killer === killer, set: () => this.choose({ killer }) })),
      ] },
      { id: 'night', name: 'Night', other: tonight !== asBig.night, all: [undefined, ...nightsToChoose(lobby.seats(this.usual)).filter((n) => n !== CHAOS || tonight === CHAOS || (this.chaos && this.page === 'night'))].map((night): Choice => {
        const [look, name, tell] = lookOf(night);
        return { look, name, tell, now: tonight === night, set: () => this.choose({ night }) };
      }) },
      { id: 'island', name: 'Island', other: rules.island !== asBig.island, all: ISLAND.map(([island, sign, name, tell]): Choice => ({ look: houseSign(sign), name, tell, now: rules.island === island, set: () => this.choose({ island }) })) },
      // It is about the computer players alone.
      ...(lobby.seats(this.usual) > lobby.who.length ? [{ id: 'skill', name: 'Bots', other: rules.gentle !== asBig.gentle, all: [
        { look: houseSign('bot'), name: 'Usual', tell: 'Normal bot difficulty.', now: !rules.gentle, set: () => this.choose({ gentle: undefined }) },
        { look: GENTLE[0], name: GENTLE[1], tell: GENTLE[2], now: !!rules.gentle, set: () => this.choose({ gentle: true }) },
      ] }] : []),
    ];
  }

  private tiles(lobby: Lobby, things: Thing[]): HTMLElement {
    const row = make('div', 'tiles');
    const tiles = things.map((t) => {
      const now = t.all.find((c) => c.now) ?? t.all[0];
      const b = this.button(`house-${t.id}`, now, t.other, () => {
        // Of two there is nothing to choose from: it turns over.
        if (t.all.length > 2) { this.page = t.id; this.last = undefined; this.rolled = this.box.scrollTop; this.chaos = this.night(lobby) === CHAOS; }
        else { this.last = t.id; t.all.find((c) => !c.now)!.set(); }
        this.show();
        if (!this.page) return;
        this.box.scrollTop = 0;
        this.main.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
      });
      b.classList.add('tile');
      b.removeAttribute('aria-pressed');
      b.classList.toggle('other', t.other);
      b.ariaLabel = `${t.name}: ${now.name}`;
      b.prepend(Object.assign(make('small'), { textContent: t.name }));
      return b;
    });
    // How well they play stands on the board with their number.
    const [skill] = tiles.splice(4);
    row.append(...tiles, this.bots(lobby, skill));
    return row;
  }

  /** The computer players: one fewer, how many, one more. A person alone needs one of them. */
  private bots(lobby: Lobby, skill?: HTMLElement): HTMLElement {
    const { rules } = lobby;
    const people = Math.max(1, lobby.who.length);
    const [least, most, usual] = [people > 1 ? 0 : 1, 8 - people, Math.max(0, this.usual - people)];
    const n = seatsFor(rules, people, this.usual) - people;
    const row = make('div', 'count');
    const counter = tells(make('div', `counter${this.counted(lobby) ? ' other' : ''}`, '<small>Bots</small>'), 'Bots', BOTS);
    const step = (way: number, id: string, name: string, sign: string) => {
      const b = Object.assign(make('button', 'btn round', sign), { type: 'button', id, disabled: way < 0 ? n <= least : n >= most, ariaLabel: name });
      b.onclick = () => {
        this.last = 'bots';
        this.choose({ bots: n + way === usual ? undefined : n + way });
        this.show();
        // At the end of the way a button is dead, and the keyboard would stand nowhere.
        if ((document.getElementById(id) as HTMLButtonElement).disabled) document.getElementById(id === 'house-fewer' ? 'house-further' : 'house-fewer')?.focus({ preventScroll: true });
      };
      return b;
    };
    const look = make('i', '', houseSign('bot')).firstChild!;
    const steps = make('div', 'steps');
    steps.append(step(-1, 'house-fewer', 'One bot fewer', '<i class="less"></i>'), look, make('output', '', String(n)), step(1, 'house-further', 'One bot more', icon('plus')));
    counter.append(steps);
    row.append(counter);
    if (skill) { skill.querySelector('small')!.textContent = 'Skill'; row.append(skill); }
    return row;
  }

  /** The small board on the post: what is not as always, for everybody. For the host it always hangs there. Whom they picked is never on it. */
  private outside(lobby?: Lobby): void {
    const { small } = this;
    const rules = lobby?.rules ?? {};
    const mine = !!lobby?.hosting;
    const all: Words[] = [];
    if (lobby && rules.night && this.night(lobby)) all.push(lookOf(rules.night));
    if (rules.killer) { const [name, tell] = KILLERS[rules.killer]; all.push([facePicture(rules.killer).outerHTML, name, tell]); }
    if (rules.island) { const [, sign, name, tell] = ISLAND.find(([i]) => i === rules.island)!; all.push([houseSign(sign), name, tell]); }
    if (rules.gentle) all.push(GENTLE);
    if (rules.bots !== undefined && lobby) {
      const n = seatsFor(rules, lobby.who.length, this.usual) - lobby.who.length;
      all.push([houseSign('bot'), 'Bots', n ? `${n} computer player${n > 1 ? 's come' : ' comes'} along.` : 'No computer players come along.']);
    }
    if (!all.length && mine) all.push([NORMAL[0], 'Rules', 'Choose the killer, island and bots.']);
    small.hidden = !all.length;
    small.classList.toggle('changes', mine);
    small.ariaLabel = `${mine ? 'Change the match: ' : ''}${all.map(([, name]) => name).join(', ')}`;
    if (all.length) tells(small, all[0][1], all[0][2]);
    small.replaceChildren(...all.map(([look, name, tell]) => { const i = tells(make('i', '', look), name, tell); i.dataset.name = name; return i; }), ...(all.length === 1 ? [Object.assign(make('span'), { textContent: all[0][1] })] : []));
    const wave = document.querySelector<HTMLElement>('#lobby .row .wave');
    if (wave) {
      const key = capOf('KeyB', () => '');
      tells(wave, 'Emotes', !document.body.classList.contains('fingers') && /^[A-Z0-9]$/.test(key) ? `Press for one. Hold ${key} to choose.` : 'Press for one, hold to choose.');
    }
  }
}
