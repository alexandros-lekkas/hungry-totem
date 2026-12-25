/**
 * Cloudflare's relay, for friends whose networks let no direct line through: two on mobile data, say. Our Worker hands out access (deploy/ice.js).
 * The browser takes the direct way wherever there is one. No answer, for whatever reason, means no relay, and all else as before.
 */
const FRESH = 2 * 36e5;
/** Without a new answer the old one does until here. Cloudflare ends it after four hours. */
const LASTS = 3.5 * 36e5;
/** After a no it is asked again, but not all day. */
const AGAIN = 6e4;
/** So long a new line waits for the answer. Without a relay from the start it would need a second try. */
const WAIT = 1500;
let servers: RTCIceServer[] = [];
let asked = -Infinity;
let gotAt = -Infinity;
let asking: Promise<void> | undefined;
const now = () => performance.now();

/** Sees to it that the relay is known and lasts for an evening. Costs nothing when it is. */
export function askIce(): void {
  if (asking || now() - asked < (servers.length ? FRESH : AGAIN)) return;
  asked = now();
  asking = (async () => {
    try {
      const res = await fetch('/ice', { signal: AbortSignal.timeout(8000) });
      const said = res.ok ? await res.json() as { iceServers?: RTCIceServer[] } : {};
      const got = Array.isArray(said.iceServers) ? said.iceServers : [];
      if (got.length) gotAt = asked;
      if (got.length || asked - gotAt > LASTS) servers = got;
    } catch {
      // Offline, or somewhere without our Worker.
    }
    asking = undefined;
  })();
}
/** Something to wait for, or nothing: then a line goes on at once. */
export function iceSoon(): Promise<unknown> | undefined {
  askIce();
  const left = WAIT - (now() - asked);
  if (!asking || servers.length || left <= 0) return undefined;
  return Promise.race([asking, new Promise((done) => setTimeout(done, left))]);
}
export const hasIce = (): boolean => servers.length > 0;

/** For tests, `?test&relay`: nothing but the relay, even where a direct line would do. */
const only = typeof location !== 'undefined' && /[?&]test\b/.test(location.search ?? '') && /[?&]relay\b/.test(location.search ?? '');
/** A line's settings with the relay in them. One of the library's four ways to learn one's own address is enough then: each server more makes the search slower. */
export const withIce = (config: RTCConfiguration = {}): RTCConfiguration => ({
  ...config, ...(only && { iceTransportPolicy: 'relay' as const }),
  ...(servers.length && { iceServers: [...(config.iceServers ?? []).slice(0, 1), ...servers] }),
});

/** Which way a line goes, for the log. Only that: the addresses stay here. */
export async function wayOf(line: Pick<RTCPeerConnection, 'getStats'>): Promise<'direct' | 'relay' | undefined> {
  const all = new Map<string, Record<string, unknown>>();
  (await line.getStats()).forEach((s: Record<string, unknown> & { id: string }) => all.set(s.id, s));
  const list = [...all.values()];
  const chosen = list.find((s) => s.type === 'transport' && s.selectedCandidatePairId)?.selectedCandidatePairId as string | undefined;
  // Firefox says `selected`, and older ones only that it works.
  const pairs = list.filter((s) => s.type === 'candidate-pair');
  const pair = (chosen && all.get(chosen)) || pairs.find((s) => s.selected) || pairs.find((s) => s.nominated && s.state === 'succeeded');
  const ends = pair ? [pair.localCandidateId, pair.remoteCandidateId].map((id) => all.get(id as string)?.candidateType) : [];
  return ends[0] ? (ends.includes('relay') ? 'relay' : 'direct') : undefined;
}

/** Play, Host a game, a code, back into a room: whoever presses one of these soon needs a line. */
const ROOMS = '#host, #make, #joiner, #rejoin';
// Not for everybody who only looks at the page: there are so many a day. With a room in the address at once, and else on the way to one.
if (typeof document !== 'undefined' && typeof location !== 'undefined') {
  if (/^#[a-z]{5}$/i.test(location.hash ?? '')) askIce();
  document.addEventListener?.('click', (e) => { if ((e.target as Element | null)?.closest?.(ROOMS)) askIce(); }, true);
  // Somebody comes back to the page after hours.
  document.addEventListener?.('visibilitychange', () => { if (!document.hidden && servers.length) askIce(); });
}
