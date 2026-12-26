/** One fact per player, picked by the host and shown on the crew board. */
import type { World } from '../sim/game';
import type { Show } from '../sim/show';
import type { Candidate } from './awards';
import './numbers.css';

const metres = (n: number) => (n < 1000 ? `${n} m` : `${(n / 1000).toFixed(1)} km`);
const time = (n: number) => (n < 100 ? `${n} s` : `${Math.round(n / 60)} min`);
const count = (n: number) => String(n);
const times = (n: number) => `${n}x`;

/** What an award counts, in two or three words: how much people would talk about it, 0 to 9, from how many on (less is dull), how it is written, and the words for one and for more. */
export const NUMBERS: Record<string, [strange: number, from: number, write: (n: number) => string, one: string, more?: string]> = {
  whisker: [9, 1, (n) => `${n} cm`, 'from the killer'], thief: [9, 1, count, 'part stolen', 'parts stolen'], boxer: [8, 1, times, 'floored the killer'], oneofus: [8, 1, count, 'borrowed face', 'borrowed faces'], dizzy: [8, 2, times, 'was knocked over'],
  alone: [7, 300, time, 'on their own'], trainer: [7, 20, time, 'after one of them'], lives: [7, 1, times, 'down and up again'], hooked: [7, 1, times, 'was on his hook'], angler: [7, 2, count, 'on the hook'], gnome: [7, 60, time, 'standing still'], neighbour: [7, 30, time, 'beside the killer'], luggage: [7, 20, metres, 'over a shoulder'],
  slippery: [6, 2, count, 'narrow escape', 'narrow escapes'], back: [6, 1, time, 'dead'], bush: [6, 60, time, 'in hiding'], swim: [6, 20, time, 'in the sea'], snare: [6, 1, count, 'trap found', 'traps found'], taxi: [6, 20, metres, 'carrying a friend'], medic: [6, 1, count, 'friend saved', 'friends saved'],
  butter: [5, 2, count, 'part dropped', 'parts dropped'], gravity: [5, 3, count, 'fall', 'falls'], busy: [5, 2, count, 'struck down'], airy: [5, 4, count, 'blow missed', 'blows missed'],
  waved: [4, 1, (n) => `let ${n}`, 'escape'], packed: [4, 40, (n) => `left ${time(n)}`, 'before the rest'],
};

/** One each, the strangest, and nothing twice in a match: what three have done is not strange. Rather none than a dull one, and nobody hears again what their award has just said. */
export function chooseNumbers(found: Candidate[], people: number, awards: Show['awards']): NonNullable<Show['numbers']> {
  const told = new Set(awards.map((a) => `${a.who} ${a.title}`));
  const used = new Set<string>();
  const out: NonNullable<Show['numbers']> = Array.from({ length: people }, () => null);
  const worth = (c: Candidate) => NUMBERS[c.title][0] + Math.min(c.score, 10) * 0.3;
  const size = (c: Candidate) => (c.title === 'whisker' ? -c.n : c.n);
  const strange = found.filter((c) => c.n >= (NUMBERS[c.title]?.[1] ?? Infinity) && !(c.title === 'whisker' && c.n >= 30) && !told.has(`${c.who} ${c.title}`));
  // Of the same thing the most counts first (its score is higher), and the nearest to the killer.
  for (const c of strange.sort((a, b) => worth(b) - worth(a) || size(b) - size(a) || a.who - b.who)) {
    if (out[c.who] || used.has(c.title)) continue;
    out[c.who] = [c.title, c.n];
    used.add(c.title);
  }
  return out;
}

