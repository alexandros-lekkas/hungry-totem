/**
 * Another look for somebody whose own was dealt to them, when another person here has the same one. Whoever came later changes.
 * `waited`: the later one had their time and kept theirs, so I change. Undefined: stay as you are, also when every look is taken.
 */
export function otherLook(looks: number[], me: number, all: number, waited = false): number | undefined {
  if (!looks.some((look, i) => look === looks[me] && (i < me || (waited && i > me)))) return undefined;
  const free = Array.from({ length: all }, (_, i) => i).filter((look) => !looks.includes(look));
  // Two who change at the same moment should not meet again in the next one.
  return free[me % free.length];
}
