/**
 * What somebody may wear on their head, because of something they did (deeds.ts). Only looks: no rule knows of it. This browser
 * keeps it, and nobody else: whoever clears the browser starts again.
 *
 * On its way to the others it is part of the number that says who somebody is: `look` = person + 8 x thing. An old page takes
 * that modulo 8 and sees the person as they were.
 */
import type { Deed } from './deeds';
import { nth } from './safe';

/** Their places are what travels, so new ones only go to the end. */
export const THINGS = ['cap', 'coconut', 'hook', 'leaves'] as const;
export type Thing = (typeof THINGS)[number];
/** For which deed. When two are new at once the rarer one comes first, and the other after the next match. */
const FOR: readonly (readonly [Deed, Thing])[] = [['floored', 'coconut'], ['hooked', 'hook'], ['bush', 'leaves'], ['alone', 'cap'], ['home', 'cap']];
export const deedsFor = (thing: Thing): Deed[] => FOR.flatMap(([d, t]) => (t === thing ? [d] : []));

const PEOPLE = 8;
export const personOf = (look: number): number => nth(look, PEOPLE);
export const thingOf = (look: number): Thing | undefined => THINGS[Math.floor(look / PEOPLE) - 1];
export const dressed = (person: number, thing?: Thing): number => nth(person, PEOPLE) + PEOPLE * (thing ? THINGS.indexOf(thing) + 1 : 0);
/** What another browser says somebody looks like. A thing nobody knows is none. */
export const cleanLook = (v: unknown): number => {
  const n = Math.trunc(Number(v));
  return n >= 0 && n < PEOPLE * (THINGS.length + 1) ? n : nth(v, PEOPLE);
};

const [DONE, OWN, ON] = ['deeds', 'things', 'wears'];
export class Wardrobe {
  /** Something else is on my head now. */
  changed?: () => void;
  constructor(private store: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {}
  private list(key: string): string[] {
    try {
      const l: unknown = JSON.parse(this.store().getItem(key) ?? '[]');
      return Array.isArray(l) ? l.filter((s) => typeof s === 'string') : [];
    } catch { return []; }
  }
  private save(key: string, value: string): void { try { this.store().setItem(key, value); } catch { /* Then it is theirs until the page closes, or not at all. */ } }
  get own(): Thing[] { const l = this.list(OWN); return THINGS.filter((t) => l.includes(t)); }
  /** Only what is theirs, whatever stands there. */
  get on(): Thing | undefined { let is: string | null = null; try { is = this.store().getItem(ON); } catch { /* Nothing. */ } return this.own.find((t) => t === is); }
  wear(thing?: Thing): void { this.save(ON, thing && this.own.includes(thing) ? thing : ''); this.changed?.(); }
  /** Done, but nothing is given for it now. */
  did(deeds: readonly Deed[]): string[] {
    const done = [...new Set([...this.list(DONE), ...deeds])];
    this.save(DONE, JSON.stringify(done));
    return done;
  }
  /** After a match. Returns the one thing that is new: put on at once, so that friends see it. What else was done waits for the next time. */
  earn(deeds: readonly Deed[]): Thing | undefined {
    const done = this.did(deeds);
    const { own } = this;
    const fresh = (from: readonly string[]) => FOR.find(([d, t]) => from.includes(d) && !own.includes(t))?.[1];
    const thing = fresh(deeds) ?? fresh(done);
    if (!thing) return undefined;
    this.save(OWN, JSON.stringify([...own, thing]));
    this.wear(thing);
    return thing;
  }
}
export const wardrobe = new Wardrobe(() => localStorage);
