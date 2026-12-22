/** The game's own view of the island with its animals, moved by hand a frame at a time. Driven by fauna.mjs through /zoo.html?island. */
import * as THREE from 'three';
import { View } from '../src/render/view';
import { Game } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { DECOR, PLACES, landHeight, pierPoint, PIER_SIZE } from '../src/sim/island';

export async function fauna(canvas: HTMLCanvasElement, q: URLSearchParams): Promise<void> {
  await physicsReady;
  canvas.removeAttribute('width');
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%' });
  const names = ['Ana', 'Ben', 'Cleo', 'Dan'];
  const game = new Game(names.map((name, look) => ({ name, bot: false, look })), 3, Number(q.get('map') ?? 7));
  const { world } = game;
  world.phase = 'play';
  const view = new View(canvas);
  const controls = { yaw: 0, pitch: 0, first: true };
  const t0 = performance.now();
  await view.begin(world, 0);
  let time = 40;
  // Timers run on the same clock as everything else.
  const waiting: { at: number; f: () => void; every: number; id: number }[] = [];
  let ids = 1;
  const later = (every: boolean) => (f: () => void, ms = 0) => (waiting.push({ at: time + ms / 1000, f, every: every ? ms / 1000 : 0, id: ids }), ids++);
  const tick = (dt: number, draw: boolean) => {
    time += dt;
    for (const w of [...waiting]) if (w.at <= time) {
      if (w.every) w.at = time + w.every;
      else waiting.splice(waiting.indexOf(w), 1);
      w.f();
    }
    // Without drawing, only the animals move.
    const inner = view as unknown as { creatures: { update: (...a: unknown[]) => void }; camera: unknown; lanterns: unknown };
    if (draw) view.render(world, 0, controls, dt, time);
    else inner.creatures.update(world, 0, inner.camera, inner.lanterns, dt, time);
  };
  const studio = { still: false };
  Object.assign(window, {
    game: () => ({ studio, session: { game, world }, controls, view, places: PLACES, decor: DECOR, land: landHeight, pier: pierPoint, long: PIER_SIZE.length }),
    fauna: {
      took: performance.now() - t0,
      later: later(false), often: later(true), stop: (id: number) => void waiting.splice(waiting.findIndex((w) => w.id === id), 1),
      run: (seconds: number) => {
        // Everything settles for a few drawn frames, then the rest of the time passes quickly.
        const n = Math.round(seconds * 60);
        for (let i = 0; i < n; i++) tick(1 / 60, i < 2 || i >= n - 3);
      },
      /** The same with every step drawn, so people move as they should. */
      film: (seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) tick(1 / 60, true); },
      stats: () => view.stats,
      /** Whether nothing of the island stands between two spots. */
      sees: (a: number[], b: number[]) => {
        const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
        const ray = new THREE.Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to) - 0.4);
        const { root } = (view as unknown as { land: { root: THREE.Object3D } }).land;
        // The grass, ferns and rocks near you move from place to place, so their old bounds are wrong.
        root.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.boundingSphere = null; });
        return !root.children.some((o) => o.visible && ray.intersectObject(o, true).length);
      },
      reset: () => { waiting.length = 0; view.still = undefined; },
    },
  });
  document.body.dataset.ready = '1';
}
