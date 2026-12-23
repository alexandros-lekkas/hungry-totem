/**
 * For when the host is gone: everything it knew, sealed, with the key cut into shares so that no guest can open it alone.
 * Pure tools. lobby.ts decides who gets what and when. The design is in docs/hill-climb/rejoin.md.
 */
export interface Share { x: number; y: string }

const hex = (data: Uint8Array) => [...data].map((v) => v.toString(16).padStart(2, '0')).join('');
const unhex = (text: string) => new Uint8Array((text.match(/../g) ?? []).map((v) => parseInt(v, 16)));
export const base64 = (data: Uint8Array) => {
  let text = '';
  for (let i = 0; i < data.length; i += 8192) text += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(text);
};
export const unbase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Half of the guests together, and with three or more never two alone: somebody may sit there with two tabs. */
export const needed = (guests: number) => Math.max(Math.min(3, guests), Math.ceil(guests / 2));

// --- Shamir's secret sharing, byte by byte, in the field of 256 elements that AES uses ---

function times(a: number, b: number): number {
  let out = 0;
  for (; b; b >>= 1) {
    if (b & 1) out ^= a;
    a = (a << 1) ^ (a & 128 ? 0x11b : 0);
  }
  return out;
}
/** a to the 254th is one over a. */
function inverse(a: number): number {
  let out = 1;
  for (let i = 0; i < 254; i++) out = times(out, a);
  return out;
}

export function split(secret: Uint8Array, shares: number, need: number): Share[] {
  const more = Array.from({ length: need - 1 }, () => crypto.getRandomValues(new Uint8Array(secret.length)));
  return Array.from({ length: shares }, (_, i) => {
    const x = i + 1;
    return { x, y: hex(secret.map((s, at) => [...more].reverse().reduce((sum, c) => times(sum, x) ^ times(c[at], x), 0) ^ s)) };
  });
}

/** With too few or wrong shares it gives a key that opens nothing. */
export function join(shares: Share[]): Uint8Array {
  const parts = shares.map(({ x, y }) => ({ x, y: unhex(y) }));
  return Uint8Array.from({ length: parts[0]?.y.length ?? 0 }, (_, at) => parts.reduce((sum, a) => {
    const weight = parts.reduce((w, b) => (a === b ? w : times(w, times(b.x, inverse(a.x ^ b.x)))), 1);
    return sum ^ times(a.y[at], weight);
  }, 0));
}

export const cleanShare = (s: unknown): Share | undefined => {
  const { x, y } = (s ?? {}) as Partial<Share>;
  return Number.isInteger(x) && x! > 0 && x! < 256 && typeof y === 'string' && /^[0-9a-f]{64}$/.test(y) ? { x: x!, y } : undefined;
};

// --- The seal --------------------------------------------------------------------------------------------

/** A whole match is 70 to 200 KB. A few bytes can be made to unfold into a thousand times as many. */
const MOST_OPEN = 4_000_000;
async function through(data: Uint8Array, by: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const from = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(by as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (let next = await from.read(); !next.done; next = await from.read()) {
    size += next.value.length;
    if (size > MOST_OPEN) {
      void from.cancel().catch(() => undefined);
      throw new Error('too big');
    }
    parts.push(next.value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
export const squeeze = (text: string) => through(new TextEncoder().encode(text), new CompressionStream('deflate-raw'));
export const unsqueeze = async (data: Uint8Array) => new TextDecoder().decode(await through(data, new DecompressionStream('deflate-raw')));

export const freshKey = () => crypto.getRandomValues(new Uint8Array(32));
const aes = (key: Uint8Array, use: KeyUsage) => crypto.subtle.importKey('raw', key as Uint8Array<ArrayBuffer>, 'AES-GCM', false, [use]);

export async function seal(text: string, key: Uint8Array): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const closed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key, 'encrypt'), (await squeeze(text)) as Uint8Array<ArrayBuffer>));
  const all = new Uint8Array(12 + closed.length);
  all.set(iv);
  all.set(closed, 12);
  return base64(all);
}

/** Gives nothing when the key is wrong or the seal is broken. */
export async function unseal(sealed: string, key: Uint8Array): Promise<string | undefined> {
  try {
    const all = unbase64(sealed);
    return await unsqueeze(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await aes(key, 'decrypt'), all.slice(12))));
  } catch {
    return undefined;
  }
}