/** Whose are shown, the most important first: oneself, the killer, then the strangest. In the boat everybody, but on the jetty they stand close, so there only one of the others. `spot`: where somebody is, if the picture shows them at all. */
export function shownNumbers(numbers: NonNullable<Show['numbers']>, killer: number, me: number, spot: (i: number) => 'boat' | 'jetty' | undefined): number[] {
  const strange = (i: number) => NUMBERS[numbers[i]?.[0] ?? '']?.[0] ?? -1;
  const first = (i: number) => (i === me ? 20 : i === killer ? 10 : 0) + strange(i);
  const all = numbers.map((_, i) => i).filter((i) => strange(i) >= 0 && spot(i)).sort((a, b) => first(b) - first(a) || a - b);
  const other = all.find((i) => spot(i) === 'jetty' && i !== me && i !== killer);
  return all.filter((i) => spot(i) === 'boat' || i === me || i === killer || i === other);
}

/** The crew in seat order, including anyone who disappeared behind the boat or flew away. */
export function drawNumbers(show: Pick<Show, 'numbers'> | undefined, world: World, me: number, spot?: Parameters<typeof shownNumbers>[3]): HTMLElement {
  const featured = spot && shownNumbers(show?.numbers ?? [], world.players.findIndex((p) => p.role === 'killer'), me, spot);
  const list = Object.assign(document.createElement('ul'), { id: 'numbers', className: 'board', hidden: true, tabIndex: 0, ariaLabel: 'Match stats' });
  const make = (tag: string, className: string, textContent: string) => Object.assign(document.createElement(tag), { className, textContent });
  world.players.forEach((p, i) => {
    if (featured && !featured.includes(i)) return;
    const row = make('li', p.role, '');
    const face = Object.assign(document.createElement('img'), { src: '/art/face-' + (p.role === 'killer' ? world.killerLook : p.look % 8) + '.webp', alt: '', loading: 'lazy', width: 40, height: 40 });
    const name = make('b', i === me ? 'me' : '', i === me ? 'You' : p.name);
    name.title = p.name;
    const role = p.role === 'killer' ? 'Killer' : p.role === 'traitor' ? 'Traitor' : p.status === 'escaped' ? p.seat ? 'Balloon' : 'Escaped' : 'Left behind';
    const detail = show?.numbers?.[i];
    let fact = '';
    if (detail && Object.hasOwn(NUMBERS, detail[0])) {
      const [title, n] = detail;
      const [, , write, one, more] = NUMBERS[title];
      const what = n === 1 ? one : more ?? one;
      const words = i === me ? what.replace(/^was /, 'were ').replace('their', 'your') : what;
      fact = write === times ? words + ' ' + write(n) : write(n) + ' ' + words;
    }
    if (featured) row.append(name, make('span', 'fact', fact));
    else row.append(face, name, make('span', 'role', role), make('span', 'fact', fact));
    list.append(row);
  });
  return list;
}

/** Where somebody is on the screen: the middle, the top of the head, the feet, and whether they sit in the boat. */
export interface Body { x: number; head: number; feet: number; boat: boolean }
/** `x` is the middle, `y` the top. */
export interface Box { x: number; y: number; w: number; h: number }
/** The face, which nothing may cover. In the boat they sit nearer: there it is the smaller part of what one sees. */
const face = ({ x, head, feet, boat }: Body): Box => { const tall = feet - head; return { x, y: head, w: tall * (boat ? 0.75 : 0.3), h: tall * (boat ? 0.55 : 0.24) }; };
/** Further to the side than this part of its width, one would think it belongs to somebody else. */
const ASIDE = 0.4;

/**
 * A place for each, the first in the list first: over the head, on land each right over its own, in the boat all in one line, and where that is full a line higher. Whoever finds none there gets nothing.
 * `free`: the window as far as the buttons, and how many the boat may have; `title`: what is written there; `was`: how far from its body each is now, so that nothing jumps to and fro; `others`: who has no number, but a face.
 */
