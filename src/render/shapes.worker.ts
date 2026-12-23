/** Unpacks the files of people, hands and things off to the side: each takes the page 10 to 30 ms, on a phone 100. */
import { unpack } from './pack';
import { unpackThing } from './thingfile';

export type Packed = 'moulds' | 'thing';
export interface Unpacked { moulds: ReturnType<typeof unpack>; thing: ReturnType<typeof unpackThing> }

/** Also for the page itself, when the worker does not load. */
export async function opened<K extends Packed>(kind: K, file: ArrayBuffer): Promise<Unpacked[K]> {
  const raw = new Uint8Array(await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  return (kind === 'thing' ? unpackThing(raw) : unpack(raw)) as Unpacked[K];
}

if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self) self.onmessage = async ({ data: { id, kind, file } }: MessageEvent<{ id: number; kind: Packed; file: ArrayBuffer }>) => {
  let made: Unpacked[Packed] | undefined;
  try { made = await opened(kind, file); } catch { /* A file cut short: it is fetched again. */ }
  const lists = kind === 'thing' ? [made] : Object.values(made ?? {});
  (self as unknown as Worker).postMessage({ id, made }, lists.flatMap((m) => Object.values(m ?? {}).map((a) => (a as Float32Array).buffer as ArrayBuffer)));
};
