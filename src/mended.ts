import type { Session } from './net/session';

/**
 * Same island, same body: the line was mended or somebody else runs the match now, and nothing has to be built again.
 * Not when the results are up and the match goes on after all, from what was kept a moment before the end.
 */
export const mended = (old: Pick<Session, 'me' | 'world'>, next: Pick<Session, 'me' | 'world'>, finished: boolean) =>
  old.me === next.me && old.world.map === next.world.map && next.world.time > old.world.time - 60
  && !(finished && next.world.phase !== 'over');
