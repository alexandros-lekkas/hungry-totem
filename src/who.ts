/**
 * Who you are this match, and what only you can do. The card says it (loading.ts), and somebody who is this one for the first time
 * sees the keys as well, there and in the first seconds of play (hud.ts). Always about yourself: nothing here asks about anybody else.
 */
import { act } from './acts';
import type { KillerLook, Role } from './sim/game';
import { capOf, capsOf, type Deed } from './settings';
import { icon as sign } from './ui';

export type Who = 'survivor' | 'traitor' | KillerLook;
export const whoIs = (role: Role, look: string): Who => (role === 'killer' ? (look as KillerLook) : role);

const TITLE: Record<Who, string> = { survivor: 'Survivor', traitor: 'Traitor', fisherman: 'The Fisherman', clown: 'The Clown', hermit: 'The Hermit', junkman: 'The Junkman' };
/** Which killer it is may not be known yet. */
export const titleOf = (who: string): string => TITLE[who as Who] ?? 'Killer';

/** The key as it is now. The mouse and its buttons are drawn by ui.ts. */
export const capFor = (key: Deed): string => `<kbd>${capOf(key, sign)}</kbd>`;
/** With the second key, for whoever has no right button to hold. */
export const capsFor = (key: Deed): string => capsOf(key, sign).map((cap) => `<kbd>${cap}</kbd>`).join('');

/** Read the layout again each time, including after a rebind. */
export const walkKeys = () => `<div class="wasd">${(['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const).map(capFor).join('')}</div>`;
export const lookSign = '<span class="looks" aria-hidden="true"></span>';

interface Can { picture: string; badge?: string; word: string; key?: Deed }
const HIT: Can = { key: 'Click', picture: 'swipe', word: 'Hit' };
const LISTEN: Can = { picture: 'ear', word: 'Stand still' };
/** Four at most. The word is what you do, the picture what comes of it. */
export const CAN: Record<Who, Can[]> = {
  survivor: [{ key: 'KeyE', picture: 'heart', word: 'Help up' }, { key: 'KeyE', picture: 'bush', word: 'Hide' }, { key: 'KeyF', picture: 'coconut', word: 'Throw' }],
  traitor: [{ key: 'KeyF', picture: 'whisper', word: 'Tell the killer' }, { key: 'KeyF', picture: 'mask', word: 'Steal a part' }, { key: 'KeyE', picture: 'bush', word: 'Hide' }],
  fisherman: [HIT, { key: 'KeyF', picture: 'hook', word: 'Hook' }, { picture: 'sea', badge: 'unseen', word: 'Swim' }, LISTEN],
  clown: [HIT, { key: 'KeyF', picture: 'mask', badge: 'gift', word: 'Disguise + trap' }, LISTEN],
  junkman: [HIT, { key: 'KeyF', picture: 'take', badge: 'unseen', word: 'Turn into a part' }, LISTEN],
  hermit: [HIT, { key: 'KeyF', picture: 'snare', word: 'Trap' }, { picture: 'plants', badge: 'unseen', word: 'Hide in plants' }, LISTEN],
};
/** On a phone the picture is the button itself, so it needs no key. */
export const canRow = (who: Who, touch: boolean): string => CAN[who].map(({ picture, badge, word, key }) =>
  `<li><span class="${who}">${act(picture)}</span>${badge ? `<em>${act(badge)}</em>` : ''}${key && !touch ? capFor(key) : ''}<b>${word}</b></li>`).join('');

/** Only actions with a key belong in the match. The card also shows passive abilities. */
export function matchKeys(who: Who): string {
  const keys = new Map<Deed, string[]>();
  for (const { key, word } of CAN[who]) {
    if (!key) continue;
    if (!keys.has(key)) keys.set(key, []);
    keys.get(key)!.push(word);
  }
  return Array.from(keys, ([key, words]) => `<li>${capFor(key)}${words.join(' / ')}</li>`).join('');
}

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
