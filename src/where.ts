/**
 * Which picture somebody has before them, for the log (public/playlog.js asks once a second and writes when it is another one): so we
 * learn where people give up. Only about the one who sits here. No name, no room code, and of a room only how many are in it.
 */
export interface Sight {
  loading: boolean;
  /** The words before a match alone, until a key is pressed. */
  reading: boolean;
  playing: boolean;
  finished: boolean;
  settings: boolean;
  news: boolean;
  pause: boolean;
  /** The match stands still for somebody else. */
  awaited: boolean;
  /** The film after the match, before the results. */
  show: boolean;
  lesson?: string;
  mine?: { role: string; status: string };
  /** The menu's own picture. */
  menu: 'home' | 'games' | 'join' | 'solo' | 'lobby';
  /** Came by a link and is asked for a name. */
  invited: boolean;
  room?: { people: number; found: boolean; started: boolean };
}
export interface Where { what: string; people?: number }
const MENU = { home: 'home', games: 'games', join: 'code', solo: 'alone', lobby: 'finding' };

export function whereIs(s: Sight): Where {
  if (s.reading) return { what: 'reading' };
  if (s.loading) return { what: 'loading' };
  if (s.settings) return { what: 'settings' };
  if (s.news) return { what: 'news' };
  if (s.playing) {
    if (s.finished) return { what: s.show ? 'show' : 'results' };
    if (s.awaited) return { what: 'waiting' };
    if (s.pause) return { what: 'pause' };
    if (s.lesson) return { what: `lesson ${s.lesson}` };
    const { role, status } = s.mine ?? { role: '', status: 'up' };
    return { what: role === 'killer' ? 'hunting' : status };
  }
  if (s.menu !== 'lobby') return { what: s.menu === 'home' && s.invited ? 'invited' : MENU[s.menu] };
  if (!s.room?.found) return { what: MENU.lobby };
  // A match is on and they are not in it.
  return { what: s.room.started ? 'next one' : 'room', people: s.room.people };
}
