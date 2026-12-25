/** Under the open map nothing of the world shows through: its signs would point at places on the paper. */
import { expect, it } from 'vitest';

const node = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ node)) as { readFileSync(file: URL, how: string): string };

const css = readFileSync(new URL('../src/hud.css', import.meta.url), 'utf8');

it('the open map hides what hangs in the world and the buttons under it', () => {
  const rule = css.split('\n').find((l) => l.includes('.mapped #marks') && /visibility:\s*hidden/.test(l)) ?? '';
  for (const part of ['#chart', '#foot', '#marks', '#top', '#thumbs', '#signs']) expect(rule).toContain(`.mapped ${part}`);
});
