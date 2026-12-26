/**
 * Finding friends. Whoever makes the room runs the match. There is no game server.
 */
import { EMOTES, EMOTE_PAUSE } from '../sim/emotes';
import { MAX_PLAYERS, type Game, type Seat } from '../sim/game';
import { Deck, card, inDeck, matchNight, nightOf } from '../deck';
import { booming, hanging, nextIsland } from '../nights';
import { LOCKED, lockOf } from '../sim/island';
import { GENTLE, cleanRules, islandFor, isPlain, nightIn, seatsFor, type Rules } from '../rules';
import { Turns } from '../sim/turns';
import type { Grudge } from '../sim/weight';
import { Rounds, isKillerLook } from '../sim/rounds';
import type { KillerLook } from '../sim/game';
import { BUILD } from './newpage';
import { wokeUp } from './stale';
import { connect, type Connect, type Link } from './link';
import { GuestSession, HostSession, type Session } from './session';
import { fits, isHonest, isIsland, type Info } from './wire';
import { isDuel } from './shapes';
import { DUEL_SIZE, duelOf, hunts, nextRound, type Duel } from '../sim/duel';
import { engine, physicsHere } from '../sim/physics';
import type { Shared } from './wire';
import { stands } from '../sim/island';
import { guessGame, loadGame, type Saved } from '../sim/save';
import { newKey, roomSecret, setRoomSecret } from './keep';
import { cleanLook, plain } from '../safe';
import { Parts, cut, type Part } from './parts';
import { base64, cleanShare, freshKey, join, needed, seal, split, squeeze, unbase64, unseal, unsqueeze, type Share } from './heir';

/** Picked as the killer: a computer player, whichever. */
export const COMPUTER = -1;

export interface Member {
  name: string;
  look: number;
  /** New here: so many matches must still be plain ones. */
  fresh?: number;
  /** So many matches must still be without powder kegs. */
  quiet?: number;
}

type FromHost =
  /** `who` goes with members: their peer ('' is the host) and their place in the match, or -1. */
  /** `isle`: the island of the next match, never its seed, so that it can be built while people wait. */
  /** `faces`: which killer each member has been this evening. */
  /** `rules`: what the host changed about the matches of this room, and only when something is (rules.ts). Never whom they picked. */
  /** `away`: places whose people are gone for now. `pause`: nobody moves until those named are back. */
  | { t: 'lobby'; members: Member[]; playing: boolean; who?: [peer: string, seat: number][]; you?: number; away?: number[]; pause?: string; term?: number; isle?: [map: number, size: number]; faces?: (KillerLook | 0)[]; rules?: Rules }
  /** My share of the key to the sealed match, and who takes over when I am gone, first come first. */
  | { t: 'heir'; id: string; need: number; share: Share; heirs: string[] }
  | { t: 'sealed'; id: string } & Part
  /** The host leaves, and the match is yours from now on. */
  | { t: 'yours' } & Part
  /** Somebody waves in the room or on the results: which member, and what. */
  | { t: 'emote'; who: number; emote: number }
  | { t: 'start'; match: number; seat: number; info: Info }
  | { t: 'info'; match: number; info: Info }
  /** full: no room. old: not the same version of the game. bye: the host closed the room on purpose. twin: another tab has your key, as a copy of a tab does. */
  | { t: 'full' | 'twin' }
  | { t: 'old'; playing?: boolean; build?: string }
  /** `heir`: one of the others goes on hosting. */
  | { t: 'bye'; heir?: boolean }
  /** Only the room changes hands, with whose turn it is and which nights it has had. Nobody waiting outside a match gets the match or its secrets. */
  | { t: 'room'; room?: string; turns?: string; rounds?: string; deck?: string };
/** `key` is how someone who reloads gets their own place back. */
type FromGuest =
  /** `rest`: left the match and sits in the menu, but wants to hear whether it still runs. */
  | { t: 'hello'; build: string; key: string; member: Member; rest?: boolean }
  | { t: 'emote'; emote: number }
  /** Another name or other clothes. */
  | { t: 'member'; member: Member }
  /** I press Leave: nobody has to keep my place. A page that only goes says nothing. */
  | { t: 'bye' }
  /** I have seen how this match ended, with whoever ran it before. */
  | { t: 'seen'; match: number }
  /** To a host nobody heard for a while: somebody else runs the match now. */
  | { t: 'newer'; term: number; match?: number; guests?: number; dice?: number };
/** Among guests, once the host is gone: a piece of the key, for whoever is to run the match. */
type FromFriend = { t: 'share'; id: string; share: Share };

/** All a room needs to go on where it was. It holds every secret, so it stays with whoever hosts. */
interface Pack {
  build: string;
  code: string;
  total: number;
  /** For older pages, which began a room with a lesson otherwise. */
  taught: boolean;
  turns: string;
  /** The evening so far (rounds.ts). */
  rounds?: string;
  /** What nights this room has had. */
  deck?: string;
  /** How many matches are still to be plain for each guest of this one, by their key. */
  learnt?: [string, Pick<Member, 'fresh' | 'quiet'>][];
  places: [key: string, seat: number][];
  late: string[];
  /** Those who were in it at that moment, and their names. */
  here: [key: string, name: string][];
  /** Everybody else whose place in the room is kept: whoever hosted, those who have just gone and those waiting for the next match. */
  held?: string[];
  /** Those of the match who pressed Leave. */
  left?: string[];
  match?: { id: number; game: Saved };
  /** How often the match has changed hands. */
  term: number;
  /** Whom the host sent away, and whether newcomers are still let in. */
  barred?: string[];
  shut?: boolean;
  /** The room's own key pair, so the next host can prove to be one. */
  room?: string;
  /** Everybody looks at the results. */
  over?: boolean;
  /** Who was let down in the match that is over. */
  owed?: string[];
  /** The duel that is on, and its island. */
  duel?: Duel;
  ground?: number;
  /** And by whom. */
  grudges?: Wrong[];
}
/** Who was let down, by whom and how. By key, and a computer player by name: they are called the same every time. */
type Wrong = [to: string, by: string, what: Grudge['what']];
const botKey = (name: string) => `bot ${name}`;
/** The last host's word for it, read like any stranger's. */
export const cleanWrongs = (rows: unknown): Wrong[] => (Array.isArray(rows) ? rows : [])
  .filter((r): r is Wrong => Array.isArray(r) && r.length === 3 && r.every((x) => typeof x === 'string') && (r[2] === 'told' || r[2] === 'left')).slice(0, MAX_PLAYERS);

export interface LobbyEvents {
  /** `called`: a guest has a place in the match that is on, and is about to be in it. */
  members(list: Member[], playing: boolean, called?: boolean): void;
  start(session: Session): void;
  /** The next match will be on this island. */
  ahead?(map: number, size: number): void;
  /** The host has begun, and this island is not there yet. Resolves when it is. */
  raise?(world: Shared, me: number): Promise<unknown>;
  /** `who` in the list of members did something, `seat` in the match that is over. */
  emote?(who: number, seat: number, emote: number): void;
  /** The duel is off, because this one has gone. Back to the room. */
  off?(who: string): void;
  closed(reason: string): void;
  /** No relay answers, so nobody can find anybody yet. Or one does again. */
  cut?(off: boolean): void;
  /** Nobody has answered for a good while. I go on looking. */
  slow?(): void;
  /** Somebody is there, and no line to them comes about. Or it has by now. */
  stuck?(yes: boolean): void;
  /** The host's connection dropped. They may come back. */
  waiting?(): void;
  /** For whoever hosts: what `resume` takes after a reload. Nothing when there is no match to go back to. */
  keep?(pack: string | undefined): void;
  /** The room is mine to host now, or somebody else's. */
  moved?(hosting: boolean): void;
  /** Somebody here has another version of the game. For a guest that is the host, who may be in a match, and it is said `again` until one of the two has a new page. */
  other?(playing: boolean, again: boolean, build?: string): void;
}

const FIND_TIME = 30000;
/** The host may still be in another app, where they sent the link from: their page stands still for so long. After FIND_TIME I say so, and look on. */
const PATIENCE = 180000;
const SEEK_AGAIN = 8000;
const RETURN_TIME = 25000;
/** A host sends the link from another app, or locks the phone for a moment. Whoever has had enough can leave. */
const ROOM_TIME = 180000;
/** On the results nobody loses anything by waiting, and a friend may be about to go on. */
const STAY_TIME = 600000;
/** Whoever was given the room when the host left takes it within this time, or the next one does. */
const TAKE_TIME = 5000;
/** With the host gone this long, a guest goes on without them, alone. */
const ALONE_AFTER = 15000;
/** How long a new line to the host may take before I go on without them. */
const FIND_AGAIN = 6000;
/** A guest whose turn it is to host and who does not come up within this is passed over. */
const HEIR_TIME = 8000;
/** An old host looks this long for a new one before going on. */
const LOOK_TIME = 8000;
/** Friends are here and none of them hosts: then nobody does. */
const LOOK_SHORT = 3000;
const SEALS = 3;
/** How often whoever hosts writes the match down. */
const KEEP_EVERY = 2000;
/** And gives it, sealed, to a few guests: every second time. */
const SEAL_EVERY = 3500;
/** A big match goes less often, so that each of them gets no more characters than this in a millisecond. */
const SEAL_RATE = 8;
/** Its parts go one after the other, or the picture of all the others would wait behind them. */
const PART_EVERY = 150;
/** A host who is back waits this long at most for the others. */
const GATHER = 7000;
/** The same while everybody still reads who they are: nobody loses anything by it, and without their friends a match would begin at once. */
const GATHER_READING = 20000;
/** So long nobody else gets the place of somebody who has just gone: a slow phone loads the page, looks for the room and connects. */
const HOLD = 60000;
/** So long without a word of a match counts as its end. */
const READ_MOST = 60000;
/** But only of somebody who was here this long. Looking in under one name after the other must not fill the room. */
const SETTLED = 10000;
/** A duel stands still for so long at most while one of the two is away. */
const DUEL_WAIT = 60000;
/** Whoever is back finds their feet first. */
const DUEL_READY = 3000;
/** Between the two rounds: to see how the first went. */
const DUEL_REST = 9000;
/** The film of the boat that leaves comes before the board (finale.ts), and takes this much longer. */
const DUEL_FILM = 4000;
const WHY = {
  lost: 'Could not reach that room. Check the code, or both reload the page.',
  blocked: 'Your networks do not let you connect. Try the same Wi-Fi, or one phone\'s hotspot.',
  offline: 'Could not get online. Check your connection.',
  full: 'That room is full. Press Play to open your own.',
  old: 'You and your friend have different versions. Both reload the page.',
  left: 'The host left, so the room closed. Press Play to open your own.',
};
/** For the log: which of these it was, in one word. */
export const whyOf = (reason: string): string => Object.entries(WHY).find(([, text]) => text === reason)?.[0] ?? 'other';

/** Cannot be worked out from what it gave before. */
const chance = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
export { codeReady, newCode } from './proof';
export const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);

