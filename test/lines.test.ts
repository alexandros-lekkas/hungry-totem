/** What the totem says while the picture loads: read afterwards, one after another, and nothing that is no longer true. */
import { describe, expect, it } from 'vitest';
import { Lines, type Tip } from '../src/lines';
import { CARRIED, TONIGHT, isOpening } from '../src/story';

const tip = (text: string): Tip => ({ type: 'tip', to: 1, text });
const DEAL = tip('Of your four friends, I only need one. Get close and tell the killer.');
const NIGHT = tip(TONIGHT.boar![0]);
const SMALL = tip('Careful. I\'m older than your country.');

/** A screen: how long each line stands, and what is there when. */
function screen() {
  const lines = new Lines();
  let until = 0;
  const seen: [number, string][] = [];
  const show = (t: Tip, time: number) => { seen.push([time, t.text]); until = time + 5; };
  return {
    seen,
    say: (t: Tip, time: number, sees = true) => { if (!lines.held(t, time, sees, time > until)) show(t, time); },
    wait: (from: number, to: number, over = false) => { for (let time = from; time < to; time++) if (time > until) { const t = lines.next(time, over); if (t) show(t, time); } },
  };
}

describe('lines said behind the loading picture', () => {
  it('are read once one can see: the bargain first, then the night, never one over the other', () => {
    const s = screen();
    s.say(DEAL, 7, false);
    s.say(NIGHT, 17, false);
    expect(s.seen).toEqual([]);
    s.wait(20, 60);
    expect(s.seen).toEqual([[20, DEAL.text], [26, NIGHT.text]]);
  });

  it('wait for the one that is being read, on a quick start too', () => {
    const s = screen();
    s.say(DEAL, 10);
    s.say(NIGHT, 12);
    s.wait(12, 40);
    expect(s.seen).toEqual([[10, DEAL.text], [16, NIGHT.text]]);
  });

  it('give way to the sea, and what it cut short is read again', () => {
    const s = screen();
    s.say(DEAL, 10);
    s.say(NIGHT, 11);
    s.say(tip(CARRIED), 12);
    s.wait(13, 40);
    expect(s.seen).toEqual([[10, DEAL.text], [12, CARRIED], [18, DEAL.text], [24, NIGHT.text]]);
    // One that had been read to its end is not read twice.
    const other = screen();
    other.say(DEAL, 10);
    other.say(tip(CARRIED), 17);
    other.wait(18, 40);
    expect(other.seen).toEqual([[10, DEAL.text], [17, CARRIED]]);
  });

  it('are dropped when they are no longer true', () => {
    const s = screen();
    s.say(SMALL, 7, false);
    s.say(DEAL, 7, false);
    s.wait(20, 30);
    expect(s.seen).toEqual([[20, DEAL.text]]);
    // The match has moved on, or far too much time has passed.
    for (const [from, over] of [[20, true], [120, false]] as const) {
      const other = screen();
      other.say(DEAL, 7, false);
      other.wait(from, from + 20, over);
      expect(other.seen).toEqual([]);
    }
  });

  it('keep a hint away until the last of them is read', () => {
    const lines = new Lines();
    expect(lines.idle).toBe(true);
    lines.held(DEAL, 7, false, true);
    lines.held(NIGHT, 17, false, true);
    for (const text of [DEAL.text, NIGHT.text]) {
      expect(lines.idle).toBe(false);
      expect(lines.next(20, false)?.text).toBe(text);
    }
    expect(lines.idle).toBe(false);
    lines.next(30, false);
    expect(lines.idle).toBe(true);
  });

  it('do not come into the next match', () => {
    const lines = new Lines();
    lines.held(DEAL, 7, false, true);
    lines.begin();
    expect(lines.next(8, false)).toBeUndefined();
  });

  it('leave everything later in the match as it was: at once', () => {
    const s = screen();
    s.say(SMALL, 100);
    s.say(tip('Battery. Giant Totem. No charge.'), 101);
    expect(s.seen).toHaveLength(2);
  });

  it('know what a match begins with, whatever the number of friends', () => {
    for (const n of ['one', 'four']) expect(isOpening(`Of your ${n} friends, I only need one. Get close and tell the killer.`)).toBe(true);
    expect(isOpening(SMALL.text)).toBe(false);
  });
});

