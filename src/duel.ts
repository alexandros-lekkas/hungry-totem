/**
 * What the screens show of a duel (sim/duel.ts): the card before a round, the clock, the swap between the two rounds and who won.
 * Everything here is worked out from `world.duel`, which both pages have.
 */
import './duel.css';
import { face, icon } from './hud-icons';
import type { KillerLook, Player, World } from './sim/game';
import { isPart } from './sim/game';
import { DUEL_TIME, STEPS, deadline, hunts, sinceHint, whyOf, winnerOf, type Duel, type Run } from './sim/duel';
import { postOf } from './sim/vigil';
import { hide, mark } from './still';
import { safe } from './safe';
import { icon as sign } from './ui';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** What is left is rounded up, so nobody sees 0:00 while there is time. What it took is rounded down. */
export const clockOf = (seconds: number, up = true): string => {
  const s = Math.max(0, up ? Math.ceil(seconds - 1e-6) : Math.floor(seconds + 1e-6));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** What the totem tells him to leave. A part he has not found is not named: that would tell him it is near. */
export const waitsBy = (world: World, killer: Player, found?: { x: number; z: number }): string => (world.duel && !found ? 'boat' : postOf(world, killer).kind);
/** The other one of two seats. */
const foeOf = (seat: number) => (seat ? 0 : 1);
/** Who ran in this round. */
const ranIn = (duel: Duel, round: 0 | 1) => foeOf(hunts({ ...duel, round }));
/** How they came out of it: away, caught, or still standing. Never by colour alone. */
const badge = (run: Run, killer: KillerLook): string => `<i class="how ${run.out}">${run.out === 'escaped' ? icon('boat') : run.out === 'caught' ? icon(face(killer)) : sign('body')}</i>`;
const HOW: Record<Run['out'], string> = { escaped: 'got away', caught: 'caught', time: 'still standing' };
const CROWN = '<svg class="crown" viewBox="0 0 48 34" aria-hidden="true"><path d="M5 30L3 9l11 8L24 3l10 14 11-8-2 21z"/></svg>';
/** When they came as far as they did. Nothing without a step. */
export const timeOf = (run: Run, digits = 0): string => (run.got ? `${clockOf(run.when, false)}${digits ? (run.when % 1).toFixed(2).slice(1, 2 + digits) : ''}` : '');
/** Two that look the same are told to the tenth, or closer. */
export function timesOf(a: Run, b: Run): [string, string] {
  const both = (digits: number): [string, string] => [timeOf(a, digits), timeOf(b, digits)];
  return [0, 1].map(both).find(([x, y]) => x !== y) ?? (a.when === b.when ? both(0) : both(2));
}

const DONE = ['nothing found', 'part found', 'part in hand', 'part in the boat', 'got away'];
// The way of the part, in four pictures: the part alone, in a hand, in the boat, and somebody away in it. Drawn for this, because the small signs of the map were read as a person and a dial.
const EDGE = '#1d0f08';
/** The propeller from the front, of one colour and the same in all of them. */
const screw = (x: number, y: number, size: number): string => `<g transform="translate(${x} ${y}) scale(${size})" stroke-width="${2.8 / size}">${[20, 140, 260].map((a) => `<path transform="rotate(${a})" d="M-3-3C-8-6-14-12-11-19-7-25 3-25 6-19 8-13 5-7 3-3z" fill="#ffc53d"/>`).join('')}<circle r="6.5" fill="#f4e6c4"/><circle r="2.4" fill="${EDGE}" stroke="none"/></g>`;
const BOAT = '<path d="M3 29h42l-7 12H10z" fill="#c23a26"/><path d="M3 29h42" stroke-width="7"/><path d="M3.500 29h41" stroke="#e9d2a4" stroke-width="3"/><path d="M8 42c3-4 5.500-4 8 0s5.500 4 8 0 5.500-4 8 0 5.500 4 8 0" fill="none" stroke-width="8.500"/><path d="M8 42c3-4 5.500-4 8 0s5.500 4 8 0 5.500-4 8 0 5.500 4 8 0" fill="none" stroke="#9fd0dc" stroke-width="4"/>';
/** Somebody: a head and a green shirt. */
const BODY = (x: number, y: number) => `<g transform="translate(${x} ${y})"><path d="M-10.500 19c0-8 4-11 10.500-11s10.500 3 10.500 11z" fill="#86a043"/><circle r="8" fill="#f2c79a"/></g>`;
const PICTURES = [
  screw(24, 24.5, 1.08),
  // Somebody holds it up. A hand alone was not seen as a hand, two times in four.
  `<g fill="none"><path d="M15 44L10 32l5-12M33 44l5-12-5-12" stroke-width="9.500"/></g><g transform="translate(24 34) scale(.78)" stroke-width="3.300">${BODY(0, 0)}</g><path d="M15 44L10 32l5-12M33 44l5-12-5-12" fill="none" stroke="#f2c79a" stroke-width="4.400"/>${screw(24, 12, 0.56)}`,
  // Whole, before the hull: half hidden it was read as a heap of things.
  `${BOAT}${screw(24, 16, 0.7)}`,
  `${BODY(24, 10)}${BOAT}`,
].map((d) => `<svg viewBox="0 0 48 48" aria-hidden="true"><g stroke="${EDGE}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${d}</g></svg>`);
const STOP = '<svg class="stop" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" fill="none" stroke="#1d0f08" stroke-width="8" stroke-linecap="round"/><path d="M5 5l14 14M19 5L5 19" fill="none" stroke="#e2543c" stroke-width="4.5" stroke-linecap="round"/></svg>';
/** Found, in their hands, in the boat, away: lit as far as they came, and a cross on what they did not reach. `best`: the last one is what they won by. `time` hangs on the last one. */
function way(run: Run, best = false, time = ''): string {
  return `<span class="way ${time ? 'timed' : ''}" style="--steps:${STEPS}" role="img" aria-label="${DONE[run.got]} ${time}">${PICTURES.map((s, n) => {
    const last = n === run.got - 1;
    return `<i class="${n < run.got ? 'on' : n === run.got ? 'off' : ''} ${best && last ? 'best' : ''}" style="--n:${n}">${s}${n === run.got ? STOP : ''}${last ? when(time) : ''}</i>`;
  }).join('')}</span>`;
}
const WATCH = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M18 4h12v5h-3.5v3.300a17 17 0 1 1-5 0V9H18zM37.5 9.5l4.5 4.5-3 3-4.5-4.5z"/><path d="M24 18v11l7 5" fill="none" stroke="#1d0f08" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** When that was: a stopwatch before it, or it reads as time that is left. */
const when = (time: string): string => (time ? `<span class="when">${WATCH}<strong>${time}</strong></span>` : '');
const mug = (look: number, more = '') => `<span class="dmug">${icon(face(look))}${more}</span>`;
const nameOf = (world: World, seat: number, me: number) => `<b class="sign ${seat === me ? 'me' : ''}" style="--fit:${Math.max(0.6, Math.min(1, 9 / Math.max(1, world.players[seat].name.length)))}">${safe(world.players[seat].name)}</b>`;

const WHY = { away: 'got away', faster: 'was faster', further: 'came further' };
/** Who won, and why, for whoever has it read to them. Everybody else sees it in the signs. */
export function whyLine(world: World, duel: Duel): string {
  const why = whyOf(duel.runs), name = world.players[winnerOf(duel)]?.name;
  return name && why && why !== 'even' ? `${name} ${WHY[why]}.` : '';
}

export class DuelScreens {
  /** `alone` puts whoever runs on the card (loading.ts). */
  constructor(private alone: (look: number) => void) {}
  private clock?: HTMLElement;
  private shown = '';

  /** Before a round, on the card: hunt or run, which round it is, and what there is to beat. Without a duel it takes everything away again. */
  card(world: Omit<World, 'hunger'>, me: number): void {
    document.querySelectorAll('#card .dpips, #card .dsteps').forEach((e) => e.remove());
    const { duel } = world;
    document.body.classList.toggle('dueling', !!duel);
    this.end();
    if (!duel) return;
    const card = $('card');
    const hunter = hunts(duel) === me;
    const [title, text] = card.children as unknown as [HTMLElement, HTMLElement];
    title.textContent = hunter ? 'Hunt' : 'Run';
    title.style.setProperty('--n', '5');
    text.textContent = hunter ? `Catch ${world.players[foeOf(me)].name}.` : 'One part. To the boat.';
    $('can').innerHTML = '';
    if (!hunter) this.alone(world.players[me].look);
    const pips = Object.assign(document.createElement('div'), { className: 'dpips', role: 'img', ariaLabel: `Round ${duel.round + 1} of 2` });
    pips.innerHTML = [0, 1].map((n) => `<i class="${n === duel.round ? 'on' : ''}">${n + 1}</i>`).join('');
    const [first] = duel.runs;
    const steps = Object.assign(document.createElement('div'), { className: 'dsteps' });
    const kind = world.items.find(isPart)?.kind ?? 'fuel can';
    steps.innerHTML = `${hunter ? '' : `<span class="todo"><i>${icon(kind)}</i>${sign('right')}<i>${icon('boat')}</i></span>`}${first
      ? `<span class="beat" role="img" aria-label="${safe(world.players[ranIn(duel, 0)].name)}: ${HOW[first.out]}">${mug(world.players[ranIn(duel, 0)].look, badge(first, world.killerLook))}${way(first, false, timeOf(first))}</span>`
      : `<strong>${clockOf(DUEL_TIME)}</strong>`}`;
    text.after(steps);
    steps.after(pips);
  }
  /** In every picture of the match. */
  frame(world: World): void {
    const { duel } = world;
    if (!duel) return;
    if (!this.clock?.isConnected) {
      this.clock = Object.assign(document.createElement('div'), { id: 'duelclock', role: 'timer' });
      this.clock.innerHTML = '<div class="ring"><span></span></div><strong></strong>';
      $('hud').append(this.clock);
      this.shown = '';
    }
    const { clock } = this;
    hide(clock, world.phase !== 'play');
    const ran = world.ran ?? 0;
    const whole = deadline(duel);
    const left = Math.max(0, whole - ran);
    // With every hint the face here jumps, and so does the one on both maps (hud-map.ts).
    const since = sinceHint(ran);
    mark(clock, 'state', left <= 30 ? 'last' : '');
    clock.classList.toggle('seen', since >= 0 && since < 2.5);
    const now = clockOf(left);
    if (now === this.shown) return;
    this.shown = now;
    clock.querySelector('strong')!.textContent = clockOf(left);
    (clock.firstElementChild as HTMLElement).style.setProperty('--full', `${((left / whole) * 100).toFixed(1)}%`);
    clock.querySelector('span')!.innerHTML = icon(face(world.players[ranIn(duel, duel.round)].look));
  }

  /** A round is over. After the first the sides are swapped, after the second somebody has won. Gives who, as the results of a match do. */
  over(world: World, me: number, told: () => void = () => undefined): boolean | undefined {
    const duel = world.duel!;
    const box = $('end');
    this.end();
    const title = box.querySelector('h2')!;
    const board = Object.assign(document.createElement('div'), { id: 'duelend' });
    title.after(board);
    $('results').replaceChildren();
    const [first, second] = duel.runs;
    const other = foeOf(me);
    if (!second) {
      box.dataset.duel = 'swap';
      box.dataset.won = '';
      $('tale').textContent = '';
      const next = hunts({ ...duel, round: 1 });
      title.textContent = next === me ? 'You hunt next' : 'You run next';
      const side = (seat: number) => `<div>${mug(world.players[seat].look, seat === next ? `<i class="how caught">${icon(face(world.killerLook))}</i>` : `<i class="how run">${sign('run')}</i>`)}${nameOf(world, seat, me)}</div>`;
      const by = ranIn(duel, 0);
      board.innerHTML = `<div class="pair">${side(me)}${sign('swap')}${side(other)}</div>${first
        ? `<p class="beat" aria-label="${safe(world.players[by].name)}: ${HOW[first.out]}">${mug(world.players[by].look, badge(first, world.killerLook))}${way(first, false, timeOf(first))}</p>` : ''}`;
      return undefined;
    }
    const by = winnerOf(duel);
    box.dataset.duel = 'over';
    box.dataset.won = by === me ? 'free' : '';
    title.textContent = by < 0 ? 'A draw' : by === me ? 'You win' : 'You lose';
    $('tale').textContent = '';
    const why = whyOf(duel.runs);
    // Only who came equally far is told apart by the time.
    const times = first.got === second.got ? timesOf(first, second) : ['', ''];
    const row = (seat: number) => {
      const n = ranIn(duel, 0) === seat ? 0 : 1;
      const run = duel.runs[n];
      const won = seat === by;
      return `<li class="${won ? 'won' : ''}" aria-label="${safe(world.players[seat].name)}: ${HOW[run.out]}">${mug(world.players[seat].look, won ? CROWN : '')}${nameOf(world, seat, me)}${way(run, won && why !== 'faster', times[n])}</li>`;
    };
    board.innerHTML = `<ul class="board" aria-label="${safe(whyLine(world, duel))}">${row(me)}${row(other)}</ul>`;
    // First how far each came, sign by sign, then who won. A press goes straight to that.
    board.onanimationstart = (e) => { if (e.animationName === 'told') told(); };
    box.onpointerdown = () => (box.dataset.told = '');
    return by < 0 ? undefined : by === me;
  }

  /** Back to the menu. */
  leave(): void {
    document.body.classList.remove('dueling');
    this.end();
  }
  private end(): void {
    const box = $('end');
    delete box.dataset.duel;
    delete box.dataset.told;
    box.onpointerdown = null;
    $('duelend')?.remove();
    if (document.body.classList.contains('dueling')) return;
    this.clock?.remove();
    this.clock = undefined;
  }
}