const cleanEmote = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 && (n as number) <= EMOTES.length ? (n as number) : 0);
const cleanMember = (m: unknown): Member => {
  const raw = (m && typeof m === 'object' ? m : {}) as Partial<Member>;
  const left = (key: 'fresh' | 'quiet') => (Number(raw[key]) > 0 ? { [key]: Math.min(2, Math.trunc(Number(raw[key]))) } : {});
  return { name: plain(raw.name, 14) || 'Tourist', look: cleanLook(raw.look), ...left('fresh'), ...left('quiet') };
};
/** How many matches are still to be plain ones is counted here, and not by what they say. */
const changed = (old: Member, to: Member): Member => ({ ...old, name: to.name, look: to.look });
function lessNew(m: Member): void {
  if (m.fresh) m.fresh--;
  if (m.quiet) m.quiet--;
}
const alike = (a: Member, b: Member) => a.name === b.name && a.look === b.look;

/** Only words and numbers. Anything deeper may not even be turned into one. */
const flat = (m: unknown) => Object.fromEntries(Object.entries(m && typeof m === 'object' ? m : {}).filter(([, v]) => typeof v === 'string' || typeof v === 'number'));

const BOT_NAMES = ['Gary', 'Linda', 'Kevin', 'Brenda', 'Todd', 'Susan', 'Craig', 'Pam'];

export function fillWithBots(seats: Seat[], total: number): Seat[] {
  const names = BOT_NAMES.filter((n) => !seats.some((s) => s.name === n));
  const full = [...seats];
  while (full.length < Math.min(total, MAX_PLAYERS)) {
    // Nobody looks like somebody else, whatever clothes people picked.
    let look = 0;
    while (full.some((s) => cleanLook(s.look) === look)) look++;
    full.push({ name: names[full.length % names.length], bot: true, look });
  }
  return full;
}

function kept(name: string): string | null {
  try {
    return sessionStorage.getItem(name);
  } catch {
    return null;
  }
}

/** Hellos a second from one line, and people on it one after the other. A copied tab makes two or three. */
const HELLOS = 4;
const PEOPLE = 12;

/** Lets only so many messages through each second. */
class Limit {
  private second = 0;
  private count = 0;
  constructor(private most: number) {}
  ok(): boolean {
    const now = Math.floor(performance.now() / 1000);
    if (now !== this.second) this.count = 0;
    this.second = now;
    return ++this.count <= this.most;
  }
}

interface Guest {
  member: Member;
  key: string;
  /** Here since. */
  since: number;
}

export class Lobby {
  private link!: Link;
  /** Everybody the link reaches, guests among themselves too. */
  private near = new Set<string>();
  private seeker = 0;
  /** No relay answers yet. */
  private cutOff = false;
  private guests = new Map<string, Guest>();
  private limits = new Map<string, { told: Limit; tossed: Limit; hello: Limit; people: Set<string> }>();
  private host?: HostSession;
  /** Whose place in the match is whose, also while they are away. */
  private places = new Map<string, number>();
  /** Those who came during this match. */
  private late = new Set<string>();
  private turns: Turns;
  private rounds: Rounds;
  /** Between two matches: which killer each of `who` has been this evening, or 0. */
  faces: (KillerLook | 0)[] = [];

  /** For voice chat: which connection is which member, in the order of the list. */
  who: (Member & { peer: string; seat: number })[] = [];
  get room() { return this.link.room; }

  /** Who has proved to have made this room, and then who has also let me in. */
  private proved = '';
  private hostPeer = '';
  private opening?: { match: number; seat: number; info: Info };
  /** The first sight of a match whose island is still being built here. Whoever has it is in that match, also when the host goes meanwhile. */
  private first?: { bytes: Uint8Array; match: number; seat: number; info: Info };
  private raising = false;
  private guest?: GuestSession;
  /** My keys are counted on when somebody else becomes the host. From 0 again, late old ones would make every new one look older, and I would stand frozen. */
  private count = { seq: 0 };
  private blocked = false;
  private refused = 0;
  /** The host has answered, now or earlier. */
  private found = false;
  private timer = 0;
  private closed = false;

  /** `resume`: the pack from before a reload. With `hosting` the match goes on at once. Without, somebody else may run it by now: that is looked into first. */
  constructor(readonly code: string, public hosting: boolean, private self: Member, private on: LobbyEvents, private join: Connect = connect, private key = newKey(code), resume?: string, private resting = false) {
    this.self = { ...self, look: cleanLook(self.look) };
    this.turns = new Turns(kept(`turns ${code}`));
    this.rounds = new Rounds(kept(`rounds ${code}`));
    this.rules = this.shelved();
    this.deal(kept(`deck ${code}`));
    this.call();
    if (hosting) queueMicrotask(() => { if (this.closed || this.revive(resume)) return; if (!resume) this.on.keep?.(undefined); this.announce(); });
    else {
      if (resume) this.lookFirst(resume);
      else this.waitForRoom(FIND_TIME);
      this.watch();
    }
  }

  /** Goes and looks for the others. When nobody is found, once more from the start: after a few tries the relays are asked only once a minute. */
  private call(): void {
    this.link?.close();
    this.near.clear();
    this.hosts.clear();
    this.claims.clear();
    this.said.clear();
    this.called = performance.now();
    this.waited = 0;
    this.cutOff = false;
    let link: Link | undefined;
    const open = () => !this.closed && (!link || link === this.link);
    this.proved = '';
    link = this.link = this.join(this.code, this.hosting, {
      joined: (peer) => {
        if (!open()) return;
        this.near.add(peer);
        this.unstuck();
      },
      host: (peer) => {
        if (!open()) return;
        this.hosts.add(peer);
        if (this.hosting) return this.meet(peer);
        // A host who reloads can be back before the old line is seen to be dead. Or one comes back whose match somebody else runs now.
        // Which it is shows in the first list they send. Until then I stay where I am.
        if (this.hostPeer && peer !== this.hostPeer) this.rival = peer;
        else this.proved = peer;
        this.hello(peer);
      },
      left: (peer) => {
        if (!open()) return;
        this.near.delete(peer);
        this.hosts.delete(peer);
        this.limits.delete(peer);
        this.gone.set(peer, performance.now());
        this.sitting.delete(peer);
        if (peer === this.proved) {
          this.proved = '';
          // Gone to get the new page, I hope.
          if (this.differs && !this.playing) {
            // On a slow phone that takes far longer than a reload, and it is no reason to send me home.
            this.waitForRoom(ROOM_TIME, WHY.left);
            this.on.waiting?.();
            // Their new page finds me by itself. Coming in anew just then would cut that short.
            clearTimeout(this.seeker);
            this.seeker = setTimeout(() => this.seekAgain(), SEEK_AGAIN) as unknown as number;
          }
        }
        if (peer === this.rival) this.rival = '';
        this.claims.delete(peer);
        this.said.delete(peer);
        if (this.hosting) this.lose(peer);
        else if (peer === this.hostPeer) {
          this.lostHost();
          const [other] = this.hosts;
          if (other) this.hello(this.proved = other);
        }
      },
      told: (peer, message) => {
        // Not even a late word from somebody who has left: they would sit here for ever.
        if (!open() || !this.near.has(peer) || !message || typeof message !== 'object') return;
        if (!this.hosting) {
          // Two came at once, and the first to let me in has me.
          if (!this.hostPeer && this.hosts.has(peer) && (message as FromHost).t === 'lobby') this.proved = peer;
          if (peer === this.proved) return this.fromHost(peer, message as FromHost);
          if (!this.limit(peer).told.ok()) return;
          return peer === this.rival ? this.fromRival(peer, message as FromHost) : this.fromFriend(peer, message as FromFriend);
        }
        if (this.limit(peer).told.ok()) this.fromGuest(peer, message as FromGuest);
      },
      tossed: (peer, message) => {
        if (!open()) return;
        if (!this.hosting) return peer === this.hostPeer ? this.snapshot(message) : undefined;
        if (this.limit(peer).tossed.ok()) this.host?.receive(peer, message);
      },
      failed: (why) => open() && this.failed(why),
      stuck: () => {
        // A friend who cannot reach another friend can still play, only not talk with them.
        if (!open() || this.hostPeer || (!this.hosting && this.found)) return;
        this.walled = true;
        this.on.stuck?.(true);
        clearTimeout(this.wall);
        // The friend tries again and again. When they have given up, so do these words.
        this.wall = setTimeout(() => this.unstuck(), 40000) as unknown as number;
      },
      back: () => {
        if (!open() || !this.cutOff) return;
        this.cutOff = false;
        this.on.cut?.(false);
        // Only now can anybody be found.
        this.patient = false;
        if (!this.hosting && !this.found) this.giveUpAfter(FIND_TIME);
      },
    });
    clearTimeout(this.seeker);
    if (!this.hosting) this.seeker = setTimeout(() => this.seekAgain(), SEEK_AGAIN) as unknown as number;
  }

  /** Somebody was there, and no line to them came about. */
  private walled = false;
  private wall = 0;
  private unstuck(): void {
    if (!this.walled || this.closed) return;
    clearTimeout(this.wall);
    this.walled = false;
    this.on.stuck?.(false);
  }

  private waited = 0;
  private stretched = false;
  private patient = false;
  /** Somebody is on the line, or nearly. */
  private get reaching(): boolean {
    return this.near.size > 0 || !!this.link.making?.();
  }

  private seekAgain(): void {
    if (this.closed) return;
    // Found, and still not let in: a word may have been lost, or the last one who proved to host has given the room back since.
    if (this.found && !this.hostPeer) for (const peer of this.near) this.hosts.has(peer) ? this.hello(peer) : this.link.ask?.(peer);
    // Nobody can have answered before a relay was open for a while.
    const up = this.found ? undefined : this.link.up?.();
    if (up !== undefined && up < SEEK_AGAIN - 500) return void (this.seeker = setTimeout(() => this.seekAgain(), up ? SEEK_AGAIN - up : 1000) as unknown as number);
    // Reaching the other guests is no use while the host was missed. Once found, stay: friends talk while they wait for a host to return.
    // A slow host may take longer than this to answer a line that is already up.
    const nearly = !this.found && this.waited < 2 && this.reaching;
    if (nearly) this.waited++;
    // Going on alone, I look for them for as long as it takes, whoever else is here.
    if (!nearly && (!this.near.size || !this.found || this.alone)) this.call();
    else this.seeker = setTimeout(() => this.seekAgain(), SEEK_AGAIN) as unknown as number;
  }

  private limit(peer: string) {
    let limit = this.limits.get(peer);
    if (!limit) this.limits.set(peer, (limit = { told: new Limit(30), tossed: new Limit(150), hello: new Limit(HELLOS), people: new Set() }));
    return limit;
  }

  private tell(peer: string, message: FromHost | FromGuest | FromFriend): void {
    this.link.tell(peer, message);
  }

  private failed(why: 'relays' | 'peer'): void {
    // In a match nobody is sent away: it stands still, or goes on alone, and the line is tried again.
    if (this.hostPeer || this.guests.size || this.host || this.guest || this.first || this.alone) return;
    // My own room stays, however long it takes. I may be in another app, sending the link.
    // And somebody who looks for a friend waits too: beginning anew would throw away a line that is almost up.
    if (why === 'relays') {
      if (!this.hosting && this.found && !this.looking) return;
      this.cutOff = true;
      return this.on.cut?.(true);
    }
    if (this.hosting || this.found || this.blocked) return;
    // It may only have been another guest, or bad luck. Try once more before blaming anybody's network.
    if (++this.refused === 1) return this.call();
    this.blocked = true;
    this.giveUpAfter(8000);
  }

