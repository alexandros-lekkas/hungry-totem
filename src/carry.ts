/**
 * The app on an iPhone's home screen has a memory of its own, apart from Safari's. Cookies are the one thing iOS copies into it
 * when it is added (since iOS 17.2). So the guide in whole.ts leaves a note there: who you are, how you look, what you chose.
 * The app reads it once and throws it away. Import this right after `kept`, before anything looks at what is remembered.
 */
/** The most important first: what does not fit stays behind. */
export const KEYS = ['name', 'look', 'dealt', 'practised', 'taught', 'school', 'nights', 'settings', 'voice', 'silenced', 'quality2', 'learned', 'signs', 'filmed', 'met', 'news', 'deck', 'house', 'listed'];
/** What else is remembered and stays behind, because it only matters to this page. A new thing to remember goes into one of the two lists. */
export const STAYS = ['evenings', 'held room', 'told', 'took', 'told-', 'lock', 'ended', 'wholeShut', 'wholeLast', 'soft'];
const NOTE = 'carried';
/** Browsers drop a cookie over 4096 bytes. */
const ROOM = 3600;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function pack(store: Store): string {
  const kept: Record<string, string> = {};
  let note = '';
  for (const key of KEYS) {
    const value = store.getItem(key);
    if (value === null) continue;
    const next = encodeURIComponent(JSON.stringify({ ...kept, [key]: value }));
    if (next.length > ROOM) continue;
    kept[key] = value;
    note = next;
  }
  return note;
}
/** True when there was something to read. Somebody who already has a name here keeps their own. */
export function unpack(cookies: string, store: Store): boolean {
  const note = new RegExp(`(?:^|; )${NOTE}=([^;]+)`).exec(cookies)?.[1];
  if (!note) return false;
  if (store.getItem('name') !== null) return true;
  try {
    const kept = JSON.parse(decodeURIComponent(note)) as Record<string, unknown>;
    for (const key of KEYS) if (typeof kept[key] === 'string') store.setItem(key, kept[key]);
  } catch { /* A broken note says nothing. */ }
  return true;
}

const cookie = (value: string, days: number) => (document.cookie = `${NOTE}=${value}; max-age=${days * 86400}; path=/; samesite=strict${location.protocol === 'https:' ? '; secure' : ''}`);
/** Seven days are the most Safari allows a page. */
export function leaveNote(): void {
  try { cookie(pack(localStorage), 7); } catch { /* Cookies are off: the app starts fresh. */ }
}

/** Opened from the home screen, on Apple's phones and tablets. */
export const HOME = typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true;
if (HOME) {
  try { if (unpack(document.cookie, localStorage)) cookie('', 0); } catch { /* As above. */ }
}
