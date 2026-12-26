/** Play: the games that are open now, one tap each, and one of your own. Who is in the list comes from strangers' browsers (net/open.ts). */
import './games.css';
import { cleanCode } from './net/lobby';
import { watchRooms, type OpenRoom } from './net/open';
import { nth, plain } from './safe';
import { facePicture, fit } from './screens';

const $ = (id: string) => document.getElementById(id)!;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', textContent = ''): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { className, textContent });

/** More than anybody reads, and nobody can fill the page. */
const MOST = 40;
/** Whoever joins hears so soon that nobody answers. */
export const NO_ANSWER = 15000;

const whole = (v: unknown, most: number) => Math.max(0, Math.min(most, Math.trunc(Number(v)) || 0));

/** Only what can be shown and joined. The code of every game once. */
export function readable(rooms: unknown): OpenRoom[] {
  const found = new Map<string, OpenRoom>();
  for (const r of Array.isArray(rooms) ? rooms : []) {
    if (found.size >= MOST) break;
    if (!r || typeof r.code !== 'string' || r.code.length !== 5) continue;
    const code = cleanCode(r.code), most = whole(r.most, 8), people = whole(r.people, 8);
    if (code.length !== 5 || found.has(code) || !people || !most) continue;
    found.set(code, { code, host: plain(r.host, 14) || 'Tourist', look: nth(r.look, 8), people, most, playing: r.playing === true });
  }
  return [...found.values()];
}
const full = (r: OpenRoom) => r.people >= r.most;
const rank = (r: OpenRoom) => (full(r) ? 2 : r.playing ? 1 : 0);

export class Games {
  private stop?: () => void;
  private rows = new Map<string, { row: HTMLLIElement; says: string }>();

  constructor(private join: (code: string, host: string) => void) {}

  /** The page is on the screen, or no longer. `why` is what went wrong with the last one. */
  open(why = ''): void {
    this.close();
    this.rows.clear();
    $('rooms').replaceChildren();
    // This screen already offers Host a game. Play is on the previous one.
    why = why.replace(' Press Play to open your own.', '');
    let heard = false;
    const status = () => {
      const offline = navigator.onLine === false;
      const looking = !offline && !heard && !why;
      const words = offline ? 'You’re offline' : why || (looking ? 'Looking for games' : this.rows.size ? '' : 'No games listed yet');
      const hint = offline ? 'Reconnect or go back for Practice.' : '';
      // Repeat replies should not keep announcing the same message.
      if ($('none').textContent !== words) $('none').textContent = words;
      if ($('roomHint').textContent !== hint) $('roomHint').textContent = hint;
      $('none').classList.toggle('busy', looking);
    };
    status();
    window.addEventListener('offline', status);
    window.addEventListener('online', status);
    const stop = watchRooms((rooms) => {
      heard = true;
      this.fill(readable(rooms));
      status();
    });
    this.stop = () => {
      window.removeEventListener('offline', status);
      window.removeEventListener('online', status);
      stop();
    };
  }

  close(): void {
    this.stop?.();
    this.stop = undefined;
  }

  /** Nothing moves under a finger: who is there keeps the place, new ones come below. */
  private fill(list: OpenRoom[]): void {
    const here = new Set(list.map((r) => r.code));
    for (const [code, { row }] of this.rows) if (!here.has(code)) { row.remove(); this.rows.delete(code); }
    if (!this.rows.size) list = [...list].sort((a, b) => rank(a) - rank(b));
    for (const r of list) {
      const says = JSON.stringify(r), was = this.rows.get(r.code);
      if (was?.says === says) continue;
      const row = was?.row ?? make('li');
      const button = (row.firstElementChild as HTMLButtonElement | null) ?? Object.assign(make('button'), { type: 'button' });
      button.className = r.playing ? 'game on' : 'game';
      button.disabled = full(r);
      const name = make('b', '', r.host), much = make('span', '', `${r.people} of ${r.most}`);
      name.style.setProperty('--fit', fit(r.host, 11));
      much.append(make('small', '', full(r) ? 'full' : r.playing ? 'playing' : 'waiting'));
      button.replaceChildren(facePicture(r.look), name, much);
      button.onclick = () => this.join(r.code, r.host);
      if (!was) { row.append(button); $('rooms').append(row); }
      this.rows.set(r.code, { row, says });
    }
  }
}