  /** A former host still has the room proof in this tab. Try the relays again before using it. */
  private waitForRoom(ms: number, why?: string): void {
    this.giveUpAfter(ms, why);
    if (this.resting || !roomSecret(this.code)) return;
    clearTimeout(this.successor);
    this.successor = setTimeout(() => {
      if (this.closed || this.hosting || this.hostPeer || this.proved || this.playing || this.first || this.sawEnd || !roomSecret(this.code)) return;
      this.become(undefined, 0);
    }, ALONE_AFTER) as unknown as number;
  }

  private giveUpAfter(ms: number, why?: string): void {
    clearTimeout(this.timer);
    this.timer = globalThis.setTimeout(() => {
      if (!this.found && !this.stretched && !this.closed && this.reaching) {
        this.stretched = true;
        return this.giveUpAfter(15000, why);
      }
      if (this.on.slow && !this.found && !this.patient && !this.closed && !this.cutOff && !this.blocked) {
        this.patient = true;
        this.on.slow();
        return this.giveUpAfter(PATIENCE, why);
      }
      if (!this.hostPeer) this.close(why ?? (this.cutOff ? WHY.offline : this.blocked || this.walled ? WHY.blocked : WHY.lost));
    }, ms) as unknown as number;
  }

  // --- Hosting ---------------------------------------------------------------------

  private fromGuest(peer: string, message: FromGuest): void {
    if (message.t === 'member') {
      const guest = this.guests.get(peer);
      return guest && this.wear(guest, cleanMember(message.member)) ? this.announce() : undefined;
    }
    if (message.t === 'emote') return this.guests.has(peer) ? this.pass([...this.guests.keys()].indexOf(peer) + 1, message.emote) : undefined;
    if (message.t === 'seen') {
      const guest = this.guests.get(peer);
      if (guest && message.match === this.host?.match) this.readBy.add(guest.key);
      return;
    }
    // Only their own place, the one of this line. An older host does not know the word and keeps it.
    if (message.t === 'bye') {
      const guest = this.guests.get(peer);
      if (!guest) return;
      const foe = !!this.duel && this.places.has(guest.key);
      this.lose(peer);
      if (this.places.has(guest.key)) this.left.add(guest.key);
      this.free(guest.key);
      return foe ? this.callOff(guest.member.name) : undefined;
    }
    // Whoever says so is with somebody else. When that was the last one here, it is worth a look.
    if (message.t === 'newer' && typeof message.dice === 'number') {
      this.claims.set(peer, message);
      // They proved to be a host while I was none yet, so I have not said how things stand with me.
      return this.hosts.has(peer) && !this.said.has(peer) ? this.meet(peer) : this.settle(peer);
    }
    if (message.t === 'newer') {
      if (!this.guests.has(peer)) return;
      this.lose(peer);
      // It may be a lie, so not again and again.
      if (this.guests.size || (this.termOf(message.term) ?? 0) <= this.term || performance.now() - this.aside < 60000) return;
      this.aside = performance.now();
      return this.stepAside(true);
    }
    // Each one is told to everybody, and may put a new person into the match.
    if (message.t !== 'hello' || !this.limit(peer).hello.ok()) return;
    if (message.build !== BUILD) {
      this.on.other?.(false, false);
      return this.tell(peer, { t: 'old', playing: !!this.host, ...(this.host && { build: BUILD }) });
    }
    // Who read the results with me is settled before anybody comes back: they may still be playing with somebody else.
    this.noteEnd();
    const member = cleanMember(flat(message.member));
    const key = plain(message.key, 32) || peer;
    if (this.barred.has(key) || (this.shut && !this.welcome.has(key))) return this.tell(peer, { t: 'full' });
    const known = this.guests.get(peer);
    if (message.rest === true) {
      // Not a word about who sits where: this could be anybody.
      if (this.sitting.size < 16) this.sitting.add(peer);
      if (known?.key === key) this.lose(peer);
      return this.tell(peer, { t: 'lobby', members: [], playing: !!this.host && this.host.world.phase !== 'over', term: this.term });
    }
    this.sitting.delete(peer);
    if (known?.key === key) {
      // They saw the line break and I did not. Nothing is new for the others, unless they changed meanwhile.
      this.announce(this.wear(known, member) ? undefined : peer);
      if (this.host) this.seatLate(peer, key, known.member.name);
      else if (this.reading) this.announce(peer);
      return;
    }
    // Somebody who waits at a full room asks again and again, with the same key.
    const { people } = this.limit(peer);
    if (!people.has(key) && people.size >= PEOPLE) return;
    people.add(key);
    // A new key on the same line is a new person. Their old body must not be left with nobody in it.
    if (known) {
      this.lose(peer);
      this.free(known.key);
    }
    // The same tab again, before the old connection was noticed to be gone.
    for (const [old, guest] of this.guests) {
      if (guest.key !== key) continue;
      this.tell(old, { t: 'twin' });
      this.lose(old);
    }
    // For anybody new, the places of those who are only away for a moment count as taken.
    if (!this.held.delete(key) && this.guests.size + this.expected.length >= MAX_PLAYERS - 1) return this.tell(peer, { t: 'full' });
    if (!this.came.has(key)) this.came.set(key, performance.now());
    if (this.guests.size >= MAX_PLAYERS - 1) return this.tell(peer, { t: 'full' });
    // A page that was opened anew does not know that it has had this match.
    this.guests.set(peer, { member: { ...member, ...this.learnt.get(key) }, key, since: performance.now() });
    this.welcome.add(key);
    this.announce();
    if (this.host) this.seatLate(peer, key, member.name);
    else if (this.reading) this.announce(peer);
  }

  /** False when nothing is new. Whoever plays keeps name and body until the next match. */
  private wear(guest: Guest, to: Member): boolean {
    if (alike(guest.member, to)) return false;
    guest.member = changed(guest.member, to);
    const seat = this.places.get(guest.key);
    if (seat !== undefined) this.host?.rename(seat, to.name);
    return true;
  }

  /** I am called something else now, or look different. */
  change(to: Member): void {
    const next = cleanMember(to);
    if (this.closed || alike(cleanMember(this.self), next)) return;
    this.self = changed(this.self, next);
    if (this.hosting) {
      this.host?.rename(this.host.me, next.name);
      return this.announce();
    }
    this.alone?.rename(this.alone.me, next.name);
    if (this.who[this.me]) Object.assign(this.who[this.me], { name: next.name, look: next.look });
    if (this.hostPeer) this.tell(this.hostPeer, { t: 'member', member: next });
  }

  /** Whoever pressed Leave in this match. Their body waits for them until a friend needs it. */
  private left = new Set<string>();
  /** Coming in during a match: back to your own place, or into a bot's. */
  private seatLate(peer: string, key: string, name: string): void {
    const host = this.host!;
    const old = this.places.get(key);
    let seat = old ?? -1;
    if (seat < 0) {
      const here = new Set([...this.guests.values()].map((g) => this.places.get(g.key) ?? -1));
      // First a body that somebody else came late for and left: coming again and again must not show one bot's role after the other.
      // But not while their place is kept: they may only be reloading the page, and the body tells its role.
      const { expected } = this;
      const gone = [...this.places].filter(([k, s]) => this.late.has(k) && !here.has(s));
      const waits = new Set(gone.filter(([k]) => expected.includes(k)).map(([, s]) => s));
      const again = new Set(gone.map(([, s]) => s).filter((s) => !waits.has(s)));
      const left = new Set([...this.places].filter(([k]) => this.left.has(k)).map(([, s]) => s));
      const only = (seats: Set<number>) => host.freeSeat(new Set(host.game.world.players.map((p) => p.id).filter((id) => !seats.has(id))), left);
      if (again.size) seat = only(again);
      // Meanwhile another one, but only while no more than one was left like this: who stays a while under one name after the other
      // would see one role each time. Then they wait. This is asked again every two seconds.
      if (seat < 0 && gone.length > 1 && only(waits) >= 0) return;
      // Never the place of someone who is only away: they may come back for it.
      if (seat < 0) seat = host.freeSeat(new Set(this.places.values()));
      // Unless they left on purpose and nothing else is free. The killer's too: to refuse it would tell whose it was.
      if (seat < 0 && !again.size && left.size) seat = only(left);
    }
    if (seat < 0 || !host.take(peer, seat, name, old === seat)) return;
    this.tell(peer, { t: 'start', match: host.match, seat, info: host.about });
    this.missing.delete(key);
    if (host.paused && !this.missing.size) this.goOn();
    this.left.delete(key);
    if (old === seat) {
      this.announce();
      // Somebody new may have waited for this. Who is back only for a moment must not keep them waiting for another minute.
      return this.seatWaiting();
    }
    for (const [other, taken] of this.places) if (taken === seat) {
      this.left.delete(other);
      this.places.delete(other);
      // Nobody is remembered for ever: the match would become too big to hand over.
      this.late.delete(other);
      this.learnt.delete(other);
    }
    this.places.set(key, seat);
    this.late.add(key);
    this.taste(peer);
    this.announce();
  }

  /** A body for everybody here who has none, if there is one. */
  private seatWaiting(): void {
    if (this.running) for (const [peer, { key, member }] of [...this.guests]) if (!this.places.has(key)) this.seatLate(peer, key, member.name);
  }

  /** Until when a place is kept for whoever has just gone, by key. */
  private held = new Map<string, number>();
  /** Since when they have been here, a short while away included. Whoever I took over from another host is not in it, and was here. */
  private came = new Map<string, number>();
  private hold(key: string): void {
    if (key !== this.key && !this.barred.has(key)) this.held.set(key, performance.now() + HOLD);
  }
  private free(key: string): void {
    this.held.delete(key);
    this.came.delete(key);
  }
  private get expected(): string[] {
    for (const [key, until] of this.held) if (until < performance.now()) this.free(key);
    return [...this.held.keys()];
  }

  /** Whoever comes into a match late has had it too, once. */
  private taste(peer: string): void {
    const guest = this.guests.get(peer);
    if (!guest || this.host?.night || this.learnt.has(guest.key)) return;
    lessNew(guest.member);
    const { fresh, quiet } = guest.member;
    this.learnt.set(guest.key, { fresh, quiet });
  }

  /** Of the match I took over or came back to: whoever saw it end elsewhere, by key. */
  private readBy = new Set<string>();
  private tookOver = false;
  /** It has ended for as many as still play it, so it ends for all. Whoever is only away for a moment counts as playing. */
  private elsewhere(): void {
    const { host } = this;
    if (!host || !this.running || !this.tookOver || host.paused || !this.readBy.size) return;
    const people = [...new Set([...[...this.guests.values()].map((g) => g.key), ...this.expected])].filter((key) => this.places.has(key));
    const read = people.filter((key) => this.readBy.has(key)).length;
    if (read && read >= people.length - read + 1) host.endHere();
  }
  private noteEnd(): void {
    if (this.host?.world.phase === 'over') this.note(this.host.match, this.host.away);
  }
  private lose(peer: string): void {
    const gone = this.guests.get(peer);
    this.noteEnd();
    // The line broke before the end, and only now is it seen.
    if (gone && this.saw?.match === this.host?.match && this.host?.silent(peer)) this.saw?.seats.delete(this.places.get(gone.key) ?? -1);
    if (gone && performance.now() - (this.came.get(gone.key) ?? -SETTLED) >= SETTLED) this.hold(gone.key);
    else if (gone) this.free(gone.key);
    this.host?.drop(peer);
    // Whoever goes takes it along.
    if (gone && this.wish?.key === gone.key) this.wish = undefined;
    if (this.guests.delete(peer)) this.announce();
  }

