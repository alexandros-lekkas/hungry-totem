/**
 * Phones that freeze, in one process on a pretend clock. A frozen page does nothing at all: its own timers stand still and run the
 * moment it wakes, as WebKit does it. Its line is dead for the others after ten seconds (five until the browser sees it, five more
 * in Trystero), and its relays answer again only a moment after it wakes.
 */
// @ts-expect-error: the game itself knows nothing of node.
import { AsyncLocalStorage } from 'node:async_hooks';
import { vi } from 'vitest';
import type { Connect, LinkEvents } from '../src/net/link';
import { Lobby, type LobbyEvents, type Member } from '../src/net/lobby';
import { GuestSession, HostSession, type Session } from '../src/net/session';
import { TICK, idleInput } from '../src/sim/game';
import { setMovable } from '../src/sim/island';
import { propSolids } from '../src/sim/props';
import { sealed } from './sealing';

const CODE = 'ABCDE';
/** Until a relay answers after a page opens or wakes, and until two who are both there have found each other. */
const RELAY = 1500, FIND = 700;
const DEAD = 10000, SEEN = 5000;
const here = new AsyncLocalStorage<Phone>();

/** Everything a page does itself waits while it is frozen. Call after the pretend clock is on. */
export function ownClocks(): void {
  const set = globalThis.setTimeout, clear = globalThis.clearTimeout;
  vi.stubGlobal('setTimeout', (run: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
    const phone = here.getStore();
    if (!phone) return set(run, ms, ...a);
    const id = set(() => phone.does(() => run(...a), Number(id)), ms);
    return id;
  });
  vi.stubGlobal('clearTimeout', (id: number) => {
    clear(id);
    const phone = here.getStore();
    if (phone) phone.owed = phone.owed.filter((o: { id: number }) => o.id !== Number(id));
  });
}

interface Page { on: LinkEvents; hosting: boolean; phone: Phone; since: number }
export class Air {
  delay = 40;
  pages = new Map<string, Page>();
  /** Lines that are up, by both names. A page that slept too long still believes in its end. */
  lines = new Map<string, { from: Page; to: Page; dead: boolean }>();
  phones: Phone[] = [];
  private order = new Map<string, number>();

  private key = (a: string, b: string) => [a, b].sort().join();
  join = (phone: Phone): Connect => (_code, hosting, on) => {
    const me: Page = { on, hosting, phone, since: performance.now() };
    const { name } = phone;
    this.pages.set(name, me);
    const other = (peer: string) => {
      const line = this.lines.get(this.key(name, peer));
      return line && !line.dead && (line.from === me || line.to === me) ? (line.from === me ? line.to : line.from) : undefined;
    };
    const send = (peer: string, sure: boolean, arrive: (on: LinkEvents) => void) => {
      const to = other(peer);
      if (!to || (!sure && to.phone.asleep)) return;
      const at = Math.max(performance.now() + this.delay, (this.order.get(name + peer) ?? 0) + (sure ? 0.01 : 0));
      if (sure) this.order.set(name + peer, at);
      here.exit(() => setTimeout(() => { if (other(peer) === to) to.phone.does(() => { if (this.pages.get(peer) === to) arrive(to.on); }); }, at - performance.now()));
    };
    return {
      tell: (peer, message) => { const text = JSON.stringify(message); if (text.length <= 32768) send(peer, true, (to) => to.told(name, JSON.parse(text))); },
      toss: (peer, message) => { const copy = message.slice(); send(peer, false, (to) => to.tossed(name, copy)); },
      drop: (peer) => this.cut(name, peer, true),
      lead: () => { me.hosting = true; for (const { name: peer } of this.phones) if (peer !== name) send(peer, true, (to) => to.host(name)); },
      making: () => false,
      up: () => Math.max(0, performance.now() - Math.max(me.since, phone.woke) - RELAY),
      close: () => { if (this.pages.get(name) === me) this.pages.delete(name); for (const { name: peer } of this.phones) if (this.lines.has(this.key(name, peer))) this.cut(name, peer, false); },
    };
  };
  /** One end closes it. The other hears of it, if the page runs and the line still stood. */
  private cut(a: string, b: string, tell: boolean): void {
    const line = this.lines.get(this.key(a, b));
    if (!line) return;
    this.lines.delete(this.key(a, b));
    const end = (name: string) => (line.from.phone.name === name ? line.from : line.to);
    const gone = (name: string, peer: string) => end(name).phone.does(() => { if (this.pages.get(name) === end(name)) end(name).on.left(peer); });
    if (tell) gone(a, b);
    if (!line.dead) here.exit(() => setTimeout(() => gone(b, a), this.delay));
  }
  /** Ten seconds asleep: the others give up the line. Whoever slept sees it only a while after waking. */
  slept(phone: Phone): void {
    for (const line of this.lines.values()) {
      if (line.dead || (line.from.phone !== phone && line.to.phone !== phone)) continue;
      line.dead = true;
      const other = line.from.phone === phone ? line.to : line.from;
      other.phone.does(() => { if (this.pages.get(other.phone.name) === other) other.on.left(phone.name); });
    }
  }
  sees(phone: Phone): void {
    for (const [key, line] of this.lines) {
      if (!line.dead) continue;
      const me = line.from.phone === phone ? line.from : line.to.phone === phone ? line.to : undefined;
      if (!me) continue;
      this.lines.delete(key);
      phone.does(() => { if (this.pages.get(phone.name) === me) me.on.left((line.from === me ? line.to : line.from).phone.name); });
    }
  }
  /** Who is there, awake and on a relay finds the others. */
  look(): void {
    const now = performance.now();
    const ready = [...this.pages.values()].filter((p) => !p.phone.asleep && now - Math.max(p.since, p.phone.woke) > RELAY + FIND);
    for (const a of ready) for (const b of ready) {
      if (a.phone.name >= b.phone.name || this.lines.has(this.key(a.phone.name, b.phone.name))) continue;
      this.lines.set(this.key(a.phone.name, b.phone.name), { from: a, to: b, dead: false });
      for (const [me, to] of [[a, b], [b, a]]) {
        me.phone.does(() => me.on.joined(to.phone.name));
        if (to.hosting) here.exit(() => setTimeout(() => { if (this.lines.get(this.key(a.phone.name, b.phone.name))?.from === a) me.phone.does(() => me.on.host(to.phone.name)); }, 2 * this.delay));
      }
    }
  }
}

