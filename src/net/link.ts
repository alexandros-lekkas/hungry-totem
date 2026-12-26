/**
 * The line between browsers. Two ways to send: `tell` always arrives, in order. `toss` may get lost, so
 * one lost message never holds up the ones behind it.
 */
import { getRelaySockets, joinRoom, type Room } from 'trystero';
import { note } from '../note';
import { setClock } from './clock';
import { hasIce, iceSoon, wayOf, withIce } from './ice';
import { lineOf, prove, proves } from './proof';
import { freshStart } from './stale';
import { Loud } from './wire';

export interface LinkEvents {
  joined(peer: string): void;
  /** For guests: this one has proved to be who made the room. Nobody else is to be believed, or told anything. */
  host(peer: string): void;
  left(peer: string): void;
  told(peer: string, message: unknown): void;
  tossed(peer: string, message: Uint8Array): void;
  /** Nobody can be reached: `relays` when the internet or every relay is down, `peer` when a friend's network refuses. */
  failed(why: 'relays' | 'peer'): void;
  /** Somebody answered a while ago, and there is still no line to them. It may yet come about. */
  stuck?(): void;
  /** After `relays`: one of them answers now. */
  back?(): void;
}

export interface Link {
  tell(peer: string, message: object): void;
  toss(peer: string, message: Uint8Array): void;
  close(): void;
  /** Gives up the line to one of them. The room finds them anew by itself. */
  drop?(peer: string): void;
  /** Do they host by now? If so, `host` is called. A few times for each line, then it is silent. */
  ask?(peer: string): void;
  /** From now on I host. The lines stay as they are, and everybody on them gets my proof. */
  lead?(): void;
  /** Somebody has answered and the line to them is being made. On a busy phone that alone can take ten seconds. */
  making?(): boolean;
  /** For how many ms a relay has been open. 0 while there is none. */
  up?(): number;
  /** For voice chat, which goes straight between all browsers. */
  readonly room?: Room;
}
export type Connect = (code: string, hosting: boolean, on: LinkEvents) => Link;

/**
 * Public relays that introduce browsers to each other. They never see the game itself.
 * The eight fastest of Trystero's thirty on 22 Dec 2026, each asked twice from connecting to hearing itself:
 * 140 to 450 ms. Seven of the thirty were down. More than a few have to fail before anyone notices.
 */
export const RELAYS = [
  'wss://relay.snort.social', 'wss://nostrelay.circum.space', 'wss://nostr.sathoarder.com', 'wss://nostr.hifish.org',
  'wss://nostr.azzamo.net', 'wss://relay.minibolt.info', 'wss://relay.primal.net', 'wss://relay.mostro.network',
];
/**
 * Pages with another name never meet. So leave it when the game changes: `BUILD` keeps other versions out of a match already, and
 * then the old page hears of it and gets the new one. Raise the number only when `hello`, `old` or the proof change shape.
 */
export const APP = 'hungry-totem.aflekkas.com/15';

/** Bigger than any honest message. */
const MOST_BYTES = 32768;
/** Eight players, pages that have just been reloaded, and people who only listen from the menu. */
const MOST_LINES = 32;
/** The lossy channel has the same number on both sides, so neither has to announce it. */
const CHANNEL = 77;
/** A busy phone takes ten seconds to make a line. After this it is more likely that a network does not allow it. */
const SLOW = 12000;
/** This much still waiting to go out means the line is full. The next snapshot replaces this one anyway. */
const FULL = 24000;

