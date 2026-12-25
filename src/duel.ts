/**
 * What the screens show of a duel (sim/duel.ts): the card before a round, the clock, the swap between the two rounds and who won.
 * Everything here is worked out from `world.duel`, which both pages have.
 */
import './duel.css';
import { face, icon } from './hud-icons';
import type { KillerLook, Player, World } from './sim/game';
import { isPart } from './sim/game';
import { DUEL_TIME, HINTS, deadline, hunts, sinceHint, whyOf, winnerOf, type Duel, type Run } from './sim/duel';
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
/** Whoever still stands lasted longer than the clock says. */
export const timeOf = (run: Run, digits = 0): string => `${clockOf(run.at, false)}${digits ? (run.at % 1).toFixed(2).slice(1, 2 + digits) : ''}${run.out === 'time' ? '+' : ''}`;
/** Two that look the same are told to the tenth, or closer. */
export function timesOf(a: Run, b: Run): [string, string] {
  const both = (digits: number): [string, string] => [timeOf(a, digits), timeOf(b, digits)];
  return [0, 1].map(both).find(([x, y]) => x !== y) ?? (a.at === b.at ? both(0) : both(2));
}

/** The boat part and the boat: what they had done of it. */
function way(world: World, got: Run['got']): string {
  const kind = world.items.find(isPart)?.kind ?? 'fuel can';
  return `<span class="way"><i class="${got > 0 ? 'on' : ''}">${icon(kind)}</i><i class="${got > 1 ? 'on' : ''}">${icon('boat')}</i></span>`;
}
const mug = (look: number, more = '') => `<span class="dmug">${icon(face(look))}${more}</span>`;
const nameOf = (world: World, seat: number, me: number) => `<b class="sign ${seat === me ? 'me' : ''}" style="--fit:${Math.max(0.6, Math.min(1, 9 / Math.max(1, world.players[seat].name.length)))}">${safe(world.players[seat].name)}</b>`;

const WHY = { away: 'got away', faster: 'was faster', further: 'came further', longer: 'lasted longer' };
/** Who won, and why. Over a draw the title says all there is. */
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
      ? `<span class="beat" role="img" aria-label="${safe(world.players[ranIn(duel, 0)].name)}: ${HOW[first.out]}, ${timeOf(first)}">${mug(world.players[ranIn(duel, 0)].look, badge(first, world.killerLook))}<strong>${timeOf(first)}</strong></span>`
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
    // From the first hint on he is shown where they are, and both know it.
    const watched = ran >= HINTS[0][0];
    const since = sinceHint(ran);
    mark(clock, 'state', left <= 30 ? 'last' : watched ? 'watched' : '');
    clock.classList.toggle('seen', since >= 0 && since < 2.5);
    const now = `${clockOf(left)} ${watched}`;
    if (now === this.shown) return;
    this.shown = now;
    clock.querySelector('strong')!.textContent = clockOf(left);
    (clock.firstElementChild as HTMLElement).style.setProperty('--full', `${((left / whole) * 100).toFixed(1)}%`);
    clock.querySelector('span')!.innerHTML = watched ? sign('eye') : icon(face(world.players[ranIn(duel, duel.round)].look));
  }

  /** A round is over. After the first the sides are swapped, after the second somebody has won. Gives who, as the results of a match do. */
  over(world: World, me: number): boolean | undefined {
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
      title.textContent = 'Swap';
      $('tale').textContent = '';
      const next = hunts({ ...duel, round: 1 });
      const side = (seat: number) => `<div>${mug(world.players[seat].look, seat === next ? `<i class="how caught">${icon(face(world.killerLook))}</i>` : `<i class="how run">${sign('run')}</i>`)}${nameOf(world, seat, me)}</div>`;
      const by = ranIn(duel, 0);
      board.innerHTML = `<div class="pair">${side(me)}${sign('swap')}${side(other)}</div>${first
        ? `<p class="beat" aria-label="${safe(world.players[by].name)}: ${HOW[first.out]}, ${timeOf(first)}">${mug(world.players[by].look, badge(first, world.killerLook))}${first.out === 'escaped' ? '' : way(world, first.got)}<strong>${timeOf(first)}</strong></p>` : ''}`;
      return undefined;
    }
    const by = winnerOf(duel);
    box.dataset.duel = 'over';
    box.dataset.won = by === me ? 'free' : '';
    title.textContent = by < 0 ? 'A draw' : by === me ? 'You win' : 'You lose';
    $('tale').textContent = whyLine(world, duel);
    const both = first.out === 'escaped' && second.out === 'escaped';
    const times = timesOf(first, second);
    const row = (seat: number) => {
      const n = ranIn(duel, 0) === seat ? 0 : 1;
      const run = duel.runs[n];
      return `<li class="${seat === by ? 'won' : ''}" aria-label="${safe(world.players[seat].name)}: ${HOW[run.out]}, ${times[n]}">${mug(world.players[seat].look, `${badge(run, world.killerLook)}${seat === by ? CROWN : ''}`)}${nameOf(world, seat, me)}<span class="line">${both ? '' : way(world, run.got)}<strong>${times[n]}</strong></span></li>`;
    };
    board.innerHTML = `<ul class="board ${both ? 'both' : ''}">${row(me)}${row(other)}</ul>`;
    return by < 0 ? undefined : by === me;
  }

  /** Back to the menu. */
  leave(): void {
    document.body.classList.remove('dueling');
    this.end();
  }
  private end(): void {
    delete $('end').dataset.duel;
    $('duelend')?.remove();
    if (document.body.classList.contains('dueling')) return;
    this.clock?.remove();
    this.clock = undefined;
  }
}
