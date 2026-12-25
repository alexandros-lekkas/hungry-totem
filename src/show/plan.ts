/** The host writes the show: once, after the match, a few milliseconds at a time. */
import { Track, calmly, type Moment } from '../reel/moments';
import { spared } from '../reel/spared';
import type { Tape } from '../reel/tape';
import type { World } from '../sim/game';
import { OUTCOME, type Show } from '../sim/show';
import type { Act } from '../sim/weight';
import { chooseNumbers } from './numbers';
import { candidates, pickAwards, remember, revealOf, type Candidate, type Night } from './awards';

export async function plan(tape: Tape, acts: readonly Act[], world: World, night: Night, pause?: () => Promise<void>): Promise<{ show: Show; found: Candidate[]; track: Track; all: Moment[] } | undefined> {
  const track = tape.laid() ?? await Track.from(tape, pause);
  if (!track.told || track.length < 200) return undefined;
  const all = await calmly(track, pause);
  await pause?.();
  const found = await candidates(track, all, pause);
  const reveal = spared('the reveal', () => revealOf(track, all, acts));
  const shown = reveal ? [reveal.by, ...(reveal.to >= 0 ? [reveal.to] : [])] : [];
  const awards = pickAwards(found, world.players, night, 3, shown, reveal?.film, track.killer);
  if (!awards.length) return undefined;
  night.titles.push(...awards.map((a) => a.title));
  night.titles.splice(0, night.titles.length - 24);
  remember(night, [...shown, ...awards.map((a) => a.who)].map((i) => world.players[i].name));
  const over = track.time(track.over);
  return { track, all, found, show: { start: over + OUTCOME, ...(reveal && { reveal }), awards, numbers: chooseNumbers(found, world.players.length, awards) } };
}
