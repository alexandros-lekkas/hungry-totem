/**
 * The pictures of the emotes: a sheet for each person and each killer, on which they do every one themselves
 * (tools/emotes-sheet.mjs). A sheet is fetched for who you are, and for whoever cheers in the show.
 */
import { LOOKS } from './hud-icons';
import type { Player } from './sim/game';

/** The name of somebody's sheet: the number of their look, or which killer they are. */
export const sheetOf = (p: Pick<Player, 'role' | 'look'>, killer: string): string => (p.role === 'killer' ? killer : String(((p.look % LOOKS) + LOOKS) % LOOKS));
/** The look of whoever is seen in one place: a new person is only shown when they are ready, until then the one before stays. */
export const standing = (a: { key: string; shown: boolean; before?: { key: string } }): number => Number((a.shown ? a : a.before ?? a).key);
const file = (who: string) => `/art/emotes-${who}.webp`;
/** Pictures on it: the eight, and what each killer has for himself. */
const many = (who: string) => (who.length > 1 ? 9 : 8);

const known = new Map<string, Promise<boolean>>();
/** Says whether it came. One that did not is asked for again the next time. */
export function fetchSheet(who: string): Promise<boolean> {
  let asked = known.get(who);
  if (!asked) known.set(who, (asked = new Promise((done) => {
    const picture = new Image();
    picture.onload = () => done(true);
    picture.onerror = () => { known.delete(who); done(false); };
    picture.src = file(who);
  })));
  return asked;
}
export function putSheet(el: HTMLElement, who: string): void {
  el.style.setProperty('--sheet', `url(${file(who)})`);
  el.style.setProperty('--of', String(many(who)));
}

let mine = '';
/** The copy for playing offline has only the sheet you use (public/sw.js). */
const keep = () => { if (mine) navigator.serviceWorker?.controller?.postMessage({ keep: file(mine) }); };
export function keepSheet(who: string): void {
  // The worker may come after the picture, and a new one starts with an empty shelf.
  if (!mine) navigator.serviceWorker?.addEventListener('controllerchange', keep);
  mine = who;
  keep();
}
