/**
 * Who you are this match, and what only you can do. The card says it (loading.ts), and somebody who is this one for the first time
 * sees the keys as well, there and in the first seconds of play (hud.ts). Always about yourself: nothing here asks about anybody else.
 */
import { act } from './acts';
import { icon } from './hud-icons';
import type { KillerLook, Role } from './sim/game';
import { capOf, type Deed } from './settings';
import { icon as sign } from './ui';

export type Who = 'survivor' | 'traitor' | KillerLook;
export const whoIs = (role: Role, look: string): Who => (role === 'killer' ? (look as KillerLook) : role);

const TITLE: Record<Who, string> = { survivor: 'Survivor', traitor: 'Traitor', fisherman: 'The Fisherman', clown: 'The Clown', hermit: 'The Hermit' };
/** Which killer it is may not be known yet. */
export const titleOf = (who: string): string => TITLE[who as Who] ?? 'Killer';

const line = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${d}</g></svg>`;
const OWN: Record<string, string> = {
  ear: act('noise')!,
  swipe: line('<path d="M12 6c-1 14 0 25 5 36M24 5c-1 14 0 26 5 38M36 6c-1 14 0 25 5 36" stroke-width="6.4" transform="rotate(24 24 24) translate(-2.5 0)"/>'),
  sea: line('<path d="M4 17c5-6 9-6 13 0s9 6 13 0 9-6 14 0M4 32c5-6 9-6 13 0s9 6 13 0 9-6 14 0"/>'),
  plants: line('<path d="M24 43C23 30 24 20 30 9M24 43C22 33 17 26 8 22M24 43c2-9 8-14 16-16" stroke-width="4"/><path d="M30 9c-8 2-11 8-8 15 6-3 9-8 8-15zM8 22c1 7 5 10 12 10-1-7-5-10-12-10zM40 27c-7-1-11 2-13 9 7 1 11-2 13-9z" fill="currentColor" stroke-width="2"/>'),
  bush: line('<path d="M8 41c-6-3-6-13 1-15 0-8 8-12 13-8 5-6 16-3 16 6 8 1 9 13 2 17z" fill="#8fa54a" stroke="#24161a" stroke-width="2.6"/><g fill="#fff6e2" stroke="#24161a" stroke-width="2.4"><ellipse cx="19.5" cy="33" rx="4.2" ry="4.8"/><ellipse cx="30.5" cy="33" rx="4.2" ry="4.8"/></g><g fill="#24161a" stroke="none"><circle cx="20.5" cy="33.5" r="1.9"/><circle cx="31.5" cy="33.5" r="1.9"/></g>'),
};
export const pic = (name: string): string => OWN[name] ?? icon(name);
/** The key as it is now. The mouse and its buttons are drawn by ui.ts. */
export const capFor = (key: Deed): string => `<kbd>${capOf(key, sign)}</kbd>`;

interface Can { picture: string; badge?: string; word: string; key?: Deed }
const HIT: Can = { key: 'Click', picture: 'swipe', word: 'Hit' };
const LISTEN: Can = { picture: 'ear', word: 'Stand still' };
/** Four at most. The word is what you do, the picture what comes of it. */
export const CAN: Record<Who, Can[]> = {
  survivor: [{ key: 'KeyE', picture: 'heart', word: 'Help up' }, { key: 'KeyE', picture: 'bush', word: 'Hide' }, { key: 'KeyF', picture: 'coconut', word: 'Throw' }],
  traitor: [{ key: 'KeyF', picture: 'whisper', word: 'Tell him' }, { key: 'KeyF', picture: 'mask', word: 'Steal' }, { key: 'KeyE', picture: 'bush', word: 'Hide' }],
  fisherman: [HIT, { key: 'KeyF', picture: 'hook', word: 'Hook' }, { picture: 'sea', badge: 'hide', word: 'Swim' }, LISTEN],
  clown: [HIT, { key: 'KeyF', picture: 'mask', word: 'Disguise' }, { key: 'KeyF', picture: 'gift', word: 'Trap' }, LISTEN],
  hermit: [HIT, { key: 'KeyF', picture: 'snare', word: 'Trap' }, { picture: 'plants', badge: 'hide', word: 'In plants' }, LISTEN],
};
/** On a phone the picture is the button itself, so it needs no key. */
export const canRow = (who: Who, touch: boolean): string => CAN[who].map(({ picture, badge, word, key }) =>
  `<li><span>${pic(picture)}</span>${badge ? `<em>${pic(badge)}</em>` : ''}${key && !touch ? capFor(key) : ''}<b>${word}</b></li>`).join('');

// --- The first time ----------------------------------------------------------------------------------------------------

/** Scripts see the game as somebody who knows it, unless they ask: ?test&first */
const shown = typeof location === 'undefined' || !new URLSearchParams(location.search).has('test') || new URLSearchParams(location.search).has('first');
const STORE = 'met';
const known = (): string[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(STORE) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
};
/** Has this browser never played this one? */
export const firstTime = (who: Who): boolean => shown && !known().includes(who);
export function met(who: Who): void {
  const list = known();
  if (list.includes(who)) return;
  try { localStorage.setItem(STORE, JSON.stringify([...list, who])); } catch { /* Then it shows once more. */ }
}
