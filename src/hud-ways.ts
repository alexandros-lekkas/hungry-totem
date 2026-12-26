/** Every way off this island that this match really has: what the page before it says of them (start/pages.ts). */
import { icon } from './hud-icons';
import { mapSign } from './map-icons';
import type { GadgetKind } from './sim/gadgets';
import { seatsFor } from './sim/balloon';
import { dist } from './sim/island';
import { shut } from './sim/vaults';
import { ON_GROUND, isPart, type Item, type Player, type World } from './sim/game';

export interface WayOut { way: number; name: string; words: string; /** Markup: the round sign, and what it costs, each in an <em>. */ sign: string; needs: string }
/** Who sits in the basket: anybody. */
const SEATS = ['no one', 'no other'];
const em = (inside: string) => `<em>${inside}</em>`;

/** The same for everybody, whoever they are. The radio is a second way out alongside the night's own twist. */
export const ways = (world: Pick<World, 'items' | 'players' | 'out'>): WayOut[] => [
  { way: 1, name: 'Boat', words: 'Find the parts.', sign: mapSign('boat'), needs: world.items.filter(isPart).map((i) => em(icon(`no ${i.kind}`))).join('') },
  ...(world.out && !world.out.left ? [{ way: 2, name: 'Balloon', words: 'Boat or radio', sign: mapSign('balloon'), needs: SEATS.slice(0, seatsFor(world.players.length)).map((file) => em(icon(file))).join('') }] : []),
];

/** The first search. Prefer a loose part, and keep pointing the same way when two are about as close. */
export function firstPart(world: World, p: Player, previous?: number): Item | undefined {
  // A sign pointing only to real parts would give the Junkman away. A duel has its own riddle.
  if (world.killerLook === 'junkman' || world.duel || world.lesson || world.phase !== 'play' || world.sailing > 0
    || p.role !== 'survivor' || p.status !== 'up' || p.hiding >= 0 || p.seat || p.under > 0 || p.snared > 0
    || (p.carry >= 0 && isPart(world.items[p.carry]))) return;
  let best: Item | undefined;
  let score = Infinity;
  for (const i of world.items) {
    if (!isPart(i) || i.holder !== ON_GROUND || i.lost > 0 || i.hot > 0 || world.vaults?.some((v) => v.item === i.id && shut(v))) continue;
    const cost = dist(p, i) + (i.stuck > 0 ? 20 : 0) - (i.id === previous ? 10 : 0);
    if (cost < score) {
      best = i;
      score = cost;
    }
  }
  return best;
}

export const SEAT = '<svg viewBox="3 6 26 38" aria-hidden="true"><path d="M4 42c0-10 5-15 12-15s12 5 12 15z" fill="#f5ead0"/><circle cx="16" cy="15" r="8" fill="#f5ead0"/></svg>';

/** Fit any parts at the boat, call at the set, fly away. The set stays awake even if a part is stolen. */
export function radioRoute(seats: number, ticks?: [number, number], broken = false, called = false): string {
  const [done, need] = ticks ?? [0, 0];
  const mark = (name: string) => `<i>${mapSign(name)}</i>`;
  const arrow = `<small>${icon('next')}</small>`;
  const boat = done < need ? mark('boat') + Array.from({ length: need }, (_, n) =>
    n < done ? `<b>${icon('tick')}</b>` : '<b></b>').join('') + arrow : '';
  const radio = called ? '' : (broken ? `<i>${icon('wrench')}</i>` : '') + mark('radio') + arrow;
  return `<span class="route">${boat}${radio}${mark('balloon')}<strong>${SEAT.repeat(seats)}</strong></span>`;
}

/** What the pocket key or thumb button does, until the player has tried it. */
export const pocketHint: Record<GadgetKind, string> = {
  umbrella: 'Block or glide', walkie: 'Hold to talk', coin: 'Swap places', hive: 'Throw bees',
  monkey: 'Lure the killer', drink: 'Sprint without tiring', crackers: 'Mask footsteps', flare: 'Signal your location',
};
