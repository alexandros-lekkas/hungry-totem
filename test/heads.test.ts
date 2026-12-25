/** In the host's room every name hangs over its owner's head, also in a crowd on an upright phone. */
import { beforeEach, expect, it, vi } from 'vitest';

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height, left: x, top: y, right: x + width, bottom: y + height });
let wide = 440;
let fixed: ReturnType<typeof box>[] = [];
beforeEach(() => {
  vi.resetModules();
  for (const [name, value] of Object.entries({
    innerWidth: 440, innerHeight: 796, ResizeObserver: class { observe() {} }, addEventListener() {},
    document: { querySelector: () => null, querySelectorAll: () => fixed.map((r) => ({ getBoundingClientRect: () => r })), body: { append() {} }, createElement: () => ({ isConnected: true, style: {}, getBoundingClientRect: () => box(0, 0, wide, 796) }), getElementById: () => null },
  })) vi.stubGlobal(name, value);
});

/** Fourteen letters each, as wide as a sign gets there. */
const LONG = [190, 150, 158, 146, 152, 158, 150, 155];
const WIDTH: Record<string, number> = { Alex: 172, Maria: 101, Konstantinos: 146, Eleni: 103, Ben: 88, Alexandra: 136, Pip: 86, Dora: 94 };
/** As they stood in real rooms: name, middle, top of the head, feet. The first is the host, whose sign has the arrows. */
type Stood = [string, number, number, number][];
const CROWDS: [string, number, number, Stood][] = [
  ['5 on a wide phone', 440, 470, [['Alex', 99, 303, 420], ['Maria', 272, 303, 405], ['Konstantinos', 343, 295, 408], ['Eleni', 156, 315, 410], ['Ben', 236, 308, 390]]],
  ['8 on a wide phone', 440, 545, [['Alex', 127, 415, 505], ['Maria', 269, 418, 505], ['Konstantinos', 329, 415, 500], ['Eleni', 158, 420, 505], ['Ben', 245, 412, 490], ['Alexandra', 368, 410, 510], ['Pip', 101, 420, 505], ['Dora', 42, 415, 505]]],
  ['5 on a narrow phone', 390, 365, [['Alex', 65, 240, 335], ['Maria', 240, 245, 320], ['Konstantinos', 318, 235, 330], ['Eleni', 134, 247, 330], ['Ben', 206, 240, 310]]],
  ['8 on a narrow phone', 390, 440, [['Alex', 103, 330, 412], ['Maria', 241, 330, 410], ['Konstantinos', 297, 325, 410], ['Eleni', 137, 332, 412], ['Ben', 217, 325, 400], ['Alexandra', 327, 320, 415], ['Pip', 88, 332, 412], ['Dora', 28, 325, 412]]],
];
it.each([...CROWDS.map((c) => [...c, false] as const), ...CROWDS.map(([n, ...c]) => [`${n}, long names`, ...c, true] as const)])('%s', async (_, width, code, people, long) => {
  wide = width;
  vi.stubGlobal('innerWidth', width);
  // The board with the code, and the round buttons at the right edge.
  fixed = [box(86, code, 240, 60), ...[12, 74, 134].map((y) => box(width - 64, y, 50, 50))];
  const { hangSigns } = await import('../src/screens');
  const rows = people.map(([name], i) => ({ offsetWidth: long ? LONG[i] : WIDTH[name], offsetHeight: i ? 31 : 58, style: { translate: '', setProperty() {} }, dataset: {}, matches: (q: string) => i > 0 && q.includes('.been'), querySelector: () => null }));
  const spots = people.map(([, x, y, feet], id) => ({ id, x, y, feet }));
  // They come in from the side, and then they stand.
  for (const aside of [90, -60, 30, 0, 0]) hangSigns(rows as unknown as HTMLElement[], spots.map((s, i) => ({ ...s, x: s.x + (i % 2 ? aside : -aside) })));
  // What one sees: the ring stands out 8 at the left, at the right are 20 of air.
  const seen = rows.map((r, i) => { const [x, y] = r.style.translate.split(' ').map(parseFloat); return { left: x - r.offsetWidth / 2 - (i ? 8 : 0), right: x + r.offsetWidth / 2 - (i ? 20 : 0), top: y - r.offsetHeight, y }; });
  seen.forEach((a, i) => {
    expect(a.y, `${people[i][0]} hangs over the head`).toBeLessThanOrEqual(spots[i].y);
    expect(a.left >= 0 && a.right <= width, `${people[i][0]} is whole`).toBe(true);
    seen.slice(i + 1).forEach((b, j) => expect(a.left < b.right && b.left < a.right && a.top < b.y && b.top < a.y, `${people[i][0]} on ${people[i + 1 + j][0]}`).toBe(false));
  });
});
