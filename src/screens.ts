/** The screens around a match: name signs over the live scene, the room, pause and results. */
import { pictureHeight } from './glass';
import { mark } from './still';
import type { Member } from './net/lobby';
import type { KillerLook } from './sim/game';
import { rowedOff } from './sim/twists';
import { calledOff, didWin, type World } from './sim/game';
import { tooFew, type Ending } from './story';
import { MAX_PLAYERS } from './sim/game';
import { icon } from './ui';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const LOOKS = 8;
/** A match never has fewer people than this; computer players fill the rest. */
export const SEATS = 5;

export const facePicture = (key: string | number) => Object.assign(document.createElement('img'), { src: `/art/face-${typeof key === 'number' ? key % 8 : key}.webp`, alt: '', width: 144, height: 144, decoding: 'async' });

/** On a guest's post, where the host has Start: whom all wait for. */
export function fillWhom(host?: Member): void {
  const words = document.createElement('span');
  const name = Object.assign(document.createElement('b'), { textContent: callOf(host) });
  name.style.setProperty('--fit', String(Math.max(0.5, Math.min(1, 7 / name.textContent!.length))));
  words.append('Waiting for ', name);
  $('whom').replaceChildren(...(host ? [facePicture(host.look), words] : []));
}
/** One small machine for every computer player who will come along. */
export function fillBots(n: number): void {
  const row = $('bots');
  row.hidden = n < 1;
  row.ariaLabel = `${n} computer player${n === 1 ? '' : 's'}`;
  row.innerHTML = icon('bot').repeat(Math.max(0, n));
}
/** What the host is called. */
export const callOf = (host?: Member): string => (host?.name && host.name !== 'Tourist' ? host.name : 'the host');
/** Long names are written smaller, down to three fifths, so that they are whole. */
export const fit = (name: string, room: number): string => String(Math.max(0.6, Math.min(1, room / name.length)));

// --- Signs over people --------------------------------------------------------------------------------------

export interface Spot { x: number; y: number; feet: number; id: number }
const sizes = new WeakMap<HTMLElement, [w: number, h: number]>();
const measure = new ResizeObserver((list) => list.forEach(({ target }) => sizes.set(target as HTMLElement, [(target as HTMLElement).offsetWidth, (target as HTMLElement).offsetHeight])));

const fitOf = (name: string) => String(Math.max(0.86, Math.min(1, 11 / name.length)));
function sign(name: string, kind = ''): HTMLLIElement {
  const row = document.createElement('li');
  const paper = Object.assign(document.createElement('span'), { className: `sign ${kind}` });
  paper.append(Object.assign(document.createElement('span'), { textContent: name }));
  row.append(paper);
  // Long names are written smaller, so no sign is much wider than its owner.
  row.style.setProperty('--fit', fitOf(name));
  measure.observe(row);
  return row;
}

interface Box { x: number; y: number; w: number; h: number }
const FIXED = '.panel :is(h1, h2, .title, .say, .btn, #tiles, #code, #room, #whom, #listed, #bots), #hush, #offer, .screen > .btn';
let fixed: Box[] = [];
/** The window without what lies under a notch or an iPhone's home bar. */
let safe = { top: 0, left: 0, right: 0, bottom: 0 };
const inner = Object.assign(document.createElement('i'), { ariaHidden: 'true' });
inner.style.cssText = 'position: fixed; inset: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); visibility: hidden; pointer-events: none';
/** Where the title over the ending stops. */
let cloth = 0;
let codeTop = 0;
let looked = '';
/** Everything that stands still on the screen, as signs are kept: middle, lower edge, size. */
function controls(): Box[] {
  // Boards drop in and words change, so look again a few times a second.
  const now = `${innerWidth} ${pictureHeight()} ${Math.floor(performance.now() / 200)}`;
  if (now === looked) return fixed;
  looked = now;
  if (!inner.isConnected) document.body.append(inner);
  safe = inner.getBoundingClientRect();
  codeTop = innerWidth < pictureHeight() ? document.querySelector('#room')?.getBoundingClientRect().top ?? 0 : 0;
  cloth = document.querySelector('#end h2')?.getBoundingClientRect().bottom ?? 0;
  fixed = [...document.querySelectorAll<HTMLElement>(FIXED)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => ({ x: r.x + r.width / 2, y: r.bottom, w: r.width, h: r.height }));
  return fixed;
}

/** Where a sign may go when its own place is taken: a little aside, then higher up, and at the feet only when nothing over the head is free. */
type Place = { aside: number; up: number; cost: number };
const PLACES: Place[] = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, -1, -2].flatMap((up) => [0, 0.18, -0.18, 0.36, -0.36, 0.6, -0.6].map((aside) => ({ aside, up, cost: (up < 0 ? 12 - up : up) + Math.abs(aside) * 2.4 }))).sort((a, b) => a.cost - b.cost);
const kept = new WeakMap<HTMLElement, Place>();

