import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { tuft } from '../src/render/plants';

it('keeps the tips of distant grass in place as the denser clump comes into view', () => {
  const tips = (blades: number, rows: number) => {
    const { position } = tuft(blades, rows).attributes;
    // Three vertices across each blade, with its spine in the middle.
    return Array.from({ length: blades }, (_, i) => new Vector3().fromBufferAttribute(position, (i + 1) * (rows + 1) * 3 - 2));
  };
  const far = tips(5, 2);
  for (const near of [tips(9, 3), tips(14, 5)]) {
    for (const tip of far) expect(near.some((p) => p.distanceTo(tip) < 0.001)).toBe(true);
  }
});
