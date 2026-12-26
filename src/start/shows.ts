/**
 * What you can do, as three short films on the card before a match (pages.ts): public/clips/<who>-<what>.mp4, each with a still of the same
 * name for whoever's phone plays no film. Under each its word, and the key or the button of this device. Always about yourself.
 */
import { act } from '../acts';
import type { Deed } from '../settings';
import { capFor, type Who } from '../who';

export interface Show { clip: string; word: string; key?: Deed; picture: string }
const HIT = { word: 'Hit', key: 'Click', picture: 'swipe' } as const;
const HIDE: Show = { clip: 'survivor-hide', word: 'Hide', key: 'KeyE', picture: 'bush' };
export const SHOWS: Record<Who, Show[]> = {
  survivor: [{ clip: 'survivor-free', word: 'Get boat parts', key: 'KeyE', picture: 'hands' }, HIDE, { clip: 'survivor-escape', word: 'Fix the boat', key: 'KeyE', picture: 'boat' }],
  traitor: [{ clip: 'traitor-tell', word: 'Tell the killer', key: 'KeyF', picture: 'whisper' }, { clip: 'traitor-steal', word: 'Steal a part', key: 'KeyF', picture: 'mask' }, HIDE],
  fisherman: [{ clip: 'fisherman-hit', ...HIT }, { clip: 'fisherman-hook', word: 'Hook', key: 'KeyF', picture: 'hook' }, { clip: 'fisherman-swim', word: 'Swim', picture: 'sea' }],
  clown: [{ clip: 'clown-hit', ...HIT }, { clip: 'clown-trap', word: 'Disguise + trap', key: 'KeyF', picture: 'mask' }],
  junkman: [{ clip: 'junkman-hit', ...HIT }, { clip: 'junkman-part', word: 'Mimic a part', key: 'KeyF', picture: 'take' }, { clip: 'junkman-burst', word: 'Burst out', key: 'Click', picture: 'swipe' }],
  hermit: [{ clip: 'hermit-hit', ...HIT }, { clip: 'hermit-trap', word: 'Trap', key: 'KeyF', picture: 'snare' }, { clip: 'hermit-plants', word: 'Hide in plants', picture: 'plants' }],
};

/** Those that move. The others stand still for now. */
export const FILMED: string[] = ['clown-hit', 'clown-trap', 'fisherman-hit', 'fisherman-hook', 'fisherman-swim', 'hermit-hit', 'hermit-plants', 'hermit-trap', 'junkman-burst', 'junkman-hit', 'junkman-part', 'survivor-escape', 'survivor-free', 'survivor-hide', 'traitor-steal', 'traitor-tell'];

const films = new Map<string, Promise<string>>();
/** The whole film, played from memory: Safari asks for parts of a file, and our server knows only whole ones. */
export function filmOf(clip: string): Promise<string> {
  const had = films.get(clip);
  if (had) return had;
  const film = fetch(`/clips/${clip}.mp4`, { priority: 'low' }).then(async (r) => {
    if (!r.ok) throw new Error(clip);
    return URL.createObjectURL(await r.blob());
  });
  films.set(clip, film);
  // Asked for again next time.
  film.catch(() => films.get(clip) === film && films.delete(clip));
  return film;
}

/** The card is gone: the memory back. The next card fetches them again, out of the browser's own store. */
export function dropFilms(): void {
  for (const film of films.values()) void film.then(URL.revokeObjectURL, () => {});
  films.clear();
}

/** On a phone the picture is the button itself, so it needs no key. `over`: what else lies on the film with that name, `under`: a sentence below its word. */
export const showRow = (who: Who, touch: boolean, over: Record<string, string> = {}, under: Record<string, string> = {}): string => SHOWS[who].map(({ clip, word, key, picture }) =>
  `<li><figure><img src="/clips/${clip}.webp" alt="">${FILMED.includes(clip) ? `<video data-clip="${clip}" muted loop autoplay playsinline disablepictureinpicture tabindex="-1"></video>` : ''}${over[clip] ?? ''}<i class="${who}">${act(picture)}</i>${key && !touch ? capFor(key) : ''}</figure><b>${word}</b>${under[clip] ? `<small>${under[clip]}</small>` : ''}</li>`).join('');

/** Fetched while somebody waits in the menu. */
export const STILLS = [...new Set(Object.values(SHOWS).flat().map(({ clip }) => `/clips/${clip}.webp`))];
