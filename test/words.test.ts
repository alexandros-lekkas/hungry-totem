/** The words on the screen: one name for one thing, nothing wrong with one of something, and short enough for a phone. */
import { expect, it } from 'vitest';
import { TITLES, factOf } from '../src/show/titles';
import { CAN } from '../src/who';

const files = import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });
const source = (file: string) => files[`../${file}`];

it('counts one metre and one second as one', () => {
  for (const title of ['close', 'back']) {
    expect(factOf({ title, who: 0, to: -1, n: 1, film: {} as never }, () => ''), title).toMatch(/\b1 (metre|second)\b/);
    expect(factOf({ title, who: 0, to: -1, n: 2, film: {} as never }, () => ''), title).toMatch(/\b2 (metres|seconds)\b/);
  }
  expect(Object.keys(TITLES)).toContain('close');
});

it('calls F a trick where keys are changed and for a killer, and for a survivor what their card says', () => {
  const [, killer, survivor] = /KeyF: killer \? \{[^}]*word: '(\w+)' \} : \{[^}]*word: '(\w+)'/.exec(source('src/manual.ts'))!;
  expect([/KeyF: '([^']+)'/.exec(source('src/settings-board.ts'))?.[1], killer]).toEqual(['Throw, trick', 'Trick']);
  expect(survivor).toBe(CAN.survivor.find((c) => c.key === 'KeyF')?.word);
});

it('calls what the hermit and the clown leave behind the same', () => {
  // His one key does two things: the sign on the mask is what he leaves behind, and the end of the word says it.
  const left = CAN.clown.find((c) => c.badge === 'gift')?.word.split(' + ')[1];
  expect(left).toBe(CAN.hermit.find((c) => c.picture === 'snare')?.word.toLowerCase());
});

it('says what to do next whenever a room is closed to somebody', () => {
  const why = /const WHY = \{([\s\S]*?)\n\};/.exec(source('src/net/lobby.ts'))![1].split('\n').filter((l) => l.trim());
  expect(why.length).toBeGreaterThan(5);
  for (const line of why) expect(line).toMatch(/Check|Try|reload|Press/);
});

it('gives the big button its own name back once the friend\'s room has been tried', () => {
  const open = /async function openRoom[\s\S]*?\n\}/.exec(source('src/main.ts'))![0];
  expect(open.slice(open.indexOf("guestOf = ''"))).toMatch(/\$\('host'\)\.textContent = 'Play';\s*\$\('joiner'\)\.hidden = false;/);
});

it('never tells a finger to hold a key in the tutorial', () => {
  // Read, not run: the tutorial draws a lantern as soon as it is loaded.
  const lessons = source('src/sim/school/first.ts') + source('src/sim/school/killer.ts');
  const fingers = [...lessons.matchAll(/finger: '([^']*)'/g)].map((m) => m[1]);
  expect(/id: 'run'.*finger: '([^']*)'/.exec(lessons)?.[1]).toMatch(/stick/);
  for (const words of fingers) expect(words).not.toMatch(/\b(hold|key|press)\b/i);
  expect(source('src/tutorial.ts')).toMatch(/\(this\.touch \? lesson\.finger : undefined\) \?\? lesson\.help/);
});

it('keeps every line of the totem under 76 letters, with the longest names there are', () => {
  const longest: Record<string, string> = { name: 'Bartholomeus12', place: 'Fishing Village', part: 'propeller', n: 'three', riddle: 'Where one guest never checked out.' };
  const lines = [...source('src/story.ts').split('// --- The end ---')[0].matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, '\'')).filter((l) => l.includes('{'));
  expect(lines.length).toBeGreaterThan(100);
  for (const line of lines) {
    const said = line.replace(/\{(\w+)\}/g, (_: string, w: string) => longest[w.toLowerCase()] ?? w);
    expect(said.length, said).toBeLessThan(76);
  }
});
