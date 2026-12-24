/**
 * What this browser remembers about rooms, so a reload, a crash or a closed tab costs nobody their place.
 * A tab that is alive holds a lock on its key. Another tab finds it taken and is somebody else.
 */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const fresh = () => Array.from(crypto.getRandomValues(new Uint32Array(16)), (v) => LETTERS[v % LETTERS.length]).join('');
/** A match lasts ten minutes or so. After this nobody is waiting any more. */
const KEPT = 40 * 60 * 1000;
/** So many matches stay for whoever comes back to them, next to the one that is on. */
const FEW = 3;
/** Written down so lately, a match may be running in another tab. One in the background writes once a minute. */
const RUNNING = 150 * 1000;

/** Asked for only inside a try: some browsers refuse, and tests have none. */
type Shelf = () => Storage;
const all: Shelf = () => localStorage;
const tab: Shelf = () => sessionStorage;

function read<T>(name: string, from = all): T | undefined {
  try {
    const kept = JSON.parse(from().getItem(name) ?? 'null') as { at: number; what: T } | null;
    return kept && Date.now() - kept.at < KEPT ? kept.what : undefined;
  } catch {
    return undefined;
  }
}
function write(name: string, what: unknown, to = all): void {
  try {
    if (what === undefined) to().removeItem(name);
    else to().setItem(name, JSON.stringify({ at: Date.now(), what }));
  } catch {
    // Full, or not allowed. Then a closed tab is somebody new.
  }
}

/** Clears away what nobody can come back to: every room has names of its own, and a tab that is closed takes none along. `few`: so many matches besides `mine` may stay. */
function tidy(mine: string, few: number): void {
  const shelf = localStorage as Storage & { names?(): string[] };
  const matches: [age: number, name: string][] = [];
  for (const name of shelf.names?.() ?? Object.keys(shelf)) {
    if (name === mine || !/^(match|own|keys) [A-Z]{5}( |$)/.test(name)) continue;
    // Not all of it is read for that: a match is long. A clock that was put back makes nothing young.
    const age = Math.abs(Date.now() - Number(/^\{"at":(\d+)/.exec(shelf.getItem(name) ?? '')?.[1] ?? 0));
    if (age >= KEPT) shelf.removeItem(name);
    else if (name.startsWith('match ')) matches.push([age, name]);
  }
  matches.sort(([a], [b]) => a - b);
  for (const [age, name] of matches.slice(few)) if (age > RUNNING) shelf.removeItem(name);
}

/** Somebody else may have written there, or an older version. Only words count, and lists of them. */
const word = (name: string, from = all) => { const what = read(name, from); return typeof what === 'string' ? what : undefined; };
const KEY = /^[A-Z]{16}$/;
const keysIn = (name: string) => { const what = read(name); return Array.isArray(what) ? what.filter((k): k is string => typeof k === 'string' && KEY.test(k)) : []; };
const ownKey = (name: string) => { const key = word(name, tab); return key && KEY.test(key) ? key : undefined; };

/** Takes the lock on a key for as long as this page lives. */
const held = new Set<string>();
async function take(key: string, wait: number, steal = false): Promise<boolean> {
  if (held.has(key)) return true;
  // Without locks nobody can tell a copied tab from a reloaded one, so only the tab's own memory counts.
  if (!navigator.locks) return wait > 0;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), wait);
  return new Promise((done) => {
    navigator.locks.request(`totem ${key}`, steal ? { steal } : wait ?{ signal: stop.signal } : { ifAvailable: true }, (lock) => {
      clearTimeout(timer);
      done(!!lock);
      if (!lock) return undefined;
      held.add(key);
      return new Promise<void>(() => undefined);
    }).catch(() => done(false));
  });
}

