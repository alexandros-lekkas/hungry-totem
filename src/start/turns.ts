/** The films on the card where three at once are too many (pages.ts): each once through, then the next. The others show their last picture. */
export function inTurn<F extends { onended: unknown }>(films: F[], play: (film: F) => Promise<unknown>, there: () => boolean): void {
  // Where none may play it does not ask for ever.
  const turn = (i: number, failed: number): void => {
    if (failed === films.length || !there()) return;
    const film = films[i % films.length];
    film.onended = () => turn(i + 1, 0);
    play(film).catch(() => turn(i + 1, failed + 1));
  };
  turn(0, 0);
}