  /** Tells everybody who is here, or only one of them. Whoever comes while I read the results may have missed the end: they hear of no place, and do not wait for a match that is over. */
  private announce(only?: string): void {
    if (this.closed) return;
    const members = [this.self, ...[...this.guests.values()].map((g) => g.member)];
    const playing = !!this.host || this.reading;
    this.away = this.host?.away ?? [];
    this.awaited = !this.host?.paused ? '' : this.duel ? this.foe : [...this.missing.values()].join(', ');
    const who: [string, number][] = [['', this.host?.me ?? -1], ...[...this.guests].map(([peer, { key }]): [string, number] => [peer, this.places.get(key) ?? -1])];
    this.who = members.map((m, i) => ({ ...m, peer: who[i][0], seat: who[i][1] }));
    this.faces = playing ? [] : this.rounds.faces(this.keys);
    if (!only) this.on.members(members, playing);
    // Somebody went, and instead of the balloon a night with a riddle comes: its house needs another island.
    if (this.hosting && this.riddle && this.isle < LOCKED) this.isle = this.islandNext(this.isle);
    const isle = !playing && this.plan ? this.ahead(this.plan) : undefined;
    if (isle && !only) this.on.ahead?.(...isle);
    for (const peer of only ? [only] : this.guests.keys()) this.tell(peer, { t: 'lobby', members, playing, who: (only && this.reading) || (!this.running && !this.places.has(this.guests.get(peer)!.key)) ? who.map(([p]) => [p, -1]) : who, you: who.findIndex(([p]) => p === peer), away: this.away, term: this.term, ...this.stop(peer), ...(isle && { isle }), ...(this.faces.some(Boolean) && { faces: this.faces }), ...(isPlain(this.rules) ? {} : { rules: this.rules }) });
    if (!only) for (const peer of this.sitting) this.tell(peer, { t: 'lobby', members: [], playing: !!this.host && this.host.world.phase !== 'over', term: this.term });
  }

  // --- Leaving and coming back (docs/hill-climb/rejoin.md) ---

  /** Places whose people are away for now. */
  away: number[] = [];
  /** Who everybody is waiting for, or nobody. While there is somebody the match stands still. */
  awaited = '';
  /** Whoever left the match and sits in the menu: they hear whether it still runs. */
  private sitting = new Set<string>();
  /** What one of them is told about a match that stands still. In a duel, whoever it waits for must not stand still too, or their keys would never come. */
  private stop(peer: string): { pause?: string } {
    const pause = !this.duel || !this.places.has(this.guests.get(peer)?.key ?? '') ? this.awaited : this.awaited && this.ready ? this.self.name : '';
    return pause ? { pause } : {};
  }
  /** After a reload of the host: who has not come back yet, by key. */
  private missing = new Map<string, string>();
  /** Keys of those the host sent away, and of all who were ever let in. */
  private barred = new Set<string>();
  private welcome = new Set<string>();
  /** Only those who were here before are let in. A key costs nothing, so keeping one person out means letting nobody new in. */
  shut = false;

  /** The host sends somebody away, by their place in the list of members. They hear that the room is full, and friends who reload still come back. */
  remove(who: number): void {
    const { peer = '' } = this.who[who] ?? {};
    const guest = this.guests.get(peer);
    if (!this.hosting || !guest) return;
    this.barred.add(guest.key);
    this.shut = true;
    this.tell(peer, { t: 'full' });
    const foe = !!this.duel && this.places.has(guest.key);
    this.places.delete(guest.key);
    this.late.delete(guest.key);
    this.lose(peer);
    if (foe) this.callOff(guest.member.name);
  }
  private total = 5;
  private keeper = 0;
  /** As I last told everybody. Whoever waited without a place may talk with all of them once it is over. */
  private ended = false;

  /** Writes the match down every now and then. */
  private keepUp(): void {
    clearTimeout(this.keeper);
    const { host } = this;
    if (!(host || this.reading) || this.closed) return;
    const pack = this.pack();
    this.on.keep?.(pack);
    if (pack) void this.entrust(pack);
    this.elsewhere();
    // A body may have become free for whoever found none.
    this.seatWaiting();
    if (host && (String(host.away) !== String(this.away) || this.ended === this.running)) this.announce();
    this.ended = !this.running;
    this.keeper = setTimeout(() => this.keepUp(), KEEP_EVERY) as unknown as number;
  }

  /** A match is on, and not over yet. */
  private get running(): boolean {
    return !!this.host && this.host.world.phase !== 'over';
  }

  /** Everything, as it is this moment. */
  pack(): string | undefined {
    // Whoever took over on the results has no match, but the room is theirs to hand on.
    return this.host || this.reading ? this.packed() : undefined;
  }
  /** The same in the waiting room too: then it is only the room. */
  private packed(): string {
    const { host } = this;
    // Whoever leaves a duel takes it along: the other one gets the room, and not where everything lies.
    const over = !host || host.world.phase === 'over' || (this.leaving && !!this.duel);
    this.reckon();
    const game = over ? undefined : host!.save();
    // Friends waiting for a body keep their room place too, without making the match wait for them.
    const waiting = this.running ? [...this.guests.values()].map((g) => g.key).filter((key) => !this.places.has(key)) : [];
    const pack: Pack = {
      build: BUILD, code: this.code, total: this.total, taught: true, turns: this.turns.saved, rounds: this.rounds.saved, deck: this.deck.saved, learnt: [...this.learnt], places: [...this.places], late: [...this.late],
      here: [...this.guests.values()].filter((g) => !this.running || this.places.has(g.key)).map((g) => [g.key, g.member.name]),
      left: [...this.left, ...(this.leaving ? [this.key] : [])],
      held: [...(this.leaving ? [] : [this.key]), ...this.expected, ...waiting],
      ...(game && { match: { id: host!.match, game } }),
      term: this.term, room: roomSecret(this.code), over, ...(over && { owed: this.letDown, grudges: this.wrongs }), ...(this.duel && !this.leaving && { duel: this.score, ground: this.ground }), ...(this.shut && { barred: [...this.barred], shut: true }),
    };
    return JSON.stringify(pack);
  }

  /** The evening goes on: whose turn it is, the score and the nights so far. */
  private goOnWith({ turns, rounds, deck }: { turns?: string; rounds?: string; deck?: string }): void {
    this.turns = new Turns(turns);
    this.rounds = new Rounds(rounds);
    this.deal(deck);
    // A reload in the waiting room knows only what this tab has kept.
    this.shelve(`turns ${this.code}`, this.turns.saved);
    this.shelve(`rounds ${this.code}`, this.rounds.saved);
    this.shelve(`deck ${this.code}`, this.deck.saved);
  }

  /** The match of before the reload goes on once the others are back. The first night begins again. `seen`: what I saw of it as a guest, for when the pack is no good. */
  private revive(resume?: string, seen?: GuestSession): boolean {
    if (!resume) return false;
    try {
      const pack = JSON.parse(resume) as Pack;
      if (pack.build !== BUILD || pack.code !== this.code) return false;
      this.places = new Map(pack.places);
      this.late = new Set(pack.late);
      this.left = new Set(pack.left);
      this.goOnWith(pack);
      if (pack.match && !isIsland(pack.match.game.map, pack.match.game.size)) throw new Error('no such island');
      const { duel } = pack;
      this.duel = isDuel(duel) && isIsland(pack.ground, DUEL_SIZE) && this.key !== this.foeKey() ? duel : undefined;
      this.ground = this.duel ? pack.ground! : 0;
      if (pack.match && !this.duel) this.had(pack.match.id);
      this.learnt = new Map((pack.learnt ?? []).map(([key, m]) => { const { fresh, quiet } = cleanMember(m); return [key, { fresh, quiet }]; }));
      this.total = Math.max(1, Math.min(MAX_PLAYERS, Math.trunc(pack.total) || 5));
      this.missing = new Map(pack.here.filter(([key]) => key !== this.key).map(([key, name]) => [key, cleanMember({ name }).name]));
      this.term = pack.term;
      this.barred = new Set(pack.barred);
      this.shut = pack.shut === true;
      // They all have to find the room again, and whoever hosted it may come back too.
      this.held.clear();
      for (const key of [...pack.here.map(([key]) => key), ...(pack.held ?? [])].slice(0, MAX_PLAYERS)) this.hold(key);
      this.owes = pack.owed ?? [];
      this.begrudged = cleanWrongs(pack.grudges);
      this.welcome = new Set([...this.places.keys(), ...this.held.keys()]);
      // Between its two rounds the duel goes on as soon as the other one is here.
      if (pack.over && this.duel) this.attend();
      // The room goes on, and the next match keeps to whose turn it is.
      if (pack.over) return this.missing.clear(), false;
      if (pack.match) this.run(loadGame(pack.match.game, chance, isHonest), this.places.get(this.key) ?? 0, pack.match.id, true);
      else this.begin = setTimeout(() => this.start(this.total), this.missing.size ? 4000 : 0) as unknown as number;
      if (pack.match) return true;
    } catch (error) {
      console.warn('The match before could not be opened.', error);
      this.dropDuel();
      this.host = undefined;
      // Better a match guessed from what I saw than a picture that stands still.
      if (seen && !seen.world.lesson && seen.world.phase !== 'over') {
        this.places = new Map([[this.key, seen.me]]);
        this.late.clear();
        this.missing.clear();
        this.deck.took(nightOf(seen.world));
        this.deal(this.deck.saved);
        this.run(guessGame(seen.world, chance), seen.me, seen.match, false);
        return true;
      }
    }
    return false;
  }
  private begin = 0;

  /** Runs a match that somebody ran before. */
  private run(game: Game, me: number, match: number, wait: boolean): void {
    if (!game.world.duel !== !this.duel) throw new Error('half a duel');
    this.host?.end();
    const host: HostSession = (this.host = new HostSession(game, new Map(), me, 0, (peer, bytes) => this.link.toss(peer, bytes), undefined, (info) => this.spread(host, info), chance, undefined, match));
    this.temper(host);
    const people = new Set(this.places.values());
    for (const p of game.world.players) if (p.id !== me && (people.has(p.id) || !p.bot)) host.mind(p.id);
    game.world.players[me].bot = false;
    host.paused = wait && this.missing.size > 0;
    this.tookOver = true;
    this.readBy.clear();
    if (this.duel) this.attend();
    else if (host.paused) setTimeout(() => this.goOn(host), game.world.phase === 'reveal' ? GATHER_READING : GATHER);
    this.announce();
    this.on.start(host);
    this.keepUp();
  }

  private goOn(host = this.host): void {
    if (!host?.paused || host !== this.host || this.duel) return;
    this.missing.clear();
    host.paused = false;
    this.announce();
  }

  private spread(host: HostSession, info: Info): void {
    for (const [peer, { key }] of this.guests) if (this.places.has(key)) this.tell(peer, { t: 'info', match: host.match, info });
  }

  /** The internet is back. */
  online(): void {
    if (this.awaited || (this.hosting && this.term > 0 && !this.guests.size)) this.wake();
  }

