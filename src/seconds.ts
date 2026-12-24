/** The last ten seconds before the boat goes are told in figures. */
export const lastSeconds = (sailing: number): string => (sailing > 0.05 && sailing < 10 ? `<span class="n">${Math.ceil(sailing)}</span>` : '');

/** Time is up and nobody is aboard: the boat goes with the first one who comes. */
export const waits = (sailing: number): boolean => sailing > 0 && sailing <= 0.05;
