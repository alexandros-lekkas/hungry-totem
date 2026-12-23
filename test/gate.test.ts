/** A room's host is a stranger's browser. What it says about killers, people and things never becomes markup in a guest's page. */
import { describe, expect, it } from 'vitest';
import { face, icon } from '../src/hud-icons';
import { GuestSession } from '../src/net/session';
import { cleanInfo, packFrame, packInfo, writeSnap, type Info } from '../src/net/wire';
import { Game } from '../src/sim/game';
import { people } from './play';

const BAD = `x"><img src=x onerror=alert(1)>`;
const URLS = `x);background:url(//evil.example/`;
const clean = (html: string) => !/onerror|evil|<img src=x/i.test(html);

describe('a picture', () => {
  it('is one of ours, whatever it is called', () => {
    for (const name of [BAD, URLS, 'constructor', '__proto__', 'toString']) {
      for (const html of [icon(name), icon(face(name)), icon(`face-${name}`), icon(`no ${name}`)]) {
        expect(clean(html), html).toBe(true);
        expect(html).not.toMatch(/function|\[object/);
      }
    }
    expect(icon(face('clown'))).toContain('/art/face-clown.webp');
    expect(icon(face(3))).toContain('/art/face-3.webp');
    expect(icon(face(11))).toContain('/art/face-3.webp');
  });
});

describe('a guest with a hostile host', () => {
  const { world } = new Game(people(5), 3);
  const honest = packInfo(world);
  const first = writeSnap({ match: 7, n: 1, base: 0, tick: 10, ack: 0, events: [] }, packFrame(world, 1), undefined);
  const spoiled = (change: (i: Info) => void) => { const i = structuredClone(honest); change(i); return i; };
  const begin = (info: Info) => GuestSession.begin(first, 7, info, 1, () => undefined, () => 0);

  it('sees an honest match as it is', () => {
    expect(cleanInfo(honest)).toEqual(honest);
    expect(begin(honest)?.world.killerLook).toBe(world.killerLook);
  });

  it('gets no markup by way of names, looks, killers or things', () => {
    const evil = spoiled((i) => {
      i.world.killerLook = BAD;
      i.players.forEach((p) => { p[0] = `${BAD}\u202E`; p[1] = BAD; });
      i.items.forEach((o) => (o[0] = BAD));
      i.props.forEach((o) => (o[0] = BAD));
    });
    for (const info of [cleanInfo(evil), begin(evil)?.world]) expect(JSON.stringify(info) ?? '').not.toMatch(/<|onerror=alert\(1\)>/);
    const named = begin(spoiled((i) => i.players.forEach((p) => { p[0] = BAD; p[1] = BAD; })))!;
    for (const p of named.world.players) {
      expect(p.name).not.toMatch(/[<>]/);
      expect(p.name.length).toBeLessThanOrEqual(14);
      expect(p.look).toBe(0);
    }
  });

  it('nor later, when names change in the middle of a match', () => {
    const guest = begin(honest)!;
    guest.learn(spoiled((i) => { i.world.killerLook = BAD; i.players[0][0] = BAD; }));
    for (const broken of [null, 5, {}, { world: {} }, { ...honest, players: [5] }]) guest.learn(broken as unknown as Info);
    guest.receive(writeSnap({ match: 7, n: 2, base: 0, tick: 12, ack: 0, events: [] }, packFrame(world, 1), undefined));
    guest.frame(1, 1e6);
    expect(guest.world.killerLook).toBe(world.killerLook);
    expect(guest.world.players.some((p) => /[<>]/.test(p.name))).toBe(false);
  });
});
