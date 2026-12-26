import { BANK, render } from '@/audio/bank'; import { RATE, seeded } from '@/audio/dsp'; import { writeFileSync } from 'node:fs';
const [, , out, a, m] = process.argv; const N = Object.keys(BANK);
N.forEach((n, i) => { if (i % +m !== +a) return; const r = BANK[n]; for (let k = 0; k < Math.min(r.takes ?? 1, 6); k++) { try { const x = render(n, k, seeded(k * 101 + n.length * 13 + 5)); writeFileSync(`${out}/${n}.${k}.f32`, Buffer.from(Float32Array.from(x).buffer)); } catch (e) { console.log('BAD', n, k, String(e).slice(0, 80)); } } });
console.log(a, 'done', N.length, RATE);
