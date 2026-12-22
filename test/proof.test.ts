import { beforeAll, describe, expect, it } from 'vitest';
import { codeOf, codeReady, lineOf, newCode, prove, proves, type Proof } from '../src/net/proof';

beforeAll(() => codeReady);
const sdp = (...prints: string[]) => ({ type: 'offer' as const, sdp: ['v=0', 'm=application 9 UDP', ...prints.map((p) => `a=fingerprint:sha-256 ${p}`), ''].join('\r\n') }) as RTCSessionDescription;
const ends = (mine: string[], theirs: string[]) => lineOf({ localDescription: sdp(...mine), remoteDescription: sdp(...theirs) });

describe('who made the room', () => {
  it('is proved to a guest on their own line, and on no other', async () => {
    const code = newCode();
    expect(code).toMatch(/^[A-HJ-NP-Z]{5}$/);
    const line = ends(['AA:01'], ['BB:02']);
    // Both ends see the same line.
    expect(ends(['BB:02'], ['AA:01'])).toBe(line);
    const proof = (await prove(code, line))!;
    expect(await proves(proof, code, line)).toBe(true);
    // Passed on by somebody who sits between the two.
    expect(await proves(proof, code, ends(['CC:03'], ['BB:02']))).toBe(false);
  });

  it('cannot be claimed with another key, for another room or with rubbish', async () => {
    const [code, line] = [newCode(), ends(['AA:01'], ['BB:02'])];
    // The next room is made in the background. How long that takes depends on the machine.
    let other = newCode();
    for (let i = 0; i < 100 && other === code; i++) { await new Promise((done) => setTimeout(done, 100)); other = newCode(); }
    expect(other).not.toBe(code);
    const rogue = (await prove(other, line))!;
    expect(await proves(rogue, code, line)).toBe(false);
    const good = (await prove(code, line))!;
    expect(await proves({ ...good, key: rogue.key }, code, line)).toBe(false);
    expect(await proves({ ...good, sign: rogue.sign }, code, line)).toBe(false);
    expect(await codeOf(rogue.key)).toBe(other);
    for (const odd of [undefined, null, 5, {}, [], { key: 'x', sign: 'y' }, { key: '0'.repeat(130), sign: '0'.repeat(128) }, { key: 'f'.repeat(1e6), sign: {} }] as (Proof | undefined)[]) expect(await proves(odd, code, line)).toBe(false);
    // A room this tab did not make.
    expect(await prove('ABCDE', line)).toBeUndefined();
  });

  it('is not proved on a line whose ends are unclear', async () => {
    expect(ends([], ['BB:02'])).toBe('');
    // The host's certificate named beside one's own.
    expect(ends(['BB:02'], ['AA:01', 'CC:03'])).toBe('');
    expect(lineOf(undefined)).toBe('');
    // The same one again for every part of the connection is what browsers write.
    expect(ends(['BB:02', 'BB:02'], ['AA:01'])).toBe(ends(['BB:02'], ['AA:01']));
    const code = newCode();
    expect(await proves(await prove(code, ''), code, '')).toBe(false);
  });
});
