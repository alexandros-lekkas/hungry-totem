import { BASSES, BONES, IRONS, ORGANS, SHELLS, SQUEEZES, STONES, TINES, WOODS } from './instruments';

const HAVE: Record<string, readonly number[]> = { wood: WOODS, bass: BASSES, shell: SHELLS, tine: TINES, stone: STONES, squeeze: SQUEEZES, organ: ORGANS, bone: BONES, iron: IRONS };
/** Which recording to use for a note, and how fast to play it. */
export function voicing(play: string, note?: number): { name: string; rate: number } {
  if (note === undefined) return { name: play, rate: 1 };
  if (play === 'flute-hold') return { name: play, rate: 2 ** ((note - 69) / 12) };
  const near = HAVE[play].reduce((a, b) => (Math.abs(b - note) < Math.abs(a - note) ? b : a));
  return { name: `${play}-${near}`, rate: 2 ** ((note - near) / 12) };
}
