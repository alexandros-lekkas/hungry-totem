/**
 * Finding friends. Browsers meet through public relays and then talk directly over WebRTC.
 * Whoever makes the room runs the match. There is no game server.
 */
import { joinRoom, type Room } from 'trystero';
import { MAX_PLAYERS, type Seat } from '../sim/game';
import { GuestSession, HostSession, type Session } from './session';
import type { PackedInput, Snapshot } from './wire';

export interface Member {
  name: string;
  look: number;
}

type FromHost =
  | { t: 'lobby'; members: Member[]; playing: boolean }
  | { t: 'start'; seat: number }
  | { t: 'full' }
  | Snapshot;
type FromGuest = { t: 'hello'; member: Member } | { t: 'keys'; keys: PackedInput[] };

export interface LobbyEvents {
  members(list: Member[], playing: boolean): void;
  start(session: Session): void;
  closed(reason: string): void;
}

/**
 * Public relays that introduce browsers to each other. They never see the game itself.
 * Picked by timing a round trip on 22 Dec 2026. Several of Trystero's defaults were down.
 */
const RELAYS = [
  'wss://bucket.coracle.social', 'wss://relay.ditto.pub', 'wss://relay.fundstr.me', 'wss://no.str.cr',
  'wss://relay.mostro.network', 'wss://nostr.azzamo.net', 'wss://nostr.sathoarder.com', 'wss://relay.primal.net',
];
const APP = 'hungry-totem.aflekkas.com/1';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => LETTERS[n % LETTERS.length]).join('');
export const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);

const cleanMember = (m: unknown): Member => {
  const raw = (m ?? {}) as Partial<Member>;
  return {
    name: String(raw.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Tourist',
    look: Math.abs(Math.trunc(Number(raw.look) || 0)) % 8,
  };
};

const BOT_NAMES = ['Gary', 'Linda', 'Kevin', 'Brenda', 'Todd', 'Susan', 'Craig', 'Pam'];

export function fillWithBots(seats: Seat[], total: number): Seat[] {
  const names = BOT_NAMES.filter((n) => !seats.some((s) => s.name === n));
  const full = [...seats];
  while (full.length < total) full.push({ name: names[full.length % names.length], bot: true, look: full.length });
  return full;
}

export class Lobby {
  private room: Room;
  private toGuest;
  private toHost;
  private guests = new Map<string, Member>();
  private hostPeer = '';
  private host?: HostSession;
  private guest?: GuestSession;
  private seat = -1;
  private closed = false;
  private timer = 0;

  constructor(readonly code: string, readonly hosting: boolean, private self: Member, private on: LobbyEvents) {
    // 'none': two tabs in one browser count as two players.
    this.room = joinRoom({ appId: APP, identity: 'none', relayConfig: { urls: RELAYS, redundancy: RELAYS.length } }, code);
    this.toGuest = this.room.makeAction<any>('host');
    this.toHost = this.room.makeAction<any>('guest');
    if (hosting) this.listenAsHost();
    else this.listenAsGuest();
  }

  // --- Hosting ---------------------------------------------------------------------

  private listenAsHost(): void {
    this.toHost.onMessage((message: FromGuest, { peerId }) => {
      if (message?.t === 'keys') this.host?.receive(peerId, message.keys);
      if (message?.t !== 'hello') return;
      if (!this.guests.has(peerId) && this.guests.size >= MAX_PLAYERS - 1) {
        this.tell(peerId, { t: 'full' });
        return;
      }
      this.guests.set(peerId, cleanMember(message.member));
      this.announce();
    });
    this.room.onPeerLeave(({ peerId }) => {
      this.host?.drop(peerId);
      if (this.guests.delete(peerId)) this.announce();
    });
    queueMicrotask(() => this.announce());
  }

  private tell(peer: string, message: FromHost): void {
    // A peer that just left makes the send fail. onPeerLeave deals with that.
    this.toGuest.send(message, { target: peer }).catch(() => undefined);
  }

  private announce(): void {
    if (this.closed) return;
    const members = [this.self, ...this.guests.values()];
    const playing = !!this.host;
    this.on.members(members, playing);
    for (const peer of this.guests.keys()) this.tell(peer, { t: 'lobby', members, playing });
  }

  start(totalSeats: number): void {
    const seats: Seat[] = [{ ...this.self, bot: false }];
    const peers = new Map<string, number>();
    for (const [peer, member] of this.guests) {
      peers.set(peer, seats.length);
      seats.push({ ...member, bot: false });
    }
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.host = new HostSession(fillWithBots(seats, totalSeats), peers, 0, seed, (peer, snap) => this.tell(peer, snap));
    for (const [peer, seat] of peers) this.tell(peer, { t: 'start', seat });
    this.announce();
    this.on.start(this.host);
  }

  /** Back to the waiting room after a match. */
  finish(): void {
    this.host = undefined;
    this.guest = undefined;
    this.seat = -1;
    if (this.hosting) this.announce();
  }

  // --- Joining ----------------------------------------------------------------------

  private listenAsGuest(): void {
    const hello = (target: string) => {
      this.toHost.send({ t: 'hello', member: this.self } satisfies FromGuest, { target }).catch(() => undefined);
    };
    this.room.onPeerJoin(({ peerId }) => hello(peerId));
    this.timer = window.setTimeout(() => {
      if (!this.hostPeer) this.close('Could not reach that room. Check the code and that your friend still has it open.');
    }, 40000);
    this.toGuest.onMessage((message: FromHost, { peerId }) => {
      if (this.hostPeer && peerId !== this.hostPeer) return;
      this.hostPeer = peerId;
      if (message.t === 'full') this.close('That room is full.');
      if (message.t === 'lobby') this.on.members(message.members, message.playing);
      if (message.t === 'start') {
        this.seat = message.seat;
        this.guest = undefined;
      }
      if (message.t !== 'snap' || this.seat < 0) return;
      if (this.guest) this.guest.receive(message);
      else if (message.items) {
        this.guest = new GuestSession(message, this.seat, (keys) => {
          this.toHost.send({ t: 'keys', keys } satisfies FromGuest, { target: this.hostPeer }).catch(() => undefined);
        });
        this.on.start(this.guest);
      }
    });
    this.room.onPeerLeave(({ peerId }) => {
      if (peerId === this.hostPeer) this.close('The host left, so the room closed.');
    });
  }

  close(reason = ''): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    void this.room.leave();
    if (reason) this.on.closed(reason);
  }
}
