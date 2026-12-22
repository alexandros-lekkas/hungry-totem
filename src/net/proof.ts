/**
 * How a guest knows who made the room, without a server or accounts: the code is worked out from the public half
 * of a key pair, and only the host has the other half. The host signs the line to each guest, so nobody can stand
 * in between and pass the proof on. Finding another key pair for the same code takes about eight million slow tries.
 */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PAIR = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };
const SLOW = 100000;

const bytes = (text: string) => new TextEncoder().encode(text);
const hex = (data: ArrayBuffer) => [...new Uint8Array(data)].map((v) => v.toString(16).padStart(2, '0')).join('');
const unhex = (text: string) => new Uint8Array((text.match(/../g) ?? []).map((v) => parseInt(v, 16)));

export interface Proof { key: string; sign: string }
interface Own { code: string; key: string; secret: CryptoKey }

export async function codeOf(key: string): Promise<string> {
  const from = await crypto.subtle.importKey('raw', unhex(key), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('hungry totem room'), iterations: SLOW }, from, 160);
  return Array.from(new Uint32Array(bits), (v) => LETTERS[v % LETTERS.length]).join('');
}

/** Rooms this tab made, the newest last. One is always ready, so pressing Play need not wait. */
const rooms: Own[] = [];
const SAVED = 'room';

async function prepare(): Promise<void> {
  const pair = await crypto.subtle.generateKey(PAIR, true, ['sign', 'verify']);
  const key = hex(await crypto.subtle.exportKey('raw', pair.publicKey));
  rooms.push({ code: await codeOf(key), key, secret: pair.privateKey });
}
export const codeReady = prepare();

export function newCode(): string {
  const room = rooms[rooms.length - 1];
  void prepare();
  // A host who reloads opens the same room again.
  void crypto.subtle.exportKey('jwk', room.secret).then((secret) => sessionStorage.setItem(SAVED, JSON.stringify({ code: room.code, key: room.key, secret }))).catch(() => undefined);
  return room.code;
}

async function own(code: string): Promise<Own | undefined> {
  const known = rooms.find((r) => r.code === code);
  if (known) return known;
  try {
    const saved = JSON.parse(sessionStorage.getItem(SAVED) ?? 'null');
    if (saved?.code !== code) return undefined;
    const room = { code, key: saved.key, secret: await crypto.subtle.importKey('jwk', saved.secret, PAIR, true, ['sign']) };
    rooms.unshift(room);
    return room;
  } catch {
    // Some browsers keep nothing. Then the room ends with the tab.
    return undefined;
  }
}

const said = (code: string, line: string) => bytes(`${code} ${line}`);

/** Gives nothing when this tab did not make the room. */
export async function prove(code: string, line: string): Promise<Proof | undefined> {
  const room = await own(code);
  return room && { key: room.key, sign: hex(await crypto.subtle.sign(SIGN, room.secret, said(code, line))) };
}

export async function proves(proof: unknown, code: string, line: string): Promise<boolean> {
  const { key, sign } = (proof ?? {}) as Partial<Proof>;
  if (!line || typeof key !== 'string' || typeof sign !== 'string' || !/^[0-9a-f]{130}$/.test(key) || !/^[0-9a-f]{128}$/.test(sign)) return false;
  try {
    const open = await crypto.subtle.importKey('raw', unhex(key), PAIR, false, ['verify']);
    return await crypto.subtle.verify(SIGN, open, unhex(sign), said(code, line)) && (await codeOf(key)) === code;
  } catch {
    return false;
  }
}

/**
 * What only the two ends of this connection share: the fingerprints of both certificates. Somebody in between has others.
 * Nothing when a side names more than one: that could be somebody else's next to their own.
 */
export function lineOf(connection?: Pick<RTCPeerConnection, 'localDescription' | 'remoteDescription'>): string {
  const prints = [connection?.localDescription, connection?.remoteDescription]
    .map((d) => [...new Set((d?.sdp ?? '').split(/\r\n|\r|\n/).filter((l) => /fingerprint/i.test(l)).map((l) => l.trim().toLowerCase()))]);
  return prints.every((p) => p.length === 1) ? prints.flat().sort().join(' ') : '';
}
