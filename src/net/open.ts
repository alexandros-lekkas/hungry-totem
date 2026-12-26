/**
 * The list of open rooms behind Play. Whoever hosts says so (`showRoom`), whoever looks for a game sees them (`watchRooms`).
 * deploy/rooms.js keeps the list. Without it, offline or over its limits, there is no list, and codes and links work as ever.
 */
import { cleanLook } from '../safe';
import { decent } from './names';
import { BUILD } from './newpage';
import { prove } from './proof';

export interface OpenRoom { code: string; host: string; look: number; people: number; most: number; playing: boolean }

const PLACE = '/rooms';
const BEAT = 30_000;
/** Changes that come together are said once. */
const PAUSE = 1500;
const SLOW_AFTER = 120_000;
const SLOW = 15;
const LONGEST = 600;
const SHOWN = 50;
/** A list that could not be renewed for so long is no longer true. */
const STALE = 20_000;

// --- For whoever looks for a game -------------------------------------------------------------------------

const count = (v: unknown, most: number): number => Math.min(most, Math.max(1, Math.trunc(Number(v)) || 1));
/** The server is not trusted more than anybody else. */
export function cleanRooms(from: unknown, mine = wanted?.code): OpenRoom[] {
  const seen = new Set(mine ? [mine] : []);
  return (Array.isArray(from) ? from.slice(0, 200) : []).flatMap((r: Partial<OpenRoom> | null): OpenRoom[] => {
    const code = r?.code;
    if (!r || typeof code !== 'string' || !/^[A-HJ-NP-Z]{5}$/.test(code) || seen.has(code)) return [];
    seen.add(code);
    const most = count(r.most, 8), people = count(r.people, 8);
    return people >= most ? [] : [{ code, host: decent(r.host) || 'Tourist', look: cleanLook(r.look), people, most, playing: r.playing === true }];
  }).slice(0, SHOWN);
}

/** Call it when the list comes on screen, and what it returns when it goes. While the page is hidden nobody is asked. */
export function watchRooms(on: (rooms: OpenRoom[]) => void): () => void {
  const since = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined, over = false, asking = false, due = 0, heard = 0, failed = 0;
  const ask = async () => {
    clearTimeout(timer);
    if (over || asking || document.hidden) return;
    if (Date.now() < due) return void (timer = setTimeout(ask, due - Date.now()));
    asking = true;
    let wait: number;
    try {
      const answer = await fetch(`${PLACE}?v=${encodeURIComponent(BUILD)}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!answer.ok) throw new Error(String(answer.status));
      const said = await answer.json() as { rooms?: unknown; wait?: unknown };
      if (!Array.isArray(said?.rooms)) throw new Error('no list');
      failed = 0;
      heard = Date.now();
      wait = Math.max(Date.now() - since > SLOW_AFTER ? SLOW : 3, Math.min(LONGEST, Number(said.wait) || 5));
      if (!over) on(cleanRooms(said.rooms));
    } catch {
      wait = Math.min(LONGEST, 5 * 2 ** failed++);
      if (!over && Date.now() - heard > STALE) on([]);
    }
    asking = false;
    due = Date.now() + wait * 1000;
    if (!over && !document.hidden) timer = setTimeout(ask, wait * 1000);
  };
  const seen = () => void ask();
  document.addEventListener('visibilitychange', seen);
  void ask();
  return () => {
    over = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', seen);
  };
}

// --- For whoever hosts ------------------------------------------------------------------------------------

/** Rooms of our own tests are for nobody else, unless a test is about the list: ?test&open. */
const testing = () => { const asked = new URLSearchParams(location.search); return asked.has('test') && !asked.has('open'); };

/** The room as the lobby last said it, and the one the list knows from me. */
let wanted: OpenRoom | undefined;
let listed: { code: string; bye: string } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let round = 0;
let number = 0;
let failures = 0;

/** What is sent. Signed with the room's own key, and for this site only: a word for staging is worth nothing elsewhere. */
async function signed(code: string, word: object): Promise<string | undefined> {
  const text = JSON.stringify(word);
  const proof = await prove(code, `list ${location.hostname} ${text}`);
  return proof && JSON.stringify({ text, ...proof });
}
async function say(mine: number, again = false): Promise<void> {
  const room = wanted;
  if (!room || mine !== round) return;
  const { code, host, look, people, playing } = room;
  number = Math.max(Date.now(), number + 2);
  let wait = BEAT;
  try {
    // A page that closes has no time left to sign, so its goodbye is ready beforehand.
    const [word, bye] = await Promise.all([signed(code, { code, n: number, host: decent(host), look: cleanLook(look), people, playing, build: BUILD }), signed(code, { code, n: number + 1, gone: true })]);
    // The room's key is not here: nobody would believe me.
    if (!word || !bye || mine !== round) return;
    listed = { code, bye };
    const { status, last } = await fetch(PLACE, { method: 'POST', body: word, headers: { 'content-type': 'text/plain' }, signal: AbortSignal.timeout(8000) })
      .then(async (r) => ({ status: r.status, last: r.status === 409 ? Number((await r.json() as { last?: unknown }).last) : 0 }));
    if (mine !== round) return;
    // Whoever hosted before me has a clock that is ahead of mine.
    if (Number.isSafeInteger(last) && last > 0 && !again) {
      number = last;
      return await say(mine, true);
    }
    failures = status === 204 ? 0 : failures + 1;
  } catch {
    failures++;
  }
  if (failures) wait = Math.min(LONGEST * 1000, BEAT * 2 ** (failures - 1));
  if (mine === round) timer = setTimeout(() => void say(mine), wait);
}
function goodbye(): void {
  if (listed) try { navigator.sendBeacon(PLACE, listed.bye); } catch { /* It goes by itself soon. */ }
  listed = undefined;
}

/** My room as strangers may see it, at every change. Nothing when there is none, or nobody new may come in. A full one is not shown either. */
export function showRoom(room: OpenRoom | undefined): void {
  const next = room && room.people < room.most && !testing() ? { ...room } : undefined;
  if (JSON.stringify(next) === JSON.stringify(wanted)) return;
  if (listed?.code !== next?.code) goodbye();
  if (wanted?.code !== next?.code) failures = 0;
  wanted = next;
  clearTimeout(timer);
  const mine = ++round;
  if (wanted) timer = setTimeout(() => void say(mine), PAUSE);
}