/** The nearest free ground, for when every usual place is taken. */
function anywhere(want: Box, taken: Box[]): Box {
  const { w, h } = want;
  let [best, least] = [want, Infinity];
  for (let y = safe.top + h + 6; y < safe.bottom - 4; y += 8) {
    for (let x = safe.left + w / 2 + 6; x <= safe.right - w / 2 - 6; x += 12) {
      const far = Math.hypot(x - want.x, (y - want.y) * 1.5);
      if (far < least && taken.every((t) => Math.abs(t.x - x) > (t.w + w) / 2 || y < t.y - t.h || y - h > t.y)) [best, least] = [{ x, y, w, h }, far];
    }
  }
  return best;
}

/** When the mouse last moved, for whoever has one. */
let moved = -9999;
if (typeof addEventListener === 'function') addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') moved = performance.now(); });
/** Where each one hangs. */
const hung = new WeakMap<HTMLElement, Box>();
/** Somebody is about to press this one: it does not move away under the mouse. A mouse left lying there holds nothing. */
const aimed = (row: HTMLElement | undefined): boolean => !!row && hung.has(row) && performance.now() - moved < 1200 && row.matches(':hover');

/** Who hangs first. Whoever finds nothing over the head goes to the front, and stays there as long as that helps. */
let order: HTMLElement[] = [];
// A tap on a camper reveals their name and mute button until the next tap.
let campers: Spot[] = [];
let picked: HTMLElement | undefined;
function inspectCamper(e: MouseEvent): void {
  if (!campers.length || $('lobby').hidden || (e.target as Element).closest('button, input, #self, #members, #house')) return;
  let nearest = 1;
  picked = undefined;
  campers.forEach(({ x, y, feet }, i) => {
    const h = Math.max(44, feet - y);
    const distance = Math.hypot((e.clientX - x) / (h * 0.36), (e.clientY - (y + feet) / 2) / (h * 0.6));
    if (distance < nearest) {
      nearest = distance;
      picked = $('members').children[i] as HTMLElement;
    }
  });
}
/** Hang each sign over its head, inside the screen, never on a button and never one on top of another. */
export function hangSigns(rows: (HTMLElement | undefined)[], spots: Spot[]): void {
  // The home sign sits between the fire and Play on a tall phone.
  if (innerWidth <= pictureHeight() * 1.1 && rows.length === 1 && rows[0]?.id === 'self' && !$('home').hidden && spots[0]) {
    spots = [{ ...spots[0], x: innerWidth / 2 }];
  }
  const crowded = rows.length >= 6 && innerWidth <= 540 && innerWidth < pictureHeight();
  campers = crowded ? spots : [];
  if (!crowded) picked = undefined;
  for (const row of rows) {
    if (row?.parentElement?.id !== 'members') continue;
    const quiet = crowded && row !== picked && !row.matches('.speaks, :focus-within, :has(.hush.off), :has(.been)');
    mark(row, 'quiet', quiet ? 'yes' : 'no');
  }
  const still = [...controls(), ...rows.filter(aimed).map((row) => hung.get(row!)!)];
  // The rows curve round the fire. A sign in front must leave the faces behind it clear.
  if (rows.length >= 5 && innerWidth < pictureHeight()) {
    for (const { x, y, feet } of spots) {
      const h = Math.min(36, (feet - y) * 0.32);
      if (feet > y) still.push({ x, y: y + h + 5, w: h, h });
    }
  }
  // With two rows of people, keep the arrows in thumb reach above the code.
  if (rows.length >= 5 && codeTop > 120 && innerWidth < pictureHeight()) {
    spots = spots.map((s, i) => rows[i]?.id === 'self' ? { ...s, x: innerWidth / 2, y: codeTop - 14 } : s);
  }
  // The furthest first, close over their heads: whoever stands in front of them has theirs higher up.
  const all = spots.map((s, i) => ({ s, row: rows[i]! })).filter(({ row }) => row && row.dataset.quiet !== 'yes' && !aimed(row)).sort((a, b) => a.s.feet - b.s.feet);
  const edge = innerWidth < pictureHeight() ? 8 : 4;
  const plan = (first: HTMLElement[]) => {
    const taken = [...still];
    const low: HTMLElement[] = [];
    const rank = (row: HTMLElement) => row.id === 'self' ? 0 : (first.indexOf(row) + 1 || 99);
    const signs = [...all].sort((a, b) => rank(a.row) - rank(b.row)).map(({ s, row }) => {
      const [wide, h] = sizes.get(row) ?? [row.offsetWidth, row.offsetHeight];
      // For the host the ring stands out at the left, with as much air at the right (`.choosing`): only what one sees takes room.
      const ringed = row.matches('.choosing .signs > :has(.been)');
      const [w, left] = ringed ? [wide - 12, 14] : [wide, 0];
      const at = ({ aside, up }: Place) => ({ x: Math.min(safe.right - w * 0.53 - edge, Math.max(safe.left + w * 0.53 + edge, s.x - left + aside * w)), y: up < 0 ? s.feet - up * (h + 2) : Math.max(safe.top + h + 6, s.y - up * 36), w, h });
      const free = (p: Place, air: number) => {
        const { x, y } = at(p);
        return y - h >= safe.top + 4 && y < safe.bottom - 4 && taken.every((t) => Math.abs(t.x - x) > (t.w + w) / 2 + air || y < t.y - t.h - air || y - h > t.y + air);
      };
      // Each keeps its place until a better one has room to spare, so nothing hops while people breathe.
      const old = kept.get(row);
      const gap = rows.length <= 4 ? 10 : 4;
      const better = PLACES.find((p) => free(p, old && old.up >= 0 ? gap + 5 : gap));
      const place = old && free(old, gap / 2) && !(better && better.cost < old.cost) ? old : better ?? PLACES.find((p) => free(p, 0));
      const box = at(place ?? PLACES[0]);
      if (place) taken.push(box);
      if (!place || place.up < 0) low.push(row);
      return { s, row, place, box, left };
    });
    return { signs, low, first, taken };
  };
  let best = plan(order.filter((row) => rows.includes(row)));
  for (let now = best, n = 0; now.low.length && n < all.length; n++) {
    const front = now.low.filter((row) => row !== now.first[0]);
    if (!front.length) break;
    now = plan([...front, ...now.first.filter((row) => !front.includes(row))]);
    if (now.low.length < best.low.length) best = now;
  }
  order = best.first;
  for (const { s, row, place, box, left } of best.signs) {
    if (place) kept.set(row, place);
    const { x, y, w, h } = place ? box : anywhere(box, best.taken);
    if (!place) best.taken.push({ x, y, w, h });
    hung.set(row, { x, y, w, h });
    row.style.translate = `${(x + left).toFixed(1)}px ${y.toFixed(1)}px`;
    // Every sign points to its owner.
    mark(row, 'points', y - h > s.y ? 'up' : 'down');
    row.style.setProperty('--to', `${Math.max(12 - w / 2, Math.min(w / 2 - 12, s.x - x - left)).toFixed(0)}px`);
  }
}

