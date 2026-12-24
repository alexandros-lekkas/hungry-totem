/** Names of friends who stand one behind the other: two on one spot can be read by nobody. */
export interface NameBox { id: number; /** Middle on the screen, and half its size. */ x: number; y: number; w: number; h: number; /** How far off. */ far: number }

/** So much of the smaller one may be covered, each way, before it goes. And so far off it has to be before it comes back, so nothing flickers. */
const TOUCH = 0.3;
const AIR = 6;

/** Which names stay: always the nearest, or a name would hang over the head of whoever stands before its owner. `gone` holds who had to go, from one picture to the next. */
export function oneName(names: NameBox[], gone: Set<number>): void {
  const kept: NameBox[] = [];
  for (const a of [...names].sort((p, q) => p.far - q.far)) {
    const was = gone.has(a.id);
    const over = kept.some((b) => {
      const [w, h] = [a.w + b.w - Math.abs(a.x - b.x), a.h + b.h - Math.abs(a.y - b.y)];
      return was ? w > -AIR && h > -AIR : w > 2 * TOUCH * Math.min(a.w, b.w) && h > 2 * TOUCH * Math.min(a.h, b.h);
    });
    if (over) gone.add(a.id);
    else {
      gone.delete(a.id);
      kept.push(a);
    }
  }
  for (const id of gone) if (!names.some((n) => n.id === id)) gone.delete(id);
}
