/** The claw across the killer's screen is open in the middle: there is whom he hits. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('leaves the claw open where the dot is', () => {
  const css = readFileSync(new URL('../src/render/hunter.css', import.meta.url), 'utf8');
  const rule = /#prowl > \.slash \{([^}]*)\}/.exec(css)[1];
  expect(rule).toContain('left: 50%; top: var(--dot, 50%)');
  expect(Number(/[^-]mask: radial-gradient\(closest-side, transparent (\d+)%/.exec(rule)?.[1] ?? 0)).toBeGreaterThan(25);
});
