/** On a phone a sign keeps off the stick, the buttons and the totem's line. From the middle of a screen of 2w by 2h; at the edge a sign hangs by its middle, else by its foot. */
export function offThumbs(x: number, y: number, w: number, h: number, edge: boolean): [number, number] {
  const half = edge ? 46 : 0;
  // Beside the big button there is no room to the right of it.
  if (edge && w > h && x > 0) x = Math.min(x, w - 200);
  const low = x < 215 - w ? h - 170 : x > w - 135 ? h - 222 : x > w - 245 ? h - 190 : h;
  // A sign is a hundred high, and what the totem says ends above it.
  const top = (h > w ? 270 : Math.min(160, 2 * h - 190)) - h - half;
  return [x, Math.max(top, Math.min(y, low - half))];
}
