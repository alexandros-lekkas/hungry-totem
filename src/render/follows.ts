/**
 * The bones a point follows, as one place in a space where every bone is far from the others. Points between two bones lie on
 * the line between them, so a joint keeps the rings it needs to bend, instead of being pulled out long.
 */
export function follows(to: Float32Array, at: number, bones: ArrayLike<number>, weights: ArrayLike<number>, i: number): void {
  for (let k = 0; k < 4; k++) {
    const [bone, w] = [bones[i * 4 + k], weights[i * 4 + k]];
    for (let c = 0; c < 3; c++) to[at + c] += w * Math.sin(bone * (12.9898 + c * 7.31) + c * 2.1);
  }
}