export const connect: Connect = (code, hosting, on) => {
  /** Every line of this room, to tell one that is coming up from one nobody has answered. */
  const lines = new Set<RTCPeerConnection>();
  /** Those at whose end somebody has said who they are. */
  const met = new WeakSet<RTCPeerConnection>();
  /** Since when nobody new has come, and whether this room is shut. */
  let latest = 0;
  let shut = false;
  /** For the log, once for each room: no line came about, and whether there was a relay to help. */
  let told = false;
  const noLine = () => {
    if (!told) note('line', { way: 'failed', had: hasIce() });
    told = true;
  };
  class Line extends RTCPeerConnection {
    constructor(private config?: RTCConfiguration) {
      super(withIce(config));
      lines.add(this);
    }
    private sought = false;
    /** From here on the browser looks for ways, so this is the last moment for the relay. The library makes some lines long before anybody comes. */
    async setLocalDescription(to?: RTCLocalSessionDescriptionInit): Promise<void> {
      const soon = this.sought ? undefined : iceSoon();
      this.sought = true;
      if (soon) {
        await soon;
        if (hasIce() && this.signalingState !== 'closed') this.setConfiguration(withIce(this.config));
      }
      return super.setLocalDescription(to);
    }
    private asked = false;
    since = 0;
    setRemoteDescription(to: RTCSessionDescriptionInit): Promise<void> {
      const from = performance.now();
      if (!this.asked) setTimeout(() => { if (!shut && !met.has(this) && latest < from) { noLine(); on.stuck?.(); } }, SLOW);
      this.asked = true;
      this.since ||= from;
      return super.setRemoteDescription(to);
    }
  }
  freshStart();
  // 'none': two tabs in one browser count as two players.
  const room = joinRoom({
    appId: APP, identity: 'none', maxUsers: MOST_LINES, maxReceiveBytes: MOST_BYTES, rtcPolyfill: Line as typeof RTCPeerConnection,
    relayConfig: { urls: RELAYS, redundancy: RELAYS.length, warnOnRelayFailure: false },
  }, code);
  const said = room.makeAction<any>('said');
  const spare = room.makeAction<any>('spare');
  /** A guest asks with nothing in it. The host answers with proof. */
  const proof = room.makeAction<any>('proof');
  const tries = new Map<string, number>();
  const asks = new Map<string, number>();
  const line = (peer: string) => lineOf(room.getPeers()[peer]?.connection ?? undefined);
  const show = (peer: string) => {
    const mine = line(peer);
    void prove(code, mine).then((p) => { if (p && mine) quietly(proof.send(p, { target: peer })); });
  };
  proof.onMessage((message: unknown, { peerId }: { peerId: string }) => {
    const nth = (tries.get(peerId) ?? 0) + 1;
    tries.set(peerId, nth);
    // Checking takes a moment, so nobody gets to ask for it all day.
    if (nth > 5) return;
    const mine = line(peerId);
    const asks = !message || typeof message !== 'object' || !Object.keys(message).length;
    if (asks && hosting) show(peerId);
    else if (!asks) void proves(message, code, mine).then((yes) => { if (yes && mine === line(peerId)) on.host(peerId); });
  });
  const counts = new Map<string, Loud>();
  /** False once this line has been cut for sending without end. */
  const calm = (peer: string): boolean => {
    let loud = counts.get(peer);
    if (!loud) counts.set(peer, (loud = new Loud()));
    if (loud.ok(performance.now())) return true;
    room.getPeers()[peer]?.connection?.close();
    return false;
  };
  const channels = new Map<string, RTCDataChannel>();
  const got = (peer: string, data: unknown) => {
    if (!calm(peer)) return;
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data instanceof Uint8Array ? data : undefined;
    if (bytes && bytes.length <= MOST_BYTES) on.tossed(peer, bytes);
  };
  said.onMessage((message: unknown, { peerId }: { peerId: string }) => { if (calm(peerId)) on.told(peerId, message); });
  spare.onMessage((message: unknown, { peerId }: { peerId: string }) => got(peerId, message));

  room.onPeerJoin(({ peerId }) => {
    try {
      const channel = room.getPeers()[peerId]?.connection?.createDataChannel('fast', { negotiated: true, id: CHANNEL, ordered: false, maxRetransmits: 0 });
      if (channel) {
        channel.binaryType = 'arraybuffer';
        channel.onmessage = (e) => got(peerId, e.data);
        channels.set(peerId, channel);
      }
    } catch {
      // The sure way works too, only less smoothly.
    }
    tries.delete(peerId);
    asks.delete(peerId);
    const made = room.getPeers()[peerId]?.connection;
    if (made) {
      met.add(made);
      const ms = made instanceof Line && made.since ? Math.round(performance.now() - made.since) : undefined;
      // The first way found is not always the one it stays with.
      setTimeout(() => void wayOf(made).then((way) => { if (way) note('line', { way, ms, had: hasIce() }); }, () => undefined), 3000);
    }
    latest = performance.now();
    on.joined(peerId);
    // A host asks too: two can believe that they run the same match.
    quietly(proof.send({}, { target: peerId }));
  });
  room.onPeerLeave(({ peerId }) => {
    channels.delete(peerId);
    counts.delete(peerId);
    on.left(peerId);
  });
  room.onError((error) => {
    if (error.code === 'relay-failed') miss();
    if (error.code === 'peer-connect-failed') {
      noLine();
      on.failed('peer');
    }
  });

  // With a new line every relay is asked again, with the right time.
  void setClock(() => { for (const s of Object.values(getRelaySockets())) s?.close(); });
  // The library goes on trying by itself, and at once when the page is seen again.
  const began = performance.now();
  let opened = 0;
  let missed = false;
  const miss = () => {
    if (missed) return;
    missed = true;
    on.failed('relays');
  };
  const look = () => {
    if (Object.values(getRelaySockets()).some((s) => s?.readyState === WebSocket.OPEN)) {
      opened = performance.now();
      return missed ? on.back?.() : undefined;
    }
    // First: whoever hears of it may close this line.
    online = setTimeout(look, 500);
    if (performance.now() - began > 6900) miss();
  };
  let online = setTimeout(look, 500);

  // A peer that just left makes a send fail. onPeerLeave deals with that.
  const quietly = (sent: Promise<void>) => void sent.catch(() => undefined);
  return {
    room,
    tell: (peer, message) => quietly(said.send(message, { target: peer })),
    toss(peer, message) {
      const channel = channels.get(peer);
      if (channel?.readyState !== 'open') return quietly(spare.send(message, { target: peer }));
      if (channel.bufferedAmount > FULL) return;
      try {
        channel.send(message as Uint8Array<ArrayBuffer>);
      } catch {
        // Closing. The room will say so.
      }
    },
    drop(peer) {
      const line = room.getPeers()[peer]?.connection;
      line?.close();
      // Closing it oneself is no news to the browser, but the room has to hear of it.
      line?.dispatchEvent(new Event('connectionstatechange'));
    },
    ask(peer) {
      const nth = (asks.get(peer) ?? 0) + 1;
      asks.set(peer, nth);
      // They answer five in all, and one was asked when we met.
      if (nth < 4) quietly(proof.send({}, { target: peer }));
    },
    lead() {
      hosting = true;
      for (const peer of Object.keys(room.getPeers())) show(peer);
    },
    up: () => (opened ? performance.now() - opened : 0),
    making() {
      for (const l of lines) if (l.connectionState === 'closed') lines.delete(l);
      return [...lines].some((l) => l.remoteDescription && (l.connectionState === 'new' || l.connectionState === 'connecting' || (l.connectionState === 'connected' && !met.has(l))));
    },
    close() {
      shut = true;
      clearTimeout(online);
      void room.leave();
    },
  };
};
