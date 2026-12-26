/** Every sign that the code names has a picture. A name without one puts the word "undefined" into the world, or a map pin where something else was meant. */
import { expect, it } from 'vitest';
import { act, actAt } from '../src/acts';
import { hasIcon, pic } from '../src/hud-icons';
import { mapSign } from '../src/map-icons';
import { CAN } from '../src/who';

// Only the tests run in Node; the types here are the browser's.
const node = 'node:fs';
const { readFileSync, readdirSync } = await import(/* @vite-ignore */ node);
const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts')).map((name) => ({ name, text: String(readFileSync(`src/${name}`, 'utf8')) }));
const hud = files.find((f) => f.name === 'hud.ts')!.text;
/** What each call shows at the edge of the killer's screen. */
const calls = [...hud.match(/const CALLS: Record<Exclude<PingWhy, 'reveal' \| 'cough'>, string> = \{([^}]*)\}/)![1].matchAll(/\w+: '([^']+)'/g)].map((m) => m[1]);
/** Names that come out of a list: which ones there are. */
const LISTS: Record<string, string[]> = {
  'CALLS[q.why]': calls,
  picture: Object.values(CAN).flat().map((c) => c.picture),
  badge: Object.values(CAN).flat().flatMap((c) => c.badge ?? []),
};
const found = (what: string) => files.flatMap(({ name, text }) => [...text.matchAll(new RegExp(`(?<![.\\w]|function )${what}\\(([^()]*)\\)(?!\\s*(?:\\?\\?|:|\\{))`, 'g'))].map((m) => ({ name, said: m[1].trim(), text })));
const literal = (said: string) => said.match(/^'([^']*)'$/)?.[1];

it('every call has a picture of its own, and no word', () => {
  const why = files.find((f) => f.name === 'sim/game.ts')!.text.match(/type PingWhy = ([^;]*);/)![1].split('|').length;
  // All but whom he senses or hears cough: that is a heartbeat, not a sign.
  expect(calls.length).toBe(why - 2);
  expect(calls.filter((n) => actAt(n) < 0 && !hasIcon(n))).toEqual([]);
  for (const n of calls) expect(pic(n), n).not.toMatch(/undefined|NaN/);
});

it('nothing is taken from the sheet that is not on it', () => {
  const used = found('act').filter(({ text }) => /import \{[^}]*\bact\b[^}]*\} from '[./]*\/acts'/.test(text));
  expect(used.length).toBeGreaterThan(3);
  const missing = used.flatMap(({ name, said }) => {
    const one = literal(said);
    const names = one === undefined ? LISTS[said] : [one];
    return names ? names.filter((n) => act(n) === undefined).map((n) => `${name}: act(${said}) has no ${n}`) : [`${name}: act(${said}), whose names this test does not know. Take pic(), or add them to LISTS`];
  });
  expect(missing).toEqual([]);
});

it('no picture is asked for by a name that does not exist', () => {
  const lost = (what: string, has: (n: string) => boolean) => found(what).flatMap(({ name, said, text }) => {
    // The buttons' own `icon` (ui.ts) only takes names it has: the types see to that.
    if (what === 'icon' && !/import \{(?:[^}]*[ ,])?(?<! as )icon\b(?! as)[^}]*\} from '[./]*\/hud-icons'/.test(text)) return [];
    const n = literal(said); return n === undefined || has(n) ? [] : [`${name}: ${what}('${n}')`];
  });
  expect([
    ...lost('pic', (n) => actAt(n) >= 0 || hasIcon(n) || n === 'boat'),
    ...lost('icon', (n) => hasIcon(n) || n === 'boat'),
    ...lost('mapSign', (n) => mapSign(n) !== mapSign('place')),
  ]).toEqual([]);
});

it('a landmark has the same silhouette on the map and in a hint', () => {
  for (const name of ['Old Dock', 'Cargo Ship', 'Giant Totem', 'Waterfall', 'Campfire']) {
    expect(mapSign(name)).not.toBe(mapSign('place'));
    expect(pic(name)).toBe(mapSign(name));
  }
  expect(mapSign('Old Dock')).toBe(mapSign('boat'));
});
