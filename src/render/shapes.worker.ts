/** Unpacks the files of people, hands and things off to the side: each takes the page 10 to 30 ms, on a phone 100. */
import { hang } from './locks';
import { unpack } from './pack';
import { unpackThing } from './thingfile';

export type Packed = 'moulds' | 'thing';
export interface Unpacked { moulds: ReturnType<typeof unpack>; thing: ReturnType<typeof unpackThing> }

/** Also for the page itself, when the worker does not load. `key`: whose body it is, so its hair gets loose. */
export async function opened<K extends Packed>(kind: K, file: ArrayBuffer, key?: string): Promise<Unpacked[K]> {
  const raw = new Uint8Array(await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  if (kind === 'thing') return unpackThing(raw) as Unpacked[K];
  const made = unpack(raw);
  if (key) hang(key, made.body);
  return made as Unpacked[K];
}

if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self) self.onmessage = async ({ data: { id, kind, file, key } }: MessageEvent<{ id: number; kind: Packed; file: ArrayBuffer; key?: string }>) => {
  let made: Unpacked[Packed] | undefined;
  try { made = await opened(kind, file, key); } catch { /* A file cut short: it is fetched again. */ }
  const lists = kind === 'thing' ? [made] : Object.values(made ?? {});
  (self as unknown as Worker).postMessage({ id, made }, lists.flatMap((m) => Object.values(m ?? {}).map((a) => (a as Float32Array).buffer as ArrayBuffer)));
};
