import { describe, expect, it } from 'vitest';
import { AIM, GLIDE, HALF, HIGH, Mover, REACH, face, offFace, onThing, quiet, type Box } from '../src/render/place';

const [W, H] = [2000, 1100];
const at = (x: number, y: number) => ({ x, y, behind: false });
const body: Box = { left: 900, right: 1100, top: 480, bottom: H };
const sign = ([x, y]: number[]): Box => ({ left: x - HALF, right: x + HALF, top: y - HIGH, bottom: y });
const over = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe('where a sign goes', () => {
  it('stands on its thing', () => expect(onThing(at(600, 700), W, H, [body], false)).toEqual([600, 700]));
  it('never on your body, the aim or past the edge, wherever the thing is', () => {
    const aim = { left: W / 2 - AIM, right: W / 2 + AIM, top: H / 2 - AIM, bottom: H / 2 + AIM };
    for (let x = -100; x < W + 100; x += 17) for (let y = -100; y < H + 100; y += 17) {
      const p = onThing(at(x, y), W, H, [body], false);
      if (!p) continue;
      const s = sign(p);
      expect(over(s, body) || over(s, aim) || s.left < 0 || s.right > W || s.top < 0 || s.bottom > H, `${x},${y}`).toBe(false);
      // Just above it, not somewhere near it.
      expect(Math.abs(p[0] - x) + Math.abs(p[1] - y)).toBeLessThanOrEqual(REACH.side + REACH.up);
    }
  });
  it('has one quiet place, free of body and aim, on every screen with a mouse', () => {
    for (const [w, h] of [[2000, 1100], [1366, 768], [1000, 700]]) {
      const s = sign(quiet(w, h, false));
      expect(s.left - w / 2).toBeGreaterThan(AIM);
      expect(s.bottom).toBeLessThan(h);
    }
  });
  it('glides there in time and does not flutter at the edge of your body', () => {
    const wide = { ...body, left: 800, right: 1400 };
    const m = new Mover(), rest = quiet(W, H, false);
    m.step(at(600, 700), rest, W, H, [body], true, 0.016);
    expect([m.x, m.y]).toEqual([600, 700]);
    let changes = 0;
    for (let i = 0; i < 240; i++) {
      const was = m.away;
      m.step(at(wide.left - HALF + REACH.side + (i % 2 ? 2 : -2), 900), rest, W, H, [wide], false, 1 / 60);
      if (was !== m.away) changes++;
    }
    expect(changes).toBeLessThanOrEqual(1);
    expect(Math.hypot(m.x - rest[0], m.y - rest[1])).toBeLessThan(1);
    const n = new Mover();
    n.step(at(600, 700), rest, W, H, [], true, 0.016);
    for (let t = 0; t < GLIDE; t += 1 / 60) n.step(undefined, rest, W, H, [], false, 1 / 60);
    expect(Math.hypot(n.x - rest[0], n.y - rest[1])).toBeLessThan(30);
  });
  it('keeps the word under it off the aim, and off names where there is room', () => {
    const word = 72, name: Box = { left: 500, right: 650, top: 700, bottom: 740 };
    const said = ([x, y]: number[]): Box => ({ left: x - word, right: x + word, top: y, bottom: y + 34 });
    const aim = { left: W / 2 - AIM, right: W / 2 + AIM, top: H / 2 - AIM, bottom: H / 2 + AIM };
    for (let x = 700; x < 1300; x += 13) for (let y = 300; y < 800; y += 13) {
      const p = onThing(at(x, y), W, H, [body], false, word);
      if (p) expect(over(said(p), aim), `${x},${y}`).toBe(false);
    }
    expect(over(said(onThing(at(600, 690), W, H, [name], false, word)!), name)).toBe(false);
  });
  it('moves a mark out from under a friend\'s big face, and not onto the aim', () => {
    face.box = { left: 300, right: 432, top: 96, bottom: 228 };
    expect(offFace(420, 170, 34, 960, 600)).toBe(470);
    expect(offFace(320, 170, 34, 960, 600)).toBe(262);
    expect(offFace(700, 170, 34, 960, 600)).toBe(700);
    // To the right it would lie on the aim.
    expect(offFace(420, 215, 34, 960, 600)).toBe(262);
    face.box = undefined;
    expect(offFace(420, 170, 34, 960, 600)).toBe(420);
  });
  it('stands beside a thing that is too high on the screen for a sign above it', () => {
    const [x, y] = onThing(at(600, 110), W, H, [], false)!;
    expect(Math.abs(x - 600)).toBeGreaterThan(100);
    expect(y).toBeLessThan(110 + HIGH);
  });
  it('never lies on the words above it: it goes below them', () => {
    const line: Box = { left: 700, right: 1300, top: 20, bottom: 110 };
    const p = onThing(at(900, 160), W, H, [line], false)!;
    expect(over(sign(p), line)).toBe(false);
    expect(Math.abs(p[1] - 160)).toBeLessThan(60);
  });
});
