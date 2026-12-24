/** The glow over the boat while its engine runs: it swells and dies down, `turn` counts how often, stronger as time runs out. */
export const calling = (turn: number, hurry: number): number => (0.05 + 0.3 * Math.max(0, 1 - 1.4 * (turn - Math.floor(turn))) ** 2) * (0.7 + 0.5 * hurry);
