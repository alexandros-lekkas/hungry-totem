/** The paper map on four islands, at the sizes the game uses. ?islands=7,11&view=small|phone|big|bigphone. See maplab.mjs. */
import { drawMap, paintIsland } from '../src/hud-map';
import type { Player, World } from '../src/sim/game';
import { BOAT, PLACES, buildIsland, dist, sizeFor } from '../src/sim/island';

const q = new URLSearchParams(location.search);
const view = q.get('view') ?? 'small';
const size = { small: 212, phone: 112, big: 810, bigphone: 366 }[view]!;
const out = document.getElementById('out')!;
out.style.cssText = 'display:flex;flex-wrap:wrap;gap:14px;padding:14px;width:max-content;max-width:1700px';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const player = (id: number, x: number, z: number, more = {}) => ({ id, look: id, role: 'survivor', status: 'up', x, z, y: 1, aim: 0.6, carry: -1, hiding: -1, ...more }) as unknown as Player;
for (const n of (q.get('islands') ?? '7,11,23,42').split(',').map(Number)) {
  buildIsland(n, sizeFor(5));
  const paint = performance.now();
  const painter = paintIsland();
  let step = painter.next();
  while (!step.done) {
    if (step.value === 'wait') await wait(4);
    step = painter.next();
  }
  const island = step.value;
  const painted = performance.now() - paint;
  const inland = PLACES.filter((p) => dist(p, BOAT) > 40);
  // Two spots on every island: between places, and beside one.
  for (const [j, [a, b, t]] of ([[inland[0], inland[3], 0.5], [inland[2], inland[4], 0.12]] as const).entries()) {
    if (j && view.startsWith('big')) continue;
    const me = player(0, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, { aim: n + j * 2 });
    const items = [['fuel can', 1], ['battery', 5], ['propeller', 6]].map(([kind, at], id) => ({ id, kind, holder: -1, lost: 0, stuck: 0, x: inland[at as number].x + 4, z: inland[at as number].z + 6 }));
    const world = {
      players: [me, player(1, me.x + 26, me.z - 14), player(2, a.x + 3, a.z + 4, { status: j ? 'down' : 'up' }), player(3, inland[5].x, inland[5].z), player(4, 0, 0, { role: 'killer' })],
      items, bloodMoon: (n % 2 === 0) === !j,
    } as unknown as World;
    const box = document.createElement('div');
    const canvas = document.createElement('canvas');
    canvas.style.cssText = `display:block;width:${size}px;height:${size}px;filter:drop-shadow(0 5px 9px #0009)`;
    box.append(canvas);
    out.append(box);
    drawMap(canvas, island, world, me, 0.4, view.startsWith('big'), [], undefined, true);
    await wait(150);
    for (let i = 0; i < 20; i++) drawMap(canvas, island, world, me, 0.4, view.startsWith('big'), [], undefined, true);
    const from = performance.now();
    for (let i = 0; i < 100; i++) { me.aim += 0.0001; drawMap(canvas, island, world, me, 0.4, view.startsWith('big'), [], undefined, true); }
    canvas.getContext('2d')!.getImageData(0, 0, 1, 1);
    console.log(`island ${n} ${view}: painted in ${painted.toFixed(0)} ms, drawn in ${((performance.now() - from) / 100).toFixed(2)} ms`);
  }
}
document.title = 'done';
