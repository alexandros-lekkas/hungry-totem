/** On a phone held upright whom the killer hit, with the hearts, never lies on the words at the top. Worked out from the style sheets themselves. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = (name) => readFileSync(new URL(`../src/${name}.css`, import.meta.url), 'utf8');
/** Pixels of a length on a screen this high, with this much notch. */
const px = (value, h, notch) => Function(`return ${value.replace(/env\([^)]*\)/g, notch).replace(/calc/g, '').replace(/max\(/g, 'Math.max(').replace(/min\(/g, 'Math.min(').replace(/([\d.]+)%/g, `($1 * ${h / 100})`).replace(/(\d)px/g, '$1')}`)();
const own = css('render/hunter');
const top = (from, rule) => rule.exec(from)?.[1];
const words = top(css('hud'), /\.fingers #top \{ top: ([^;]+);/);
const prey = top(own, /@media \(orientation: portrait\) \{ \.fingers #prowl > \.prey \{ top: ([^;]+);/) ?? top(own, /#prowl > \.prey \{[^}]*?top: ([^;]+);/);
const face = parseFloat(top(own, /\.fingers #prowl \.prey \.person \{ width: ([^;]+);/));

it.each([[454, 0], [568, 0], [660, 0], [796, 0], [844, 47], [844, 0], [932, 59], [956, 0], [1180, 24]])('%i high, notch %i', (h, notch) => {
  expect(words).toBeTruthy();
  expect(px(prey, h, notch) + face).toBeLessThanOrEqual(px(words, h, notch));
  expect(px(prey, h, notch)).toBeGreaterThan(notch);
});