export function placesFor(bodies: Body[], sizes: { w: number; h: number }[], free: { left: number; right: number; top: number; bottom: number; most: number }, title?: Box, was: ({ x: number; y: number } | undefined)[] = [], others: Body[] = []): (Box | undefined)[] {
  const everybody = [...bodies, ...others];
  const taken: Box[] = [...everybody.map(face), ...(title ? [title] : [])];
  // Over everybody in the boat, or a plate would hide the hat next to it.
  const line = Math.min(...everybody.filter((b) => b.boat).map((b) => b.head));
  let left = free.most;
  return bodies.map((body, i) => {
    const { x, head, feet, boat } = body;
    const { w, h } = sizes[i];
    const old = was[i];
    if (x < free.left || x > free.right || (boat && left < 1)) return undefined;
    // Sitting behind somebody, their number would be read as that one's.
    if (boat && everybody.some((b) => b !== body && b.boat && b.feet - b.head > feet - head && Math.abs(b.x - x) < (b.feet - b.head) * (old ? 0.18 : 0.3))) return undefined;
    // Who has a place keeps it a little longer, or it would flicker as the boat rocks.
    const far = w * ASIDE * (old ? 1.3 : 1);
    let best: Box | undefined;
    for (const y of [1, 2].map((row) => (boat ? line : head) + 3 - row * (h + 6))) {
      if (best || y < free.top || y + h > free.bottom) continue;
      const beside = taken.filter((t) => y < t.y + t.h + 1 && t.y < y + h + 1);
      let least = Infinity;
      for (let dx = -far; dx <= far; dx += far / 12) {
        const at = Math.max(free.left + w / 2, Math.min(free.right - w / 2, x + dx));
        const cost = Math.abs(at - x) + (old ? 0.3 * Math.abs(at - x - old.x) : 0);
        // Nearer to somebody else, it would be read as theirs.
        if (everybody.some((b) => b !== body && b.boat === boat && Math.abs(at - b.x) < Math.abs(at - x) - (old ? 8 : 0))) continue;
        if (cost >= least || beside.some((t) => Math.abs(at - t.x) < (w + t.w) / 2 + 4)) continue;
        [least, best] = [cost, { x: at, y, w, h }];
      }
    }
    if (!best) return undefined;
    taken.push(best);
    if (boat) left--;
    return best;
  });
}

/** Hangs them up. What comes back is called with every picture, and moves them with their people. It measures nothing any more. */
export function hangNumbers(list: HTMLElement): (bodies: Body[], dt: number) => void {
  const rows = [...list.children] as HTMLElement[];
  const who = rows.map((r) => +r.dataset.who!);
  const sizes = rows.map((r) => ({ w: r.offsetWidth, h: r.offsetHeight }));
  const sign = document.querySelector('#end h2')!.getBoundingClientRect();
  const free = { left: 6, right: innerWidth - 6, top: 4, bottom: document.querySelector('#end .row')!.getBoundingClientRect().top - 6, most: innerHeight > innerWidth ? 3 : 9 };
  const title = { x: sign.x + sign.width / 2, y: sign.y, w: sign.width, h: sign.height };
  /** How far each is from its own body: that changes softly, the body itself is followed at once. */
  const off: ({ x: number; y: number } | undefined)[] = rows.map(() => undefined);
  let goal: typeof off = [];
  let since = 1;
  return (all, dt) => {
    const bodies = who.map((i) => all[i]);
    // They hardly move against each other, so a few looks a second are enough.
    if ((since += dt) > 0.25) {
      since = 0;
      goal = placesFor(bodies, sizes, free, title, off, all.filter((_, i) => !who.includes(i))).map((b, n) => b && { x: b.x - bodies[n].x, y: b.y - bodies[n].head });
      // One alone looks as if the others had been forgotten.
      if (goal.filter(Boolean).length < 2) goal = [];
    }
    const k = 1 - Math.exp(-7 * dt);
    rows.forEach((row, n) => {
      const to = goal[n];
      row.classList.toggle('off', !to);
      if (!to) return void (off[n] = undefined);
      const o = (off[n] ??= { ...to });
      o.x += (to.x - o.x) * k;
      o.y += (to.y - o.y) * k;
      row.style.transform = `translate(${(bodies[n].x + o.x - sizes[n].w / 2).toFixed(1)}px, ${Math.min(free.bottom - sizes[n].h, bodies[n].head + o.y).toFixed(1)}px)`;
    });
  };
}
