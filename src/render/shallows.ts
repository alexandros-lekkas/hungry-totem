/** Where an island has water, in squares of 8 m: `sea.ts` asks this for hundreds of squares in one picture whenever the camera has gone 8 m. */
export class Shallows {
  private wet: Uint8Array;
  private across: number;

  /** `heights`: `grid` by `grid` points a metre apart, the first one at `-edge`. */
  constructor(heights: ArrayLike<number>, grid: number, private edge: number) {
    this.across = Math.ceil(grid / 8);
    this.wet = new Uint8Array(this.across * this.across);
    for (let j = 0, at = 0; j < grid; j += 8) for (let i = 0; i < grid; i += 8, at++) {
      let low = 9;
      for (let k = 0; k < 81; k++) low = Math.min(low, heights[Math.min(grid - 1, j + Math.floor(k / 9)) * grid + Math.min(grid - 1, i + (k % 9))]);
      if (low < 0.7) this.wet[at] = 1;
    }
  }

  /** Whether the middle of a wet square is less than `r` from here, both across and along. */
  near(x: number, z: number, r: number): boolean {
    const { wet, across, edge } = this;
    const first = (v: number) => Math.max(0, Math.floor((v - r + edge - 4) / 8) + 1);
    const last = (v: number) => Math.min(across - 1, Math.ceil((v + r + edge - 4) / 8) - 1);
    const [from, to, end] = [first(x), last(x), last(z)];
    for (let j = first(z); j <= end; j++) for (let i = from; i <= to; i++) if (wet[j * across + i]) return true;
    return false;
  }
}