  /** The computer slept, or the internet is back. The old lines may be dead without saying so. */
  wake(): void {
    if (this.closed) return;
    if (this.looking) return;
    wokeUp();
    // While I was away for so long a friend may have taken over. With computer players only there is nobody who could.
    // And where I took over myself, the one before me may be back and have a match on with the others: I look first, and claim nothing.
    if (this.hosting && this.term > 0) return this.stepAside(true);
    if (this.hosting && this.host && this.places.size > 1) return this.stepAside();
    if (this.hosting) for (const peer of [...this.guests.keys()]) this.lose(peer);
    else if (this.hostPeer) this.lostHost();
    this.call();
  }

  // --- The host is gone for good: somebody else runs the match ---

  /** How often this match has changed hands. When two say they run it, the higher one does. */
  private term = 0;
  private rival = '';
  /** Everybody on the line who has proved to host this room. They say so only once, and there can be two: if mine goes to the other, so do I. */
  private hosts = new Set<string>();
  /** Other guests who left the line, and when. Whoever takes over leaves it for a moment and comes back as the host. */
  private gone = new Map<string, number>();
  /** Looking whether somebody else hosts what was mine. */
  private looking = false;
  /** What was sealed last, and with whom. */
  private trust?: { id: string; key: Uint8Array; who: string };
  private sealedAt = 0;
  private sealedSize = 0;
  private heirs: string[] = [];
  private pieces: { id: string; need: number; shares: Map<string, Share> }[] = [];
  private sealed?: { id: string; data: string };
  /** What is still on its way to me. Until it is whole the one before counts. */
  private coming = new Parts();
  private mine = new Parts();
  private successor = 0;
  /** The host left, and one of us is to have the room. */
  private promised = false;

  /** Those who can take over: in the match, and those from its start first. Once it is over everybody can. */
  private get next(): string[] {
    const rank = ({ key }: Guest) => (!this.places.has(key) ? 2 : this.late.has(key) ? 1 : 0);
    return [0, 1, ...(this.running ? [] : [2])].flatMap((n) => [...this.guests].filter(([, g]) => rank(g) === n).map(([peer]) => peer));
  }

  /** Gives the sealed match to a few guests, and each a share of its key. Until it is over whoever came late gets none: a cheat could come in several times. */
  private async entrust(pack: string): Promise<void> {
    const { running } = this;
    const list = this.next.filter((peer) => !running || !this.late.has(this.guests.get(peer)!.key));
    if (list.length < 2) return void (this.trust = undefined);
    // The results get a key of their own, and at once.
    const who = [this.host?.match, running, ...list].join();
    if (this.trust?.who !== who) {
      const key = freshKey();
      this.trust = { id: base64(freshKey()).slice(0, 12), key, who };
      const need = needed(list.length);
      split(key, list.length, need).forEach((share, i) => this.tell(list[i], { t: 'heir', id: this.trust!.id, need, share, heirs: list }));
    }
    // Much bigger than anything else that is sent, so not as often as for myself.
    else if (performance.now() - this.sealedAt < Math.max(SEAL_EVERY, this.sealedSize / SEAL_RATE)) return;
    this.sealedAt = performance.now();
    const { id, key } = this.trust;
    const data = await seal(pack, key);
    if (this.closed || this.trust?.id !== id) return;
    this.sealedSize = data.length;
    const parts = cut(data);
    if (!parts) return console.warn('The match is too big to hand over.', data.length);
    for (const part of parts) {
      for (const peer of list.slice(0, SEALS)) if (this.guests.has(peer)) this.tell(peer, { t: 'sealed', id, ...part });
      if (part.part + 1 < part.of) await new Promise((next) => setTimeout(next, PART_EVERY));
      // Something newer is on its way, or I have gone.
      if (this.closed || this.trust?.id !== id) return;
    }
  }

  private leaving = false;
  private saidBye = false;
  /** Somebody leaves on purpose. A guest only says so. When it is whoever hosts, the next one gets everything at once. This closes the lobby, unless there is nobody to take it: then false. */
  async handOver(): Promise<boolean> {
    if (!this.hosting && this.hostPeer) {
      this.tell(this.hostPeer, { t: 'bye' });
      this.saidBye = true;
    }
    this.leaving = true;
    const pack = this.pack();
    this.leaving = false;
    // Not to somebody whose phone is locked, while another is awake: nobody would run it.
    const asleep = (peer: string) => !!this.host?.silent(peer);
    const next = this.next;
    const roomOnly = !pack || !next.length;
    const [heir, ...rest] = (roomOnly ? [...this.guests.keys()] : next).sort((a, b) => +asleep(a) - +asleep(b));
    if (!this.hosting || !heir) return false;
    if (this.host) this.host.paused = true;
    const parts = roomOnly ? [] : cut(base64(await squeeze(pack)));
    if (this.closed || !this.guests.has(heir) || !parts) return false;
    if (roomOnly) {
      // Whose turn it was last is who the killer is, as long as that match runs.
      const turns = this.running ? JSON.stringify((JSON.parse(this.turns.saved) as string[]).slice(0, -1)) : this.turns.saved;
      this.tell(heir, { t: 'room', room: roomSecret(this.code), turns, rounds: this.rounds.saved, deck: this.deck.saved });
    }
    for (const part of parts) this.tell(heir, { t: 'yours', ...part });
    for (const peer of rest) this.tell(peer, { t: 'bye', heir: true });
    // Nothing I still say or keep counts from here.
    this.closed = true;
    clearTimeout(this.keeper);
    clearTimeout(this.begin);
    this.host?.end();
    this.on.keep?.(undefined);
    this.on.moved?.(false);
    // Closing the line loses what is still on its way.
    await new Promise((done) => setTimeout(done, 400 + 200 * Math.max(0, parts.length - 1)));
    this.link.close();
    return true;
  }

  /** Every now and then while the host is away for good. My share goes to whoever is next, by the host's own last list. */
  private succeed(since: number): void {
    clearTimeout(this.successor);
    if (this.closed || this.hosting || this.hostPeer || !(this.playing || this.sawEnd || this.promised) || this.dueling) return;
    // lostHost would begin the whole order again.
    if (this.playing) clearTimeout(this.timer);
    const passed = Math.floor((performance.now() - since) / HEIR_TIME);
    const mine = this.heirs[this.myPlace];
    const now = performance.now();
    const heir = this.heirs.filter((peer) => peer === mine || this.near.has(peer) || now - (this.gone.get(peer) ?? -1e9) < HEIR_TIME)[passed];
    // On the results there is nothing to go on with alone. The order begins again, for as long as I stay.
    if (!heir && this.sawEnd) return void (this.successor = setTimeout(() => this.succeed(this.heirs.length ? performance.now() : since), 1500) as unknown as number);
    // Whoever came late is no heir, but friends who are still here may be about to take over.
    if (!heir && (passed > 1 || !this.near.size || mine !== undefined)) return this.goAlone();
    if (heir && heir === mine) void this.open();
    // Not right after coming back myself: the host may be about to be found.
    else if (heir && this.near.has(heir) && now - this.called > 4000) for (const { id, shares } of this.pieces) if (shares.has('')) this.tell(heir, { t: 'share', id, share: shares.get('')! });
    this.successor = setTimeout(() => this.succeed(since), 1500) as unknown as number;
  }
  private myPlace = -1;
  private called = 0;

  private fromFriend(peer: string, message: FromFriend): void {
    if (message.t !== 'share' || this.proved || this.hostPeer || typeof message.id !== 'string') return;
    const share = cleanShare(message.share);
    const piece = this.pieces.find((p) => p.id === message.id);
    if (!share || !piece) return;
    // A phone that slept comes back under another name. Its part still counts, as long as nobody is here under the old one.
    // Each absent friend has one place, and the latest word for it counts: a false one keeps out neither the right one nor the others.
    const owner = this.heirs[share.x - 1];
    const known = this.heirs.includes(peer);
    if (!known && (!owner || share.x - 1 === this.myPlace || this.near.has(owner))) return;
    const from = known ? peer : owner;
    if (piece.shares.get(from)?.y === share.y) return;
    piece.shares.set(from, share);
    void this.open();
  }

  /** With enough shares the match is mine to run. One wrong share must not spoil the others, so every set is tried. */
  private async open(): Promise<void> {
    const { sealed } = this;
    const piece = this.pieces.find((p) => p.id === sealed?.id);
    if (!sealed || !piece || piece.shares.size < piece.need) return;
    const all = [...piece.shares.values()];
    for (let bits = 0; bits < 2 ** all.length; bits++) {
      const some = all.filter((_, i) => bits & (1 << i));
      if (some.length !== piece.need || new Set(some.map((s) => s.x)).size < piece.need) continue;
      const pack = await unseal(sealed.data, join(some));
      await engine();
      if (this.closed || this.hosting || this.hostPeer || this.proved) return;
      if (pack) return this.become(pack, 1);
    }
  }

  /** The room became mine while everybody looks at the results. They stay up until I go on. */
  private reading = false;

  /** I run the match from here. `more`: it changes hands. */
  private become(pack: string | undefined, more: number): void {
    if (pack) try {
      const all = JSON.parse(pack) as Pack;
      // A duel cannot change hands: one of the two is gone.
      if (more && (all.duel || this.dueling)) pack = JSON.stringify(Object.assign(all, { match: undefined, duel: undefined, over: true }));
      // It may have been sealed a moment before the end. I have seen that there was one.
      if (more && this.sawEnd) pack = JSON.stringify(Object.assign(all, { match: undefined, over: true }));
      setRoomSecret(all.room);
      this.reading = more > 0 && !!all.over && !this.dueling;
    } catch {
      return;
    }
    clearTimeout(this.timer);
    clearTimeout(this.successor);
    clearTimeout(this.seeker);
    clearTimeout(this.watcher);
    const seen = this.guest;
    const gone = more && this.dueling ? this.rivalName : undefined;
    this.hosting = true;
    this.looking = false;
    this.awaited = '';
    this.hostPeer = this.proved = this.rival = '';
    this.guest = this.opening = this.sealed = this.first = this.goesOn = undefined;
    this.pieces = [];
    this.coming.clear();
    this.mine.clear();
    this.stopAlone();
    this.me = 0;
    // The others are on the line already. Finding them again would take seconds.
    if (this.near.size && this.link.lead) this.link.lead();
    else this.call();
    this.on.moved?.(true);
    if (gone !== undefined) this.on.off?.(gone);
    if (pack) this.revive(pack, gone === undefined ? seen : undefined);
    else this.on.keep?.(undefined);
    this.term += more;
    // A phone may close this page without a word. Its browser has to know by then that the room is mine.
    if (this.reading) this.keepUp();
    // Or nobody would build the next island while they wait, and the next match would begin with a page that stands still.
    this.plan ??= this.total;
    this.announce();
  }

  /** I slept, or was cut off. Perhaps somebody else runs the match now: look, and go on with mine if not. */
  private aside = -1e9;
  /** `told`: a guest says so, and has already left me for them. */
  private stepAside(told = false): void {
    this.noteEnd();
    const pack = this.packed();
    this.wish = undefined;
    this.reading = false;
    clearTimeout(this.attending);
    this.guests.clear();
    this.limits.clear();
    clearTimeout(this.keeper);
    clearTimeout(this.begin);
    this.host?.end();
    this.host = undefined;
    this.hosting = false;
    this.trust = undefined;
    this.awaited = 'the others';
    this.call();
    this.lookFirst(pack, told);
    this.watch();
  }
  private lookFirst(pack: string, told = false): void {
    this.found = this.looking = true;
    let alone = false;
    try {
      alone = !told && !(JSON.parse(pack) as Pack).here.length;
    } catch {
      // Then nothing goes on, and the room begins anew.
    }
    const since = performance.now();
    let met = 0;
    const look = () => {
      if (this.closed || !this.looking) return;
      const now = performance.now();
      if (this.near.size) met ||= now;
      if (alone || now - since > LOOK_TIME || (met && now - met > LOOK_SHORT)) return this.become(pack, 0);
      this.timer = setTimeout(look, 250) as unknown as number;
    };
    clearTimeout(this.timer);
    this.timer = setTimeout(look, 0) as unknown as number;
  }

