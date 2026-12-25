/**
 * An upright phone in a match: the small buttons, the map, what you have, the words, the thumbs' buttons and the dot each have a place of their own.
 * Worked out from the style sheets, so it needs no browser. What moves with the match is checked in one: tools/overlap.mjs --upright.
 */
// @ts-expect-error: the game itself knows nothing of node.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = (name: string): string => readFileSync(new URL(`../src/${name}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const SHEETS = ['hud', 'touch', 'emotes', 'phone', 'upright'].map(css);

type Rule = [string, string];
/** Every rule that holds on a screen of this size, in order. */
function rules(w: number, h: number): Rule[] {
  const out: Rule[] = [];
  const fits = (q: string) => q.trim().split(' and ').every((c) => {
    const [, name, value] = /\(([\w-]+):\s*([\w/]+)\)/.exec(c) ?? [];
    if (name === 'orientation') return value === (h >= w ? 'portrait' : 'landscape');
    const px = parseFloat(value);
    return ({ 'max-width': w <= px, 'min-width': w >= px, 'max-height': h <= px, 'min-height': h >= px } as Record<string, boolean>)[name] ?? false;
  });
  const walk = (s: string, on: boolean) => {
    for (let i = 0; i < s.length;) {
      const open = s.indexOf('{', i);
      if (open < 0) return;
      let end = open + 1;
      for (let deep = 1; deep; end++) deep += s[end] === '{' ? 1 : s[end] === '}' ? -1 : 0;
      const head = s.slice(i, open).replace(/^[\s\S]*;/, '').trim(), body = s.slice(open + 1, end - 1);
      if (head.startsWith('@media')) walk(body, on && head.slice(6).split(',').some(fits));
      else if (on && !head.startsWith('@')) out.push([head, body]);
      i = end;
    }
  };
  for (const s of SHEETS) walk(s, true);
  return out;
}
/** `:is(a, b)` written out, and each selector for itself. */
function each(head: string): string[] {
  const is = /:is\(([^()]*)\)/.exec(head);
  if (is) return is[1].split(',').flatMap((x) => each(head.replace(is[0], x.trim())));
  return head.split(',').map((x) => x.trim().replace(/\s+/g, ' '));
}
const weight = (s: string) => (s.match(/#/g)?.length ?? 0) * 100 + (s.match(/[.:[]/g)?.length ?? 0);

function screen(w: number, h: number, top: number, bottom: number) {
  const all = rules(w, h).flatMap(([head, body]) => each(head).map((s) => [s, body] as Rule));
  const say = (names: string[], prop: string): string | undefined => {
    let best: string | undefined, by = -1;
    for (const [s, body] of all) {
      if (!names.includes(s)) continue;
      const value = new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+)`).exec(body)?.[1].trim();
      if (value && weight(s) >= by) [best, by] = [value, weight(s)];
    }
    return best;
  };
  const vars: Record<string, string> = {};
  const roots = ['#hud', '.fingers #hud', '#thumbs', '.fingers #thumbs', '#mic', '.fingers #mic', '.fingers #chart'];
  for (const [s, body] of all) if (roots.includes(s)) for (const [, n, v] of body.matchAll(/(--[\w-]+):\s*([^;]+)/g)) vars[n] = v;
  const px = (value: string | undefined): number => {
    let v = value ?? 'NaN';
    for (let i = 0; i < 9 && v.includes('var('); i++) v = v.replace(/var\((--[\w-]+)(?:,[^()]*)?\)/g, (_, n) => `(${vars[n]})`);
    v = v.replace(/env\(safe-area-inset-top\)/g, `${top}`).replace(/env\(safe-area-inset-bottom\)/g, `${bottom}`).replace(/env\([^)]*\)/g, '0')
      .replace(/calc/g, '').replace(/max\(/g, 'Math.max(').replace(/(\d)px/g, '$1');
    return Function(`return ${v}`)() as number;
  };
  const names = (s: string) => [s, `.fingers ${s}`, `.fingers #hud ${s}`];
  const get = (s: string, prop: string) => px(say(names(s), prop));
  const box = (left: number, y: number, wide: number, tall: number) => ({ left, right: left + wide, top: y, bottom: y + tall });
  const boxes: Record<string, ReturnType<typeof box>> = {};
  for (const n of ['stop', 'lamp', 'say']) {
    const s = get(`#thumbs .${n}`, '--s');
    boxes[n] = box(w - get(`#thumbs .${n}`, 'right') - s, get(`#thumbs .${n}`, 'top'), s, s);
  }
  for (const n of ['act', 'jump', 'toss', 'trick', 'sprint']) {
    const s = get(`#thumbs .${n}`, '--s');
    boxes[n] = box(w - get(`#thumbs .${n}`, 'right') - s, h - get(`#thumbs .${n}`, 'bottom') - s, s, s);
  }
  const mic = (prop: string) => px(say(['.fingers.playing #mic'], prop));
  boxes.mic = box(w - mic('right') - 48, h - mic('bottom') - 48, 48, 48);
  const x = get('#thumbs .stick', 'left'), y = h - get('#thumbs .stick', 'bottom');
  boxes.stick = box(x - 62, y - 88, 124, 150);
  const map = px('var(--map)');
  boxes.map = box(w - get('#chart', 'right') - map, get('#chart', 'top'), map, map);
  const slot = parseFloat(say(['.slot', '.fingers .slot'], 'width')!), gap = parseFloat(say(['#corner', '.fingers #corner'], 'gap')!);
  const edge = px('var(--edge)');
  boxes.parts = box(edge, get('#corner', 'top'), slot * 3 + 10, slot);
  // Eight people: six faces for a survivor, seven for the killer, who sees them larger.
  const full = '.fingers #crew:has(> :nth-child(6))';
  const between = parseFloat(say(['#crew', full], 'gap')!), face = parseFloat(say(['.face', '.fingers .face'], 'width')!);
  const hunted = parseFloat(say(['.face', '.fingers .face', '.fingers [data-role=killer] .face', `.fingers [data-role=killer] ${full.slice(9)} .face`], 'width')!);
  const row = (n: number, size: number) => 3 + n * size + (n - 1) * between;
  boxes.friends = box(edge, boxes.parts.bottom + gap, Math.max(row(6, face), row(7, hunted)), Math.max(face, hunted));
  const heart = parseFloat(say(['#hearts i', '.fingers #hearts i'], 'width')!);
  boxes.hearts = box(edge, get('#status', 'top'), heart * 3 + 6, heart);
  // Two lines of what the totem says, beside its face.
  boxes.words = box(edge, get('#top', 'top'), w - edge - get('#top', 'right'), 62);
  // The dot and a head round it: 0.08 of the height above the middle (phone.ts).
  boxes.dot = box(w / 2 - 18, h * 0.42 - 18, 36, 36);
  // What the traitor owes, and where the totem speaks meanwhile: its row, and two lines as they are drawn.
  const debt = say(names('#bargain .owes').slice(2), 'top')!, below = '.fingers #hud:has(#bargain .owes:not([hidden])) #top';
  const lines = h <= 600 ? 52 : 64;
  const owing = { sign: box(edge, px(debt), 200, 32), words: box(edge, px(say([below], 'top')), boxes.words.right - edge, lines) };
  return { w, h, top, bottom, boxes, owing };
}

describe('an upright phone', () => {
  it.each([[440, 796, 0, 0], [390, 660, 0, 0], [375, 553, 0, 0], [360, 640, 0, 0], [390, 844, 47, 34], [440, 956, 62, 34]])('has a place for everything at %i x %i', (w, h, top, bottom) => {
    const { boxes } = screen(w, h, top, bottom);
    const list = Object.entries(boxes);
    const bad: string[] = [];
    list.forEach(([n, a], i) => {
      expect(Object.values(a).every(Number.isFinite), `${n} has a place`).toBe(true);
      if (a.left < 0 || a.right > w || a.top < top || a.bottom > h - bottom) bad.push(`${n} is outside`);
      for (const [m, b] of list.slice(i + 1)) {
        // Never there together (touch.ts).
        if (n === 'toss' && m === 'trick') continue;
        const [x, y] = [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)];
        // Round things may stand in each other's corners.
        const round = ['act', 'jump', 'toss', 'trick', 'sprint', 'mic'].includes(n) && ['act', 'jump', 'toss', 'trick', 'sprint', 'mic'].includes(m);
        const apart = Math.hypot((a.left + a.right - b.left - b.right) / 2, (a.top + a.bottom - b.top - b.bottom) / 2) - (a.right - a.left + b.right - b.left) / 2;
        if (x > 1 && y > 1 && !(round && apart > -3)) bad.push(`${n} lies on ${m}`);
      }
    });
    expect(bad).toEqual([]);
  });
});

it.each([[440, 796, 0], [390, 660, 0], [375, 553, 0], [360, 640, 0], [320, 568, 0], [390, 844, 47], [440, 956, 62]])('what the traitor owes has a row of its own at %i x %i', (w, h, top) => {
  const { boxes, owing: { sign, words } } = screen(w, h, top, 0);
  expect(sign.top).toBeGreaterThanOrEqual(boxes.hearts.bottom);
  expect(words.top).toBeGreaterThanOrEqual(sign.bottom);
  expect(words.bottom).toBeLessThanOrEqual(boxes.dot.top + 2);
  for (const n of ['stop', 'lamp', 'say', 'map']) expect(sign.right <= boxes[n].left || sign.top >= boxes[n].bottom, n).toBe(true);
});

it.each([[440, 796], [375, 553], [700, 500]])('shows how to walk above the hearts in a window with a keyboard of %i x %i', (w, h) => {
  const all = rules(w, h);
  const last = (name: (s: string) => boolean, prop: string) => all.filter(([s]) => name(s)).map(([, b]) => new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+)`).exec(b)?.[1]).filter(Boolean).at(-1)!;
  const px = (v: string) => Function(`return ${v.replace(/env\([^)]*\)/g, '0').replace(/calc/g, '').replace(/max\(/g, 'Math.max(').replace(/(\d)px/g, '$1')}`)() as number;
  const status = px(last((s) => s === '#status', 'bottom')), heart = px(last((s) => s === '#hearts i', 'height'));
  // Under the hearts: the breath and the gap to it.
  const top = status + 19 + heart;
  expect(px(last((s) => s === '#foot' || (s.startsWith('body:not(.fingers) #hud:has(#hearts') && s.endsWith('#foot')), 'bottom'))).toBeGreaterThanOrEqual(top);
});