/** Your own sign, to write on. */
export function watchSelf(): void {
  document.addEventListener('click', inspectCamper);
  measure.observe($('self'));
  // A long name is written smaller, so that all of it stays on its cloth.
  const box = $<HTMLInputElement>('name');
  box.addEventListener('input', () => fitName(box));
  fitName(box);
}
const fitName = (box: HTMLInputElement) => box.style.setProperty('--fit', String(Math.min(1, 9.5 / (box.value.length || 1))));

/** On the sign of whoever has been the killer this evening hangs his small face. */
function wearFace(on: HTMLElement, killer: string): void {
  const old = on.querySelector<HTMLElement>('.been');
  if ((old?.dataset.killer ?? '') === killer) return;
  old?.remove();
  if (!killer) return;
  const face = document.createElement('i');
  face.className = 'been';
  face.dataset.killer = killer;
  face.append(facePicture(killer));
  face.role = 'img';
  face.ariaLabel = 'Was the killer';
  on.append(face);
}

/** Everyone in the room. Empty places are the logs round the fire. Over your own head hangs the sign you can write on (#self) instead. */
export function fillRoom(list: Member[], me: number, faces: readonly (KillerLook | 0)[] = []): void {
  const face = (i: number) => faces[i] || '';
  const mine = $('self').querySelector('label')!;
  wearFace(mine, face(me));
  // In a crowd the sign may move aside. Keep a likeness beside the name.
  if (list.length >= 5 && list[me]) mine.style.setProperty('--portrait', `url(/art/face-${list[me].look % LOOKS}.webp)`);
  const rows = [...$('members').children] as HTMLElement[];
  list.forEach((m, i) => {
    // A sign that hangs already stays, whatever is written on it now.
    const row = rows[i] ?? $('members').appendChild(sign(m.name));
    const cloth = row.querySelector('.sign')!.firstChild!;
    if (cloth.textContent !== m.name) cloth.textContent = m.name;
    row.style.setProperty('--fit', fitOf(m.name));
    row.classList.toggle('mine', i === me);
    wearFace(row.querySelector('.sign')!, face(i));
  });
  rows.slice(list.length).forEach((row) => row.remove());
  // One more would only hear that it is full.
  $('invite').hidden = list.length >= MAX_PLAYERS;
}

