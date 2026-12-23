import { HostSession } from '../src/net/session';
import { Tape } from '../src/reel/tape';
import { physicsReady } from '../src/sim/physics';
import { factOf, TITLES } from '../src/show/titles';
import { plan } from '../src/show/plan';
import { TICK } from '../src/sim/game';

interface Part { n: number; could: Map<string, number>; got: Map<string, number>; missed: number; took: number; lines: string[] }
export async function evening(n: number, players: number, from: number): Promise<Part> {
  const lines: string[] = [];
  await physicsReady;
  const [could, got] = [new Map<string, number>(), new Map<string, number>()];
  const night = { titles: [] as string[], people: [] as string[][] };
  const names = ['Alma', 'Ben', 'Cleo', 'Dan', 'Eda', 'Finn', 'Gus', 'Hana'];
  let [missed, took] = [0, 0];
  let before: string[] = names;
  for (let i = 0; i < n; i++) {
    const seed = from + i;
    const s = new HostSession(Array.from({ length: players }, (_, k) => ({ name: names[k], bot: true, look: k })), new Map(), 0, seed, () => undefined, seed);
    s.tape = new Tape();
    const bots = (s as any).bots;
    for (let after = 0; after < 1 / TICK;) {
      s.tick(bots.think(s.game.world.players[0]));
      if (s.game.world.phase === 'over') after++;
    }
    const begun = performance.now();
    const made = await plan(s.tape, s.game.weight.acts, s.game.world, night);
    took = Math.max(took, performance.now() - begun);
    s.end();
    if (!made) { lines.push(`${seed} NO SHOW`); continue; }
    const name = (k: number) => names[k];
    for (const t of new Set(made.found.map((c) => c.title))) could.set(t, (could.get(t) ?? 0) + 1);
    for (const a of made.show.awards) got.set(a.title, (got.get(a.title) ?? 0) + 1);
    const on = [...made.show.awards.map((a) => names[a.who]), ...(made.show.reveal ? [names[made.show.reveal.by], names[made.show.reveal.to]] : [])];
    missed += names.slice(0, players).filter((p) => !on.includes(p) && !before.includes(p)).length;
    before = on;
    lines.push(`${seed}  ${made.show.reveal ? `${name(made.show.reveal.by)} ${made.show.reveal.what} ${name(made.show.reveal.to) ?? ''} | ` : ''}${made.show.awards.map((a) => `${name(a.who)}: ${TITLES[a.title].title} (${factOf(a, name)}) [${a.film.kind}]`).join(' | ')}`);
  }
  return { n, could, got, missed, took, lines };
}

export function report(parts: Part[], players: number, show: boolean): void {
  const n = parts.reduce((a, p) => a + p.n, 0);
  if (show) for (const p of parts) for (const l of p.lines) console.log(l);
  console.log(`matches ${n}, people ${players}, slowest plan ${Math.round(Math.max(...parts.map((p) => p.took)))} ms, somebody not seen two rounds running: ${parts.reduce((a, p) => a + p.missed, 0)}`);
  const share = (key: 'could' | 'got', t: string) => String(Math.round((parts.reduce((a, p) => a + (p[key].get(t) ?? 0), 0) / n) * 100)).padStart(4);
  for (const t of Object.keys(TITLES)) console.log(t.padEnd(10), share('could', t), '% could', share('got', t), '% got');
}