  /** What I said to somebody else who hosts this room, and what they said. */
  private said = new Map<string, number[]>();
  private claims = new Map<string, { term: number; match?: number; guests?: number; dice?: number }>();
  /** Somebody else has proved to host this room as well. Both say how things stand with them, and both come to the same end. */
  private meet(peer: string): void {
    // Not whoever only looks in because I am back: they are with the other one.
    const stay = [...this.guests.values()].some((g) => performance.now() - g.since > 3000);
    const [match, term, guests, dice] = [this.running && stay ? 1 : 0, this.term, this.guests.size, chance()];
    this.said.set(peer, [match, term, guests, dice]);
    this.tell(peer, { t: 'newer', term, match, guests, dice });
    this.settle(peer);
  }
  /** A match that friends are playing goes before none. Then the room that was handed over last, then the one with more people. The guests see it the same way (fromRival). */
  private settle(peer: string): void {
    const mine = this.said.get(peer);
    const claim = this.claims.get(peer);
    if (!mine || !claim || !this.hosting) return;
    const theirs = [claim.match, this.termOf(claim.term), claim.guests, claim.dice].map(Number);
    const at = theirs.findIndex((v, i) => v !== mine[i]);
    if (at >= 0 && theirs[at] > mine[at]) this.stepAside(true);
  }

  /** Two say they run the match. The one it was handed to last does. With the same term it is one host who reloaded, and the newer page is alive. */
  private fromRival(peer: string, message: FromHost): void {
    if (message.t !== 'lobby') return;
    const term = this.termOf(message.term);
    this.rival = '';
    // Nobody is taken out of a match that is going on. When its host has to yield, I follow.
    const goes = this.playing && this.guest!.silence < 2.5;
    if (term === undefined || term < this.term || (goes && term > this.term)) {
      return this.tell(peer, { t: 'newer', term: this.term });
    }
    // The one I leave may not know yet.
    if (this.hostPeer) this.tell(this.hostPeer, { t: 'newer', term });
    this.lostHost();
    this.proved = peer;
    this.fromHost(peer, message);
  }
  /** One absurd number must not shut the real host out for ever. */
  private termOf(term: unknown): number | undefined {
    return Number.isSafeInteger(term) && (term as number) >= 0 && (term as number) <= this.term + 20 ? (term as number) : undefined;
  }

  private silent = 0;
  private watcher = 0;
  /** A host whose phone is locked is still on the line, but says nothing. Counted by my own steps: I may have slept too. */
  private watch(): void {
    if (this.closed) return;
    this.watcher = setTimeout(() => this.watch(), 500) as unknown as number;
    if (!this.playing || !this.hostPeer) return;
    if (this.guest!.silence < 2.5) {
      if (this.silent) this.awaited = '';
      this.silent = 0;
      return;
    }
    this.silent += 0.5;
    this.awaited = this.who[0]?.name ?? '';
    if (this.silent * 1000 < ALONE_AFTER - 2500) return;
    this.proved = '';
    // Perhaps only the host lost the line, and mine still looks whole. Without closing it I would never look for them.
    this.link.drop?.(this.hostPeer);
    if (this.hostPeer) this.lostHost();
    this.succeed(performance.now());
  }

  /** When I lost the host. */
  private missed = 0;
  private alone?: HostSession;
  /** The host does not come back. I go on from what I saw, against computer players, until they do. */
  private goAlone(): void {
    // A guest does not wait for the engine to get into a match, so it may still be on its way.
    if (!physicsHere()) return void engine().then(() => this.goAlone());
    const seen = this.guest;
    if (this.closed || this.hosting || this.hostPeer || this.alone || !seen) return;
    // Finding the host again may take a while.
    if (performance.now() - this.missed < (seen.world.lesson ? RETURN_TIME : FIND_AGAIN)) return void (this.successor = setTimeout(() => this.goAlone(), 1000) as unknown as number);
    // The first night cannot be played on by one of them.
    if (seen.world.lesson) return this.close(WHY.left);
    const { me } = seen;
    const game = guessGame(seen.world, chance);
    this.alone = new HostSession(game, new Map(), me, 0, () => undefined, undefined, undefined, chance, undefined, seen.match);
    for (const p of game.world.players) if (p.id !== me && !p.bot) this.alone.mind(p.id);
    this.awaited = '';
    this.away = this.alone.away;
    this.on.start(this.alone);
  }
  private stopAlone(): void {
    this.alone?.end();
    this.alone = undefined;
  }

  // --- Emotes in the room and on the results. In a match they go with the keys. ---

  /** My place in the list of members. */
  me = 0;
  private lately = new Map<string, number>();

  emote(emote: number): void {
    if (this.hosting) this.pass(0, emote);
    else if (this.hostPeer) this.tell(this.hostPeer, { t: 'emote', emote });
  }

  /** The host tells everybody, at most one a second from each. */
  private pass(who: number, asked: unknown): void {
    const emote = cleanEmote(asked);
    const by = this.who[who];
    if (!emote || !by || performance.now() - (this.lately.get(by.peer) ?? -9999) < EMOTE_PAUSE * 900) return;
    this.lately.set(by.peer, performance.now());
    for (const peer of this.guests.keys()) this.tell(peer, { t: 'emote', who, emote });
    this.on.emote?.(who, by.seat, emote);
  }

  /** What is special about each match of this room (deck.ts). */
  private deck!: Deck;
  /** Picks up the deck where it was, and an island for what comes next. */
  private deal(saved?: string | null): void {
    this.deck = new Deck(saved, () => inDeck(this.seats()));
    this.isle = this.islandNext();
  }
  private get chosen() { return nightIn(this.rules, this.seats()); }
  private get riddle() { return card(this.chosen ?? this.deck.next).house; }
  private islandNext = (before?: number): number => nextIsland(before, this.riddle ?? 'none');
  /** Everybody in the room. */
  private get here(): Member[] { return [this.self, ...[...this.guests.values()].map((g) => g.member)]; }
  private get tonight() { return this.chosen ?? this.deck.tonight(this.here.some((m) => m.fresh)); }

  /** What the host changed about the matches here. A guest has them from the host, and takes them along when the room becomes theirs. */
  rules: Rules = {};
  /** They stay in the room when its host reloads. */
  private shelved(): Rules {
    try {
      return cleanRules(JSON.parse(kept(`rules ${this.code}`) ?? 'null'));
    } catch {
      return {};
    }
  }
  /** The host's word for all matches from the next one on. Everybody in the room is told. */
  choose(rules: Rules): void {
    if (!this.hosting) return;
    this.obey(rules);
    // The island is on its way to everybody already. Another one only when its house is not the one asked for.
    if (this.riddle && lockOf(this.isle) !== this.riddle) this.isle = this.islandNext(this.isle);
    // At the very beginning the first word to everybody is still to come.
    if (this.who.length) this.announce();
  }
  private obey(rules: unknown): void {
    this.rules = cleanRules(rules);
    this.shelve(`rules ${this.code}`, JSON.stringify(this.rules));
  }
  /** Also for a match that somebody ran before. */
  private temper(host: HostSession): void {
    if (this.rules.gentle) host.soften(GENTLE);
  }
  /** Of the guests in the last match: how many are still to be plain ones, by their key. */
  private learnt = new Map<string, Pick<Member, 'fresh' | 'quiet'>>();
  private counted = 0;
  /** I am in this match, so it is one less that has to be plain for me. Only once, also when I take it over or come back to it. */
  private had(match: number): void {
    if (match !== this.counted) lessNew(this.self);
    this.counted = match;
  }
  private isle = 0;
  /** The island of the next match. When somebody here plays for the first time, it is the same one without the locked house. */
  private get map(): number { return card(this.tonight).house ? this.isle : this.isle % LOCKED; }
  /** How many seats the next match has. */
  private plan?: number;
  /** Everybody builds the next island while they wait. `standing`: one that is already there. */
  prepare(totalSeats: number, standing?: number): void {
    this.plan = totalSeats;
    if (this.hosting && !this.host && standing !== undefined && (this.chosen ? lockOf(standing) === this.riddle : standing >= LOCKED === !!this.riddle)) this.isle = standing;
  }
  /** The map and size `start` will ask for, so that the island can be built ahead of time. */
  ahead(totalSeats: number): [map: number, size: number] {
    return [this.map, islandFor(this.rules, this.seats(totalSeats))];
  }

  /** How many will play the next match. */
  seats(usual = this.plan ?? this.total): number { return seatsFor(this.rules, this.guests.size + 1, usual); }

  /** Who is to be the killer of the next match, by key; without one a computer player. It stays in this page: not in a message, nor in what is sealed for the next host. */
  private wish?: { key?: string };
  /** Whether there will be such a one in the next match: `who` in the list of members, or COMPUTER. */
  fits(who: number): boolean {
    return who === COMPUTER ? this.guests.size + 1 < this.seats() : who >= 0 && who <= this.guests.size;
  }
  /** Nobody: then it goes by turns. */
  get picked(): number | undefined {
    if (!this.wish) return undefined;
    const { key } = this.wish;
    const who = key === undefined ? COMPUTER : this.keys.indexOf(key);
    return this.fits(who) && (key === undefined || who >= 0) ? who : undefined;
  }
  /** The host's word for one match. Guests are not told, and hear nothing at that moment either. */
  pick(who?: number): void {
    if (this.hosting) this.wish = who === undefined || !this.fits(who) ? undefined : { key: this.keys[who] };
  }

