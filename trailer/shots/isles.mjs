// at: the landmark, r: how far it reaches, k: how many times as large. giant: x, z, size, and which way it looks.
export const ORDER = [266, 67, 76, 256, 143, 207, 228];
export const ISLES = {
  256: { c: [-13, -1], f: 0.966, hill: { r: 46, h: 30 } },
  67: { c: [11, -8], f: 1.015, at: [-28, -33], r: 12, k: 2.6 },
  266: { c: [-18, -10], f: 0.985, at: [-60, 21], r: 17, k: 2.5 },
  76: { c: [-10, -2], f: 1.156, at: [-26, -67], r: 19, k: 2.2 },
  228: { c: [14, -20], f: 0.961, at: [34, 20], r: 15, k: 2.5 },
  207: { c: [-15, -1], f: 0.985, giant: [-30, -25, 62] },
  143: { c: [23, -2], f: 0.995, at: [57, -40], r: 14, k: 2.4 },
  229: { c: [-4, 2], f: 1.093 },
};
