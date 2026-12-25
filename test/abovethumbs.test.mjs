/** On a phone or tablet none of the killer's signs may lie on a button, on the stick or on the microphone. Worked out from the style sheets themselves. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = (name) => readFileSync(new URL(`../src/${name}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** What holds on a screen of this size: every rule, with those inside @media only where they fit. */
function rules(text, w, h) {
  const out = [];
  const fits = (q) => q.split(' and ').every((c) => {
    const [, name, value] = /\(([\w-]+):\s*([\w/]+)\)/.exec(c) ?? [];
    if (name === 'orientation') return value === (h >= w ? 'portrait' : 'landscape');
    const px = parseFloat(value);
    return { 'max-width': w <= px, 'min-width': w >= px, 'max-height': h <= px, 'min-height': h >= px }[name] ?? false;
  });
  const walk = (s, on) => {
    for (let i = 0; i < s.length;) {
      const open = s.indexOf('{', i);
      if (open < 0) return;
      let end = open + 1;
      for (let deep = 1; deep; end++) deep += s[end] === '{' ? 1 : s[end] === '}' ? -1 : 0;
      const [head, body] = [s.slice(i, open).trim(), s.slice(open + 1, end - 1)];
      if (head.startsWith('@media')) walk(body, on && head.slice(6).split(',').some(fits));
      else if (on && !head.startsWith('@')) out.push([head, body]);
      i = end;
    }
  };
  walk(text, true);
  return out;
}
/** The last word on a property for these selectors, of which a longer one beats a shorter. */
const last = (list, names, prop) => names.flatMap((n) => list.filter(([head]) => head.split(/,(?![^(]*\))/).some((x) => x.trim() === n)))
  .map(([, body]) => new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+)`).exec(body)?.[1].trim()).filter(Boolean).at(-1);

/** Pixels, on a phone without a notch. */
function px(value, vars) {
  let v = value;
  for (let i = 0; i < 9 && v.includes('var('); i++) v = v.replace(/var\((--[\w-]+)(?:,[^()]*)?\)/g, (_, n) => `(${vars[n]})`);
  v = v.replace(/env\([^)]*\)/g, '0').replace(/calc/g, '').replace(/max\(/g, 'Math.max(').replace(/(\d)px/g, '$1');
  return Function(`return ${v}`)();
}

function layout(w, h) {
  const thumbs = [...rules(css('touch'), w, h), ...rules(css('phone'), w, h)];
  const own = rules(css('render/hunter'), w, h);
  const vars = {};
  for (const n of ['--l', '--r', '--b', '--u', '--k']) vars[n] = last(thumbs, ['#thumbs, #mic', '#thumbs'], n) ?? '1';
  for (const [head, body] of thumbs) if (/^#thumbs(, #mic)?$/.test(head)) for (const [, n, v] of body.matchAll(/(--[lrbuk]):\s*([^;]+)/g)) vars[n] = v;
  const boxes = {};
  for (const n of ['.act', '.jump', '.trick', '.sprint']) {
    const size = px(last(thumbs, [`#thumbs ${n}`], '--s'), vars);
    const [right, bottom] = ['right', 'bottom'].map((p) => px(last(thumbs, [`#thumbs ${n}`], p), vars));
    boxes[n] = { left: w - right - size, right: w - right, bottom, top: bottom + size };
  }
  const round = 62 * px('var(--k)', vars);
  const [x, y] = ['left', 'bottom'].map((p) => px(last(thumbs, ['#thumbs .stick'], p), vars));
  boxes.stick = { left: x - round, right: x + round, bottom: y - round, top: y + round + 26 };
  // Low screens have it at the top, away from all this.
  if (w < h || h > 379) {
    const mic = px(last(thumbs, ['.fingers.playing #mic'], 'bottom'), vars);
    boxes.mic = { left: w - 14 - 58, right: w - 14, bottom: mic, top: mic + 58 };
  }
  const at = (more) => px(last(own, ['#prowl > .tell', '.fingers #prowl > .tell', ...more], 'bottom'), vars);
  // The face, the ring with its room, two gaps and the words in one line. SIGN: measured in the running game.
  const face = last(own, ['.fingers #prowl .tell .cross > :first-child'], 'display') === 'none' ? 0 : 64;
  const font = parseFloat(last(own, ['#prowl .tell > div', '.fingers #prowl .tell .cross'], 'font-size') ?? last(own, ['#prowl .tell > div, #prowl > .hush'], 'font-size') ?? '26');
  const ring = parseFloat(last(own, ['#prowl .tell .not'], 'width'));
  const wide = face + ring + 30 + 10 + font * SIGN;
  const cross = at(['#prowl > .tell:has(.cross)', '.fingers #prowl > .tell:has(.cross)']);
  const up = at([]);
  return { boxes, signs: {
    // The ring stands out 13 px all round.
    'leave the boat': { left: (w - wide) / 2, right: (w + wide) / 2, bottom: cross - 13, top: cross + ring + 13 },
    'get up': { left: w / 2 - 24, right: w / 2 + 24, bottom: up, top: up + 48 },
  } };
}
/** How wide "Leave the boat." is, in letter heights. */
const SIGN = 7.35;

describe("the killer's signs on a phone", () => {
  it.each([[390, 660], [440, 796], [375, 553], [320, 454], [768, 1024], [660, 390], [796, 440], [844, 390], [667, 331], [568, 320]])('touch no button at %i x %i', (w, h) => {
    const { boxes, signs } = layout(w, h);
    for (const [sign, a] of Object.entries(signs)) {
      expect(a.left, `${sign} is whole`).toBeGreaterThanOrEqual(4);
      for (const [name, b] of Object.entries(boxes)) {
        // Away meanwhile (touch.css).
        if (name === 'mic' && sign === 'leave the boat' && last(rules(css('touch'), w, h), ['.fingers.playing:has(#prowl > .tell .cross) #mic'], 'visibility') === 'hidden') continue;
        const over = Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.top, b.top) > Math.max(a.bottom, b.bottom);
        expect(over, `${sign} lies on ${name}`).toBe(false);
      }
    }
  });
  it('never squeezes the ring or breaks the words', () => {
    const own = rules(css('render/hunter'), 390, 660);
    expect(last(own, ['#prowl .tell .cross > *'], 'flex')).toBe('none');
    expect(last(own, ['#prowl .tell .cross'], 'white-space')).toBe('nowrap');
  });
});