  start(totalSeats: number): void {
    // The button is still there while I look whether a friend hosts by now.
    if (!this.hosting) return;
    this.reading = false;
    this.reckon();
    const { picked } = this;
    const seats: Seat[] = [{ ...this.self, bot: false }];
    const peers = new Map<string, number>();
    // Sold or left behind in the last match: the totem will ask them first. Nobody else is told.
    const owed = new Set(this.letDown);
    const { wrongs } = this;
    this.owes = [];
    this.begrudged = [];
    this.places.clear();
    this.late.clear();
    this.left.clear();
    for (const [peer, { member, key }] of this.guests) {
      peers.set(peer, seats.length);
      this.places.set(key, seats.length);
      seats.push({ ...member, bot: false });
    }
    clearTimeout(this.begin);
    this.missing.clear();
    this.dropDuel();
    this.total = totalSeats;
    const keys = [this.key, ...this.places.keys()];
    this.places.set(this.key, 0);
    const waiting = this.turns.waiting(keys);
    seats.forEach((s, i) => Object.assign(s, { waits: waiting.includes(keys[i]), owed: owed.has(keys[i]) }));
    const { map } = this;
    const { tonight } = this;
    this.deck.took(tonight);
    const kegs = booming(this.here.map((m) => m.quiet ?? 0));
    for (const { member } of this.guests.values()) lessNew(member);
    this.learnt = new Map([...this.guests.values()].map(({ key, member: { fresh, quiet } }) => [key, { fresh, quiet }]));
    const all = fillWithBots(seats, this.seats(totalSeats));
    const bots = all.filter((s) => s.bot);
    const killer = picked === COMPUTER ? bots[Math.floor(chance() * bots.length)] : picked === undefined ? undefined : all[picked];
    if (killer) killer.wants = 'killer';
    this.wish = undefined;
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    this.isle = this.islandNext(map);
    this.shelve(`deck ${this.code}`, this.deck.saved);
    this.host?.end();
    this.tookOver = false;
    this.readBy.clear();
    const host: HostSession = (this.host = new HostSession(all, peers, 0, seed, (peer, bytes) => this.link.toss(peer, bytes), map, (info) => this.spread(host, info), chance, islandFor(this.rules, all.length), undefined, matchNight(tonight, all.length), undefined, this.rules.killer));
    host.kegs(kegs).nooses(hanging(kegs));
    this.temper(host);
    const seatOf = (who: string) => host.world.players.findIndex((p, i) => (keys[i] ?? botKey(p.name)) === who);
    for (const [to, by, what] of wrongs) {
      const [victim, other] = [seatOf(to), seatOf(by)];
      if (victim >= 0 && other >= 0) host.game.weight.grudges.set(victim, { by: other, what });
    }
    this.had(host.match);
    this.remember(keys[host.game.killer?.id ?? -1], host.world.killerLook);
    for (const [peer, seat] of peers) this.tell(peer, { t: 'start', match: host.match, seat, info: host.about });
    this.announce();
    this.on.start(host);
    this.keepUp();
  }

  // --- The duel: two people, two rounds, sides swapped (docs/hill-climb/duel.md) ---

  /** The one that is on, with the rounds that are over. Only whoever hosts has it here; the friend sees it in the world. */
  duel?: Duel;
  /** The island of both rounds. */
  private ground = 0;
  private attending = 0;
  /** Since when something is waited for, and since when the other one is back. */
  private stopped = 0;
  private ready = 0;

  /** Exactly two are here, and nobody is in the middle of anything. */
  get mayDuel(): boolean {
    return this.hosting && !this.closed && this.guests.size === 1 && !this.running && !this.between;
  }
  /** One round is over, and the other will begin by itself. */
  get between(): boolean { return !!this.score && this.score.runs.length < 2; }
  /** The island `challenge` will ask for. */
  get arena(): [map: number, size: number] { return [this.isle % LOCKED, DUEL_SIZE]; }
  /** A new duel. Whoever began as the hunter begins as the other one next time. */
  challenge(): void {
    if (!this.mayDuel) return;
    const name = `duel ${this.code}`;
    const before = kept(name);
    const duel = duelOf(before === '0' ? 1 : before === '1' ? 0 : chance() < 0.5 ? 0 : 1);
    this.shelve(name, String(duel.hunter));
    [this.ground] = this.arena;
    this.isle = this.islandNext(this.ground);
    this.places = new Map([[this.key, 0], [[...this.guests.values()][0].key, 1]]);
    this.fight(duel);
  }
  /** One round. It counts for no turns, no special nights and nobody's first matches. */
  private fight(duel: Duel): void {
    clearTimeout(this.begin);
    this.late.clear();
    this.left.clear();
    this.missing.clear();
    this.owes = [];
    this.begrudged = [];
    this.reading = false;
    this.wish = undefined;
    this.duel = duel;
    const foe = [...this.guests].find(([, g]) => g.key === this.foeKey());
    if (!foe) return this.callOff(this.foe);
    const seats = [this.self, foe[1].member].map(({ name, look }, i): Seat => ({ name, look, bot: false, wants: i === hunts(duel) ? 'killer' : 'survivor' }));
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    this.host?.end();
    const host: HostSession = (this.host = new HostSession(seats, new Map([[foe[0], 1]]), 0, seed, (peer, bytes) => this.link.toss(peer, bytes), this.ground, (info) => this.spread(host, info), chance, DUEL_SIZE, undefined, undefined, duel));
    host.paused = true;
    this.tell(foe[0], { t: 'start', match: host.match, seat: 1, info: host.about });
    this.attend();
    this.announce();
    this.on.start(host);
    this.keepUp();
  }
  /** With the round that has just ended. */
  private get score(): Duel | undefined {
    return this.duel && (this.host?.game.world.duel ?? this.duel);
  }
  private foeKey = () => [...this.places].find(([, seat]) => seat === 1)?.[0] ?? '';
  private get foe(): string {
    return [...this.guests.values()].find((g) => g.key === this.foeKey())?.member.name ?? this.host?.world.players[1]?.name ?? this.missing.get(this.foeKey()) ?? '';
  }
  private attend(): void {
    clearTimeout(this.attending);
    this.stopped = this.ready = 0;
    this.look();
  }
  /** Four times a second: does it stand still, may it go on, is the next round due? */
  private look(): void {
    if (this.closed || !this.hosting || !this.duel) return;
    this.attending = setTimeout(() => this.look(), 250) as unknown as number;
    const { host, duel } = this;
    const now = performance.now();
    if (host?.paused) {
      this.stopped ||= now;
      if (host.lonely) {
        // Gone again before it went on.
        if (this.ready || this.awaited !== this.foe) {
          this.ready = 0;
          this.announce();
        }
        if (now - this.stopped > DUEL_WAIT) this.callOff(this.foe);
      } else if (!this.ready && host.game.world.phase !== 'reveal') {
        this.ready = now;
        this.announce();
      } else if (!this.ready || now - this.ready > DUEL_READY) {
        this.stopped = this.ready = 0;
        host.goAhead();
        this.announce();
      }
      return;
    }
    if (host && host.game.world.phase !== 'over') return void (this.stopped = 0);
    // A round is over, or was when this page was opened anew.
    this.duel = this.score!;
    const [first, second] = this.duel.runs;
    if (second) return clearTimeout(this.attending);
    const here = [...this.guests.values()].some((g) => g.key === this.foeKey());
    // It ended without a result, so there is nothing to go on with.
    if (!first || this.duel.round) return this.callOff(here ? '' : this.foe);
    this.stopped ||= now;
    if (here && now - this.stopped > (host ? DUEL_REST + (first.out === 'escaped' ? DUEL_FILM : 0) : 0)) return this.fight(nextRound({ ...duel, runs: [] }, first)!);
    if (!here && now - this.stopped > DUEL_WAIT) this.callOff(this.foe);
  }
  private dropDuel(): void {
    clearTimeout(this.attending);
    this.duel = undefined;
    this.stopped = this.ready = 0;
  }
  /** Without a winner. On the results of a whole duel nothing changes. `who`: whoever has gone, if anybody has. */
  private callOff(who: string): void {
    // The match itself knows it at once, `duel` only when the room looks next.
    if (!this.duel || this.score!.runs.length > 1) return;
    this.dropDuel();
    this.on.off?.(who);
    this.finish();
  }
  /** As a guest: a round is on, or the second one is still to come. */
  private get dueling(): boolean {
    const duel = this.guest?.world.duel;
    return !this.hosting && !!duel && (this.playing || !duel.round);
  }
  private get rivalName(): string { return this.guest?.world.players[0]?.name ?? ''; }

  /** Keys of those who were sold or left behind, from the end of one match to the start of the next. */
  private owes: string[] = [];
  private get letDown(): string[] {
    const down = this.host?.game.weight.letDown;
    return down ? [...this.places].filter(([, seat]) => down.includes(seat)).map(([key]) => key) : this.owes;
  }
  private begrudged: Wrong[] = [];
  private get wrongs(): Wrong[] {
    const { host } = this;
    if (!host) return this.begrudged;
    const keyOf = (seat: number) => [...this.places].find(([, s]) => s === seat)?.[0];
    return host.game.weight.wrongs.flatMap(({ to, by, what }): Wrong[] => {
      const [victim, other] = [keyOf(to), keyOf(by) ?? botKey(host.game.world.players[by].name)];
      // Whoever came late may have been somebody else when it happened.
      return victim && !this.late.has(victim) && !this.late.has(other) ? [[victim, other, what]] : [];
    });
  }

  /** Whose turn as the killer this was, or nobody's. Kept for a host who reloads. */
  private remember(key: string | undefined, look: KillerLook): void {
    if (!key) return;
    this.turns.took(key);
    this.rounds.took(key, look);
    this.shelve(`turns ${this.code}`, this.turns.saved);
    this.shelve(`rounds ${this.code}`, this.rounds.saved);
  }
  /** The match whose end has been counted. */
  private reckoned = 0;
  /** What the match that is over means for the evening, once. */
  private reckon(): void {
    const { host } = this;
    if (!host || host.game.world.phase !== 'over' || host.game.world.lesson || host.game.world.duel || host.match === this.reckoned) return;
    this.reckoned = host.match;
    this.rounds.turn(this.keys);
    this.shelve(`rounds ${this.code}`, this.rounds.saved);
  }
  private get keys(): string[] { return [this.key, ...[...this.guests.values()].map((g) => g.key)]; }
  private shelve(name: string, what: string): void {
    try {
      sessionStorage.setItem(name, what);
    } catch {
      // Then a reload begins from the start.
    }
  }

  /** Back to the waiting room after a match. */
  finish(): void {
    this.dropDuel();
    this.owes = this.letDown;
    this.begrudged = this.wrongs;
    this.reckon();
    this.host?.end();
    this.host = undefined;
    this.reading = false;
    this.guest = undefined;
    this.opening = undefined;
    this.stopAlone();
    this.places.clear();
    if (!this.hosting) return;
    this.on.keep?.(undefined);
    this.announce();
  }

  // --- Joining ----------------------------------------------------------------------

  /** The key is for the host alone. Whoever has it can take my place. */
  private asked = -9999;
  private hello(host: string): void {
    this.asked = performance.now();
    this.tell(host, { t: 'hello', build: BUILD, key: this.key, member: this.self, ...(this.resting && { rest: true }) });
  }
  private twins = 0;

