// Cloudflare's relay (TURN) for friends whose networks allow no direct line, and the guard that keeps it inside the free share.
// Free are 1,000 GB a month for the whole account. Beyond that it costs, and Cloudflare has no limit of its own, so whatever is not known counts as no.
// Kept are only numbers: accesses given (by day and share, see `share` in worker.js) and what Cloudflare has counted. Never an access, never a sender.
const GB = 1e9, MINUTE = 60_000;
export const ICE = {
  /** From here on nobody gets access. What Cloudflare counts is the whole account, so the live site and staging count together. */
  month: 450 * GB, day: 60 * GB,
  /** From here on the key itself goes, and the relay is off until somebody makes a new one. 500 GB is what was promised; so much in one day is no game. */
  end: 500 * GB, endDay: 150 * GB,
  /** A count older than this is none. */
  stale: 120 * MINUTE,
  /** An access lasts so many seconds: longer than an evening. */
  ttl: 14_400,
};
const API = 'https://api.cloudflare.com/client/v4';
/** Days, as in Cloudflare's own examples. The last 31, so it does not matter on which day their month begins. */
const USED = `query($account: String!, $from: Date!, $today: Date!) { viewer { accounts(filter: { accountTag: $account }) {
  month: callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $from }) { sum { egressBytes } }
  day: callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $today }) { sum { egressBytes } }
} } }`;
const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
const soon = () => AbortSignal.timeout(5000);

/** What Cloudflare counted in 31 days and today, in bytes. Throws when it does not say. */
export async function used(env, get = fetch, now = Date.now()) {
  const res = await get(`${API}/graphql`, {
    method: 'POST', signal: soon(), headers: { authorization: `Bearer ${env.TURN_WATCH_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query: USED, variables: { account: env.CF_ACCOUNT_ID, from: dayOf(now - 30 * 864e5), today: dayOf(now) } }),
  });
  const { data, errors } = await res.json();
  const account = data?.viewer?.accounts?.[0];
  if (!res.ok || errors?.length || !Array.isArray(account?.month) || !Array.isArray(account.day)) throw new Error('the relay has no count');
  const [month, day] = [account.month, account.day].map((rows) => rows.reduce((sum, r) => sum + r.sum.egressBytes, 0));
  if (!Number.isFinite(month) || !Number.isFinite(day)) throw new Error('the relay has no count');
  return { month, day };
}
/** The end of the relay: nobody gets access any more, and Cloudflare turns away what was given, though not at once. Needs a token that may do only this. */
export async function deleteKey(env, get = fetch) {
  const said = [];
  // The second is the old name of the first, until September 2027.
  for (const at of ['realtime', 'calls']) {
    const res = await get(`${API}/accounts/${env.CF_ACCOUNT_ID}/${at}/turn_keys/${env.TURN_KEY_ID}`, { method: 'DELETE', signal: soon(), headers: { authorization: `Bearer ${env.TURN_DELETE_TOKEN}` } });
    if (res.ok) return;
    said.push(res.status);
  }
  // Both 404: it is gone already.
  if (said.some((s) => s !== 404)) throw new Error(`the relay's key is still there: ${said}`);
}
/** Every 15 minutes (`triggers` in wrangler.jsonc). An error shows in the Worker's own list, and after two hours of them nobody gets access. */
export async function watch(env, store, get = fetch, now = Date.now()) {
  if (!env.TURN_KEY_ID) return;
  const bytes = await used(env, get, now);
  await store.iceCounted(bytes, now);
  if (bytes.month >= ICE.end || bytes.day >= ICE.endDay) await deleteKey(env, get);
}

/** Few servers, because every one more makes the search slower: the quick way, one through walls that let only the web pass, and one that looks like the web. */
const WAYS = [/^turn:[^?]+:3478\?transport=udp$/, /^turn:[^?]+:(80|443)\?transport=tcp$/, /^turns:[^?]+:443\?transport=tcp$/];
const few = (servers) => servers.filter((s) => s?.username && s.credential).slice(0, 1).map(({ urls, username, credential }) => ({
  urls: WAYS.map((way) => [urls].flat().find((u) => way.test(u))).filter(Boolean), username, credential,
})).filter((s) => s.urls.length);

let asked = -Infinity;
/** The servers for one page, or none: then it plays as it would without a relay. */
export async function hand(env, store, group, get = fetch, now = Date.now()) {
  // Without the token that ends it, it does not begin.
  if (!env.TURN_KEY_ID || !env.TURN_KEY_SECRET || !env.TURN_DELETE_TOKEN) return [];
  try {
    let may = await store.iceGive(group, now);
    // Just put up, or the clock of Cloudflare missed its times: count now, though not for everybody who asks.
    if (may === 'stale' && now - asked > MINUTE) {
      asked = now;
      await watch(env, store, get, now);
      may = await store.iceGive(group, now);
    }
    if (may !== 'ok') return [];
    const res = await get(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST', signal: soon(), headers: { authorization: `Bearer ${env.TURN_KEY_SECRET}`, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: ICE.ttl }),
    });
    return res.ok ? few((await res.json()).iceServers) : [];
  } catch { return []; }
}
