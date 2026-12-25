/** The HUD on its own, over a still picture, with a real match behind it but nothing drawn in 3D. See hudlab.mjs. */
import { PerspectiveCamera } from 'three';
import { $, Hud } from '../src/hud';
import { Controls } from '../src/input';
import { fillWithBots } from '../src/net/lobby';
import { HostSession } from '../src/net/session';
import { TICK, idleInput, type Role } from '../src/sim/game';
import { BOAT, DECOR, HIDING_SPOTS, PLACES, landHeight } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';

const q = new URLSearchParams(location.search);
await physicsReady;
const hud = new Hud();
const controls = new Controls($<HTMLCanvasElement>('view'), () => undefined);
const camera = new PerspectiveCamera(innerWidth < innerHeight ? 78 : 72, innerWidth / innerHeight, 0.1, 300);
hud.see = (x, y, z) => {
  const v = camera.position.clone().set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
  const behind = v.z > -0.1;
  v.applyMatrix4(camera.projectionMatrix);
  return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight, behind };
};
const session = new HostSession(fillWithBots([{ name: 'Alex', look: 6, bot: false, wants: (q.get('role') ?? 'survivor') as Role }], Number(q.get('players') ?? 5)), new Map(), 0, 3, () => undefined, Number(q.get('map') ?? 7));
session.world.time = 99;
session.game.world.players[0].here = true;
if (controls.touch) {
  document.body.classList.add('fingers');
  void controls.lock();
} else controls.forced = true;
(session as unknown as { bots: { think: unknown } }).bots.think = (p: { aim: number }) => idleInput(p.aim);
controls.yaw = session.world.players[0].aim;
hud.begin(session.world.players[0], session.world.killerLook);
$('hud').hidden = false;
Object.assign(window, { game: () => ({ studio: {}, idleInput, session, controls, view: {}, places: PLACES, decor: DECOR, hides: HIDING_SPOTS, boat: BOAT, land: landHeight }) });

let last = performance.now();
let owed = 0;
requestAnimationFrame(function draw(now) {
  requestAnimationFrame(draw);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (owed += dt; owed >= TICK; owed -= TICK) session.tick(controls.read());
  session.frame(1);
  const p = session.world.players[0];
  camera.position.set(p.x, p.y + 1.5, p.z);
  camera.lookAt(p.x + Math.sin(controls.yaw), p.y + 1.45, p.z + Math.cos(controls.yaw));
  camera.updateMatrixWorld();
  for (const e of session.takeEvents()) hud.event(e, now / 1000);
  hud.update(session.world, 0, now / 1000, dt, controls.held('Tab'), true);
  controls.fingers?.update(session.world, 0);
});