  /** The host has another version of the game. I stay, and am let in as soon as both are the same. */
  private differs = false;
  private fromHost(peer: string, message: FromHost): void {
    if (message.t === 'full' || (message.t === 'old' && !this.on.other)) return this.close(WHY[message.t]);
    if (message.t === 'old') {
      const again = this.differs;
      this.differs = this.found = true;
      if (!this.playing) clearTimeout(this.timer);
      if (this.looking) {
        this.looking = false;
        this.on.moved?.(false);
      }
      return this.on.other!(message.playing === true, again, message.build);
    }
    if (message.t === 'room' && this.hostPeer && !this.resting && !this.playing && !this.first) {
      setRoomSecret(message.room);
      this.goOnWith(message);
      return this.become(undefined, 1);
    }
    if (message.t === 'bye' && this.hostPeer) {
      if ((!this.playing || this.dueling) && !this.first && message.heir !== true) return this.close(WHY.left);
      // They handed the match to one of us, who will be here in a moment. If not, there is still the sealed one.
      this.proved = '';
      this.lostHost();
      if (message.heir !== true) this.succeed(performance.now());
      // Their line may have changed at that very moment. In a match the time runs already.
      else if (this.pieces.length && !this.playing && !this.sawEnd) {
        this.promised = true;
        this.giveUpAfter(RETURN_TIME + HEIR_TIME, WHY.left);
        this.successor = setTimeout(() => this.succeed(performance.now()), TAKE_TIME) as unknown as number;
      }
      return;
    }
    if (message.t === 'yours' && this.hostPeer) {
      const data = this.mine.add(message);
      if (data === undefined) return;
      this.proved = '';
      this.lostHost();
      void unsqueeze(unbase64(data)).then(async (pack) => { await engine(); if (!this.closed && !this.hosting && !this.hostPeer) this.become(pack, 1); }, () => undefined);
      return;
    }
    if (message.t === 'heir' && this.hostPeer && Array.isArray(message.heirs) && typeof message.id === 'string' && cleanShare(message.share)) {
      this.heirs = message.heirs.filter((p) => typeof p === 'string').slice(0, MAX_PLAYERS);
      // Everybody gets a share at their own place in the list.
      this.myPlace = message.share.x - 1;
      this.pieces = [...this.pieces, { id: message.id, need: Math.max(2, Math.min(MAX_PLAYERS, Math.trunc(message.need)) || 2), shares: new Map([['', cleanShare(message.share)!]]) }].slice(-2);
    }
    if (message.t === 'sealed' && this.hostPeer && typeof message.id === 'string') {
      const data = this.coming.add(message);
      if (data !== undefined) this.sealed = { id: message.id, data };
    }
    if (message.t === 'twin') {
      // The first time it can be a late word of my own page from before a reload. Then the place is mine, and I ask again.
      if (++this.twins > 1) this.key = newKey(this.code);
      if (this.hostPeer) this.lostHost();
      return this.hello(peer);
    }
    if (message.t === 'lobby' && Array.isArray(message.members)) {
      this.hostPeer = peer;
      this.found = true;
      this.differs = false;
      const { looking } = this;
      if (looking) {
        this.looking = false;
        this.on.moved?.(false);
      }
      this.term =this.termOf(message.term) ?? this.term;
      clearTimeout(this.timer);
      clearTimeout(this.successor);
      this.awaited = plain(message.pause, 60);
      // As it was when I saw the end. Whoever this list brings back may still be playing with somebody else.
      if (this.sawEnd) this.note(this.guest!.match, this.away);
      this.away = (Array.isArray(message.away) ? message.away : []).filter(Number.isInteger).slice(0, 10);
      if (!message.playing) {
        this.guest = this.opening = this.first = this.goesOn = undefined;
        this.stopAlone();
      }
      // They play the next match by now, and no body is free for me. The one I still have on my screen ended while I was away: its silence says nothing about the host.
      // Or it was my own, and I gave way: nobody runs it any more.
      else if ((this.playing || this.first || looking) && message.who?.[message.you ?? -1]?.[1] === -1) {
        this.guest = this.opening = this.first = undefined;
        this.stopAlone();
        this.on.waiting?.();
      }
      const members = message.members.slice(0, MAX_PLAYERS).map((m) => cleanMember(flat(m)));
      // About myself I know better: this may have been on its way when I changed, or I changed before they knew me.
      const [me, self] = [members[message.you ?? -1], cleanMember(this.self)];
      if (me && !alike(me, self)) {
        members[message.you!] = changed(me, self);
        this.tell(peer, { t: 'member', member: self });
      }
      this.who = members.map((m, i) => ({ ...m, peer: String(message.who?.[i]?.[0] || peer), seat: Number(message.who?.[i]?.[1] ?? -1) }));
      this.me = Math.max(0, Math.trunc(Number(message.you)) || 0);
      this.faces = members.map((_, i) => { const f: unknown = Array.isArray(message.faces) && message.faces[i]; return isKillerLook(f) ? f : 0; });
      this.obey(message.rules);
      this.on.members(members, !!message.playing, !!message.playing && !!(this.opening || this.guest));
      const isle = message.isle;
      if (!message.playing && Array.isArray(isle) && isle.length === 2 && isIsland(isle[0], isle[1])) this.on.ahead?.(isle[0], isle[1]);
      // They slept and woke, and I had gone on without them.
      if (this.alone && !this.opening && performance.now() - this.asked > 2000) this.hello(peer);
    }
    if (message.t === 'emote' && this.who[message.who] && cleanEmote(message.emote)) this.on.emote?.(message.who, this.who[message.who].seat, cleanEmote(message.emote));
    if (!this.hostPeer) return;
    if (message.t === 'start' && fits(message.info) && Number.isInteger(message.match) && Number.isInteger(message.seat) && message.seat >= 0) {
      this.opening = { match: message.match, seat: message.seat, info: message.info };
      // Not a word to them before the first snapshot has said whether it still goes on.
      if (message.match === this.saw?.match) this.goesOn = { seat: message.seat, info: message.info, at: performance.now() };
      this.guest = undefined;
      if (this.first?.match !== message.match) this.first = undefined;
    }
    // An island never changes in the middle of a match.
    if (message.t === 'info' && fits(message.info) && (this.guest?.match !== message.match || (this.guest.world.map === message.info.world.map && this.guest.world.size === message.info.world.size))) {
      if (this.guest?.match === message.match) this.guest.learn(message.info);
      if (this.opening?.match === message.match) this.opening.info = message.info;
    }
  }

  /** The match whose end I have seen, and who everybody was. `seats`: of those who saw it with me. */
  private saw?: { match: number; seats: Set<number> };
  /** It still goes on with another host. `at`: when I last heard so. */
  private goesOn?: { seat: number; info: Info; at: number };
  /** For voice chat: while others still play the match whose results I read, the seats of those who read them with me. Never for good: when nothing more is heard of that match, it counts as over. */
  get readers(): ReadonlySet<number> | undefined {
    return this.goesOn && this.saw && performance.now() - this.goesOn.at < READ_MOST ? this.saw.seats : undefined;
  }
  /** Once for each match, before anybody who saw it leaves. Whoever is only on the list, and away, did not see it. */
  private note(match: number, away: number[]): void {
    if (this.saw?.match !== match) this.saw = { match, seats: new Set(this.who.map((w) => w.seat).filter((seat) => seat >= 0 && !away.includes(seat))) };
  }
  private snapshot(bytes: Uint8Array): void {
    if (this.guest) return this.guest.receive(bytes);
    if (this.goesOn && this.saw && !this.opening) {
      const { seat, info, at } = this.goesOn;
      if (performance.now() - at < 500) return;
      const phase = GuestSession.look(bytes, this.saw.match, info, seat)?.world.phase;
      // Now it is over with this host as well, and we read together.
      if (phase === 'over') {
        this.goesOn = undefined;
        this.opening = { match: this.saw.match, seat, info };
      }
      else if (phase) this.goesOn.at = performance.now();
      return;
    }
    // Not even unpacked while the island is built: on an old computer that took as long as the building.
    if (!this.opening || this.raising) return;
    const { match, seat, info } = this.opening;
    // Two ran it for a while, and with the other one it still goes on. I read the results and am in the next one.
    const phase = match === this.saw?.match ? GuestSession.look(bytes, match, info, seat)?.world.phase : undefined;
    if (phase && phase !== 'over') {
      this.goesOn = { seat, info, at: performance.now() };
      this.tell(this.hostPeer, { t: 'seen', match });
      return void (this.opening = undefined);
    }
    this.goesOn = undefined;
    // Built in one go it would stop the page for a second, on an old computer for six. The match comes 20 times a second, so none of it is missed.
    const world = this.on.raise && GuestSession.look(bytes, match, info, seat)?.world;
    if (world && !stands(world.map, world.size)) {
      this.first = { bytes, match, seat, info };
      this.raising = true;
      return void this.on.raise!(world, seat).catch(() => undefined).then(() => this.raised());
    }
    this.enter(bytes, match, info, seat);
  }
  private enter(bytes: Uint8Array, match: number, info: Info, seat: number): void {
    this.first = undefined;
    this.guest = GuestSession.begin(bytes, match, info, seat, (keys) => { if (this.hostPeer && !this.closed) this.link.toss(this.hostPeer, keys); }, undefined, this.count);
    if (!this.guest) return;
    // The next host counts me by what I say of myself.
    if (!this.guest.world.lesson && !this.guest.world.duel) this.had(match);
    this.stopAlone();
    this.on.start(this.guest);
  }
  /** The island stands. With a host there the next snapshot begins the match. */
  private raised(): void {
    this.raising = false;
    if (this.first && !this.closed && !this.hosting && !this.hostPeer && !this.guest) this.lostHost();
  }

  /** In a match that is not over yet, as a guest. */
  private get playing(): boolean {
    return !this.resting && !!this.guest && this.guest.world.phase !== 'over';
  }

  /** I have seen how the match ended, and nobody has begun another one. */
  private get sawEnd(): boolean {
    return !this.resting && this.guest?.world.phase === 'over';
  }

  private lostHost(): void {
    if (this.closed) return;
    if (this.sawEnd) this.note(this.guest!.match, this.away);
    this.hostPeer = '';
    this.promised = false;
    this.missed = performance.now();
    this.opening = undefined;
    // Those who are left can go on talking while they wait.
    for (const w of this.who) w.seat = -1;
    clearTimeout(this.seeker);
    // With nobody left at all it is my own line that broke.
    this.seeker = setTimeout(() => this.seekAgain(), this.near.size ? SEEK_AGAIN : 2500) as unknown as number;
    const { first } = this;
    if (first && !this.guest) {
      // They finish the island first.
      if (this.raising) return clearTimeout(this.timer);
      // Then the match begins as the host left it, and goes on like any other whose host is gone.
      this.enter(first.bytes, first.match, first.info, first.seat);
    }
    if (this.dueling) {
      const who = this.rivalName;
      this.awaited = this.playing ? who : '';
      clearTimeout(this.timer);
      clearTimeout(this.successor);
      this.timer = setTimeout(() => {
        // Whoever it was may still come back into the room.
        this.guest = undefined;
        this.awaited = '';
        this.on.off?.(who);
        this.on.waiting?.();
        this.giveUpAfter(ROOM_TIME, WHY.left);
      }, DUEL_WAIT) as unknown as number;
      return this.on.waiting?.();
    }
    if (this.playing) {
      // The island stays, and nobody moves.
      this.awaited = this.who[0]?.name ?? '';
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.succeed(performance.now()), ALONE_AFTER) as unknown as number;
      return this.on.waiting?.();
    }
    this.on.waiting?.();
    clearTimeout(this.successor);
    if (this.sawEnd) {
      this.giveUpAfter(STAY_TIME, WHY.left);
      this.successor = setTimeout(() => this.succeed(performance.now()), ALONE_AFTER) as unknown as number;
    } else {
      this.guest = undefined;
      this.waitForRoom(ROOM_TIME, WHY.left);
    }
  }

  /** `returning`: the page is only being reloaded, so friends should wait a moment. */
  close(reason = '', returning = false): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    clearTimeout(this.seeker);
    clearTimeout(this.watcher);
    clearTimeout(this.successor);
    clearTimeout(this.keeper);
    clearTimeout(this.begin);
    clearTimeout(this.attending);
    clearTimeout(this.wall);
    if (this.hosting) this.on.keep?.(returning ? this.pack() : undefined);
    this.stopAlone();
    if (this.hosting && !returning && this.guests.size) {
      for (const peer of this.guests.keys()) this.tell(peer, { t: 'bye' });
      this.saidBye = true;
    }
    // As in handOver, let the last word leave the browser. Otherwise a friend waits for a reload.
    if (this.saidBye) setTimeout(() => this.link.close(), 400);
    else this.link.close();
    this.host?.end();
    if (reason) this.on.closed(reason);
  }
}
