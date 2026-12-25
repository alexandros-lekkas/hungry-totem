/** The screens around a match: name signs over the live scene, the room, pause and results. */
import { mark } from './still';
import type { Member } from './net/lobby';
import type { KillerLook } from './sim/game';
import { rowedOff } from './sim/twists';
import { calledOff, didWin, type World } from './sim/game';
import type { Ending } from './story';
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
  name.style.setProperty('--fit', String(Math.max(0.5, Math.min(1, 9 / name.textContent!.length))));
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
  row.append(Object.assign(document.createElement('span'), { className: `sign ${kind}`, textContent: name }));
  // Long names are written smaller, so no sign is much wider than its owner.
  row.style.setProperty('--fit', fitOf(name));
  measure.observe(row);
  return row;
}

interface Box { x: number; y: number; w: number; h: number }
const FIXED = '.panel :is(h1, h2, .title, .say, .btn, #tiles, #code), #hush, #offer, .screen > .btn';
let fixed: Box[] = [];
/** The window without what lies under a notch or an iPhone's home bar. */
let safe = { left: 0, right: 0, bottom: 0 };
const inner = Object.assign(document.createElement('i'), { ariaHidden: 'true' });
inner.style.cssText = 'position: fixed; inset: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); visibility: hidden; pointer-events: none';
/** Where the title over the ending stops. */
let cloth = 0;
let looked = '';
/** Everything that stands still on the screen, as signs are kept: middle, lower edge, size. */
function controls(): Box[] {
  // Boards drop in and words change, so look again a few times a second.
  const now = `${innerWidth} ${innerHeight} ${Math.floor(performance.now() / 200)}`;
  if (now === looked) return fixed;
  looked = now;
  if (!inner.isConnected) document.body.append(inner);
  safe = inner.getBoundingClientRect();
  cloth = document.querySelector('#end h2')?.getBoundingClientRect().bottom ?? 0;
  fixed = [...document.querySelectorAll<HTMLElement>(FIXED)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => ({ x: r.x + r.width / 2, y: r.bottom, w: r.width, h: r.height }));
  return fixed;
}

/** Where a sign may go when its own place is taken: a little aside, at the feet, and only then higher up. */
const PLACES = [0, -1, 1, 2, 3, -2].flatMap((up) => [0, 0.18, -0.18, 0.36, -0.36, 0.6, -0.6].map((aside) => ({ aside, up, cost: (up === -1 ? 0.35 : Math.abs(up)) +Math.abs(aside) * 1.6 }))).sort((a, b) => a.cost - b.cost);
const kept = new WeakMap<HTMLElement, (typeof PLACES)[number]>();

/** The nearest free ground, for when every usual place is taken. */
function anywhere(want: Box, taken: Box[]): Box {
  const { w, h } = want;
  let [best, least] = [want, Infinity];
  for (let y = h + 6; y < safe.bottom - 4; y += 8) {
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

/** Hang each sign over its head, inside the screen, never on a button and never one on top of another. */
export function hangSigns(rows: (HTMLElement | undefined)[], spots: Spot[]): void {
  const taken = [...controls(), ...rows.filter(aimed).map((row) => hung.get(row!)!)];
  // The furthest first, over their heads: whoever stands in front of them has free ground at the feet.
  spots.map((s, i) => ({ s, row: rows[i] })).sort((a, b) => a.s.feet - b.s.feet).forEach(({ s, row }) => {
    if (!row || aimed(row)) return;
    const [w, h] = sizes.get(row) ?? [row.offsetWidth, row.offsetHeight];
    const at = ({ aside, up }: (typeof PLACES)[number]) => ({ x: Math.min(safe.right - w * 0.56 - 4, Math.max(safe.left + w * 0.56 + 4, s.x + aside * w)), y: up < 0 ? s.feet - up * (h + 2) : Math.max(h + 6, s.y - up * 36), w, h });
    const free = (p: (typeof PLACES)[number], air: number) => {
      const { x, y } = at(p);
      return y < safe.bottom - 4 && taken.every((t) => Math.abs(t.x - x) > (t.w + w) / 2 + air || y < t.y - t.h - air || y - h > t.y + air);
    };
    // Each keeps its place until a better one has room to spare, so nothing hops while people breathe.
    const old = kept.get(row);
    const better = PLACES.find((p) => free(p, old ? 9 : 3));
    const place = old && free(old, 0) && !(better && better.cost < old.cost) ? old : better ?? PLACES.find((p) => free(p, 0));
    if (place) kept.set(row, place);
    const { x, y } = place ? at(place) : anywhere(at(PLACES[0]), taken);
    taken.push({ x, y, w, h });
    hung.set(row, { x, y, w, h });
    row.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    // Every sign points to its owner.
    mark(row, 'points', y - h > s.y ? 'up' : 'down');
    row.style.setProperty('--to', `${Math.max(12 - w / 2, Math.min(w / 2 - 12, s.x - x)).toFixed(0)}px`);
  });
}

/** Your own sign, to write on. */
export function watchSelf(): void {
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
  wearFace($('self').querySelector('label')!, face(me));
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
      at.x - w / 2 > safe.left + 4 && at.x + w / 2 < safe.right - 4 && at.y - h > 4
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
  $('tale').textContent = off ? '' : story?.lines[mine.id] ?? '';
  return off ? undefined : won;
}