/** This tab's key for a room: its own from before, or that of a tab which is gone, or a new one. */
export async function claimKey(code: string): Promise<string> {
  const name = `keys ${code}`;
  const mine = ownKey(name);
  // The page before a reload may hold it a moment longer. A copied tab was not reloaded, so then it is surely mine.
  const again = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';
  let key = mine && (await take(mine, 1500, again && !held.has(mine))) ? mine : undefined;
  for (const old of keysIn(name)) if (!key && old !== mine && (await take(old, 0))) key = old;
  return key ? note(code, key) : newKey(code);
}

/** This browser has been in that room before. */
export const knowsRoom = (code: string) => !!ownKey(`keys ${code}`) || !!keysIn(`keys ${code}`).length;

function note(code: string, key: string): string {
  const name = `keys ${code}`;
  write(name, key, tab);
  write(name, [key, ...keysIn(name).filter((k) => k !== key)].slice(0, 8));
  return key;
}

/** Another one for each room: the host of one must not get into my place in the next. */
export function newKey(code: string): string {
  const key = fresh();
  if (typeof navigator !== 'undefined') void take(key, 0);
  return note(code, key);
}

// --- The room a host made, and the match in it. Only the tab with that key gets them. ---

const ROOM = 'room';
let tidied = '';
export function keepMatch(code: string, key: string, match: string | undefined): void {
  const name = `match ${code} ${key}`;
  if (match === undefined) return write(name, match);
  const shelf = localStorage as Storage & { save?(name: string, what: string): boolean };
  const save = () => {
    const what = JSON.stringify({ at: Date.now(), what: match });
    try {
      return shelf.save ? shelf.save(name, what) : (shelf.setItem(name, what), true);
    } catch {
      return false;
    }
  };
  try {
    // Once for each room is enough: in the same one a match takes the place of the last.
    if (tidied !== name) tidy(name, FEW);
    tidied = name;
    if (save()) return;
    tidy(name, 0);
    save();
  } catch {
    // Not allowed.
  }
}
export const keptMatch = (code: string, key: string) => word(`match ${code} ${key}`);
/** Written down so long ago that a friend may run the match by now. */
export function longAgo(code: string, key: string): boolean {
  try {
    return Date.now() - JSON.parse(localStorage.getItem(`match ${code} ${key}`) ?? '{}').at > 12000;
  } catch {
    return false;
  }
}

/** proof.ts keeps the room's own key pair in this tab. A closed tab takes it along, so it goes to the browser too. */
export function keepRoom(code: string, key: string): void {
  try {
    const own = sessionStorage.getItem(ROOM);
    if (own && JSON.parse(own).code === code) write(`own ${code} ${key}`, own);
  } catch {
    // Then the room ends with the tab.
  }
}
/** The room's own key pair as proof.ts keeps it. It only ever leaves this browser sealed, or for the next host. */
export function roomSecret(code: string): string | undefined {
  try {
    const own = sessionStorage.getItem(ROOM);
    return own && JSON.parse(own).code === code ? own : undefined;
  } catch {
    return undefined;
  }
}
export function setRoomSecret(own: string | undefined): void {
  try {
    if (own) sessionStorage.setItem(ROOM, own);
  } catch {
    // Then this browser cannot prove anything, and the others go on alone.
  }
}

/** Did this tab, or the one it stands in for, make the room? Then the key pair is back where proof.ts looks for it. */
export function isHost(code: string, key: string): boolean {
  const own = word(`own ${code} ${key}`);
  try {
    if (own) sessionStorage.setItem(ROOM, own);
    return !!own;
  } catch {
    return false;
  }
}
/** The room is closed, or somebody else's now. */
export function forgetRoom(code: string, key: string): void {
  write(`own ${code} ${key}`, undefined);
  keepMatch(code, key, undefined);
}

// --- Where to go back to ---------------------------------------------------------------------------

/** The room this browser was last playing in, for the button on the menu. */
export const remember = (code: string | undefined) => write('last room', code);
export const lastRoom = () => { const code = word('last room'); return code && /^[A-Z]{5}$/.test(code) ? code : undefined; };
