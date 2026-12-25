/** What the totem has with one player, by number. A file of its own, for how bodies move (move.ts) has to know it too. */
export const Deal = { none: 0, asked: 1, /** Asked while the boat leaves without them. */ left: 2, tell: 3, steal: 4, paid: 5 } as const;
/** Asked about one friend, the one who sold them or sailed without them last time: this and their seat. */
export const EVEN = 10;
/** Every offer there is. A new one gets a number from 10 on, and is one here by itself. */
export const isAsked = (deal: number): boolean => deal === Deal.asked || deal === Deal.left || deal >= EVEN;
/** Whom an offer is about, or -1: whoever is nearest. */
export const foeOf = (deal: number): number => (deal >= EVEN ? deal % 10 : -1);