// --- Results -------------------------------------------------------------------------------------------------

/** The place each sign took: it stays there as long as it can, whatever the boat does under it. */
const held = new WeakMap<HTMLElement, number>();
/** Small names over heads, for a moment. A name that would cover somebody, a button or another name stays away. */
export function hangNames(rows: HTMLElement[], spots: Spot[]): void {
  const taken = [...controls()];
  const bodies = spots.map((s) => ({ x: s.x, y: s.feet, w: (s.feet - s.y) * 0.42, h: s.feet - s.y }));
  // Those with a role first: they have something to say.
  spots.map((s, i) => ({ s, i, row: rows[i] })).filter(({ row }) => row?.childElementCount).sort((a, b) => +!!b.row.querySelector('.tab') - +!!a.row.querySelector('.tab')).forEach(({ s, i, row }) => {
    const [w, h] = sizes.get(row) ?? [row.offsetWidth, row.offsetHeight];
    const role = !!row.querySelector('.tab, .me');
    const line = (ups: number[], asides: number[]) => ups.flatMap((up) => asides.map((aside) => ({ x: s.x + aside * w, y: s.y - 4 - up * 16, w, h })));
    const places = role ? [...line([0, 1, 2, 3, 4], [0, 0.3, -0.3]), ...line([0, 1, 2], [0.7, -0.7])] : line([0, 1, 2], [0, 0.3, -0.3]);
    // Who was the traitor, or where you are, is worth more than a bit of somebody's hat, and has to hang right over them.
    const had = held.get(row);
    const fits = (at: (typeof places)[number], slack = 0) =>
      at.x - w / 2 > safe.left + 4 && at.x + w / 2 < safe.right - 4 && at.y - h > safe.top + 4
      && [...taken, ...(role ? [] : bodies.filter((_, n) => n !== i))].every((t) => Math.abs(t.x - at.x) > (t.w + w) / 2 + 2 - slack || at.y < t.y - t.h - 1 + slack || at.y - h > t.y + 1 - slack);
    // No room at all: right over them, but never behind the title. Then it hangs lower, on the hat.
    const low = () => ({ ...places[0], y: Math.max(places[0].y, cloth + h + 3) });
    // Back to a better place only when there is plenty of room.
    const better = had === undefined ? undefined : places.find((at, n) => n < had && fits(at, -9));
    const spot = (better ?? (had !== undefined && fits(places[had], 7) ? places[had] : places.find((at) => fits(at)))) ?? (role && s.x > w / 2 && s.x < innerWidth - w / 2 ? low() : undefined);
    row.classList.toggle('off', !spot);
    if (!spot) return;
    if (places.includes(spot)) held.set(row, places.indexOf(spot));
    else held.delete(row);
    taken.push(spot);
    row.style.translate = `${spot.x.toFixed(1)}px ${spot.y.toFixed(1)}px`;
  });
}

/** Who won and who everyone really was. `seen`: who can be seen in the picture. */
export function showResults(world: World, me: number, seen: Spot[], story?: Ending): boolean | undefined {
  const mine = world.players[me];
  const off = calledOff(world);
  const won = !off && didWin(mine, world.players, rowedOff(world));
  // Whoever sailed, the traitor too, as on the cards.
  const away = world.players.filter((p) => p.status === 'escaped').length;
  const title = $('end').querySelector('h2')!;
  title.textContent = off ? 'Called off' : mine.role === 'survivor' ? (won ? 'You got away' : 'You are stuck here')
    : away === 1 && mine.status === 'escaped' ? 'Only you got away' : !away ? (mine.role === 'killer' ? 'You got them all' : 'Nobody got away') : won ? `Only ${['', 'one', 'two', 'three'][away] ?? away} got away` : 'They got away';
  $('end').dataset.won = won ? 'free' : '';
  // Once, and for a moment: who was what. Only the killer and the traitor get a sign.
  const crowd = world.players.length >= 5;
  $('results').replaceChildren(...seen.map(({ id }) => {
    const p = world.players[id];
    const row = document.createElement('li');
    if (p.role !== 'survivor') row.append(Object.assign(document.createElement('b'), { className: `tab ${p.role}`, textContent: p.role === 'killer' ? 'Killer' : 'Traitor' }));
    // Computer players have names nobody needs to remember.
    if (!p.bot || !crowd) row.append(Object.assign(document.createElement('span'), { className: p === mine ? 'me' : '', textContent: p === mine ? 'You' : p.name }));
    measure.observe(row);
    return row;
  }));
  // One line in the whole ending: what became of you.
  $('tale').textContent = off ? '' : [tooFew(world), story?.lines[mine.id]].filter(Boolean).join(' ');
  return off ? undefined : won;
}
