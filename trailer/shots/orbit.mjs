// The second flight: once round the island, always the whole of it, then down to its pier. World metres round the island's own middle.
export const LAST = 229, PIER = { x: -131.4, z: -50.1 };
export const N = 7, EACH = 0.5, SEC = 8.5;
const smooth = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * k * (k * (6 * k - 15) + 10); }, mix = (a, b, k) => a + (b - a) * k;
const T0 = 3.8, T1 = 7.2;              // leaves the circle, has arrived
const END = { yaw: Math.atan2(PIER.x + 131.0, PIER.z + 39.5) , pitch: 0.13, r: 11.2, fov: 46 };
const TURN = 2.15, FAR = 395;
/** The way one looks round the circle: sets off gently, runs evenly, and comes to rest with the landing. */
const yawAt = (t) => { const k = Math.min(1, t / (T1 - 0.4)), soft = 0.12; const f = (x) => x < soft ? x * x / (2 * soft) : x - soft / 2, end = 0.62; const g = (x) => x < end ? f(x) : f(end) + (x - end) - (x - end) ** 2 / (2 * (1 - end)); return END.yaw + TURN * (1 - g(k) / g(1)); };
export const cam = (t, c, f0 = 1) => {
  const k = smooth((t - T0) / (T1 - T0)), yaw = yawAt(t), r = Math.exp(mix(Math.log(FAR * f0), Math.log(END.r), k)) - Math.max(0, t - 6.6) * 0.12;
  const pitch = mix(0.54, END.pitch, smooth((t - 5.3) / (T1 - 5.3))), m = smooth((t - T0) / 2.6), low = 30 * (1 - k), at = [mix(c[0], PIER.x, m) - Math.sin(yaw) * low, mix(6, 1.35, m), mix(c[1], PIER.z, m) - Math.cos(yaw) * low];
  const f = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  return { from: at.map((x, i) => x - f[i] * r), to: at, fov: mix(44, END.fov, k), roll: 0 };
};