export class Phone {
  asleep = false;
  woke = -1e9;
  owed: { id: number; run: () => void }[] = [];
  session?: Session;
  lobby!: Lobby;
  /** What stands on the screen, and since when. */
  screen = '';
  says = '';
  finished = false;
  log: string[] = [];
  members: Member[] = [];
  private slept = 0;

  constructor(readonly air: Air, readonly name: string, hosting: boolean) {
    air.phones.push(this);
    this.does(() => {
      const on: LobbyEvents = {
        members: (list, playing, called) => {
          this.members = list;
          this.says = this.lobby?.hosting ?? hosting ? '' : called ? '' : playing ? 'A match is on' : 'Waiting for the host to start';
          if (!playing && !(this.lobby?.hosting ?? hosting)) this.session = undefined;
        },
        start: (s) => { this.session = s; this.says = ''; },
        closed: (why) => { this.says = `OUT: ${why}`; this.session = undefined; },
        waiting: () => { this.says = 'Waiting for your friend to come back'; },
        slow: () => { this.says = 'No answer yet'; },
        cut: (off) => { this.says = off ? 'Getting online' : this.lobby.hosting ? '' : 'Finding your friend'; },
        keep: () => undefined,
      };
      this.says = hosting ? '' : 'Finding your friend';
      this.lobby = new Lobby(CODE, hosting, { name, look: 1 }, on, air.join(this), `key-${name}`);
    });
  }
  /** Now, or when it wakes. */
  does(run: () => void, id = -1): void {
    if (this.asleep) this.owed.push({ id, run });
    else here.run(this, run);
  }
  sleep(): void {
    this.asleep = true;
    this.slept = performance.now();
    here.exit(() => setTimeout(() => { if (this.asleep && performance.now() - this.slept >= DEAD - 1) this.air.slept(this); }, DEAD));
  }
  wake(): void {
    this.asleep = false;
    this.woke = performance.now();
    while (this.owed.length) here.run(this, this.owed.shift()!.run);
    // main.ts, startTicker
    if (this.woke - this.slept > 12000) here.run(this, () => this.lobby.wake());
    here.exit(() => setTimeout(() => { if (!this.asleep) this.air.sees(this); }, SEEN));
  }
  get place(): string {
    if (this.says.startsWith('OUT')) return this.says;
    const { session } = this;
    if (!session) return this.says || (this.lobby.hosting ? `room of ${this.members.length}` : '...');
    if (session.world.phase === 'over') return `results${this.lobby.hosting ? ' (host)' : ''}`;
    const { awaited } = this.lobby;
    const alone = !!(this.lobby as unknown as { alone?: object }).alone;
    return alone ? 'ALONE with computers' : awaited ? `match stands, waits for ${awaited}` : `match${this.lobby.hosting ? ' (host)' : ''}`;
  }
  tick(): void {
    if (this.asleep) return;
    here.run(this, () => {
      const { session } = this;
      if (session) {
        if (session instanceof HostSession) setMovable(propSolids(session.game.world.props));
        if (this.lobby.hosting || !this.lobby.awaited) session.tick({ ...idleInput(), here: true });
        session.frame(1);
      }
    });
  }
}
export { CODE, GuestSession, HostSession };

export async function flow(air: Air, seconds: number, each?: (t: number) => void): Promise<void> {
  for (let t = 0; t < seconds - 1e-6; t += 0.25) {
    for (let k = 0; k < 15; k++) {
      for (const p of air.phones) p.tick();
      vi.advanceTimersByTime(TICK * 1000);
    }
    air.look();
    await sealed();
    each?.(t + 0.25);
  }
}
