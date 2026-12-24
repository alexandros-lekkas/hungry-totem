/** Plays what faces react to, one person at a time, through the same code as a match. Driven by tools/faces.mjs. */
import * as THREE from 'three';
import { makeItem, makeLantern } from '../src/render/models';
import { Person, bodiesReady, makeBody, moodOf } from '../src/render/person';
import { Pose } from '../src/sim/move';
import type { Player, World } from '../src/sim/game';
import { night } from './studio';

const canvas = document.querySelector('canvas')!;
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
const shoot = await night(r, scene, new URLSearchParams(location.search).get('light') ?? 'fire');
const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 100);

type Say = { mood: ReturnType<typeof moodOf>; talking: boolean };
/** Sets the scene and moves it on. `t` is 0 when something happens. The other two are the killer and a friend, both far away at first. */
interface Scene { killer?: boolean; before?: number; lie?: boolean; play(p: Player, t: number, dt: number, other: { hunter: Player; friend: Player; world: World }, say: Say): void }
const after = (t: number, long = 99) => t >= 0 && t < long;
const run = (p: Player, speed: number) => { p.vx = Math.sin(p.yaw) * speed; p.vz = Math.cos(p.yaw) * speed; p.speed = speed; };
const emote = (n: number): Scene => ({ play(p, t) { p.emote = after(t, 2.4) ? n : 0; } });
const near = (h: Player, t: number, d = 7) => Object.assign(h, after(t) ? { x: 0.5, z: d } : { x: 60, z: 60 });

const start = (what: string) => { const { motion } = now!.person as unknown as { motion: { startle?: { next?: object } } }; if (motion.startle) motion.startle.next = { what, wait: 0 }; };
const SCENES: Record<string, Scene> = {
  calm: { play() {} },
  killer: { play(p, t, _d, { hunter }) { near(hunter, t); p.yaw = p.aim = 0.1; } },
  scream: { play(p, t, _d, { hunter }) { near(hunter, t, 3); run(p, after(t) ? 5.5 : 0); } },
  hit: { play(p, t) { p.yaw = p.aim = -0.15; p.hp = after(t) ? 2 : 3; } },
  falling: { play(p, t) { const air = after(t, 1.5); p.grounded = !air; p.vy = air ? Math.max(-9, 2 - t * 14) : 0; } },
  tired: { before: 7, play(p, t) { run(p, t < 0 ? 6.4 : 0); } },
  cold: { play(p, t) { p.pose = after(t) ? Pose.swim : Pose.stand; if (after(t)) run(p, 0.6); } },
  heavy: { play(p, t) { p.carry = after(t) ? 1 : -1; run(p, after(t) ? 1.4 : 0); } },
  joy: { play(p, t) { p.carry = after(t) ? 2 : -1; } },
  shock: { play(_p, t, _d, { friend }) { Object.assign(friend, { x: 1.2, z: 4, status: after(t) ? 'down' : 'up' }); } },
  relief: { before: 2, lie: true, play(p, t) { p.status = t < 0 ? 'down' : 'up'; } },
  totem: { play(_p, t, _d, { world }, say) { Object.assign(world.items[0], after(t) ? { x: 1.6, z: 2.2 } : { x: 90, z: 90 }); say.talking = after(t, 2.8); } },
  hiding: { play(p, t, _d, { hunter }) { p.pose = Pose.low; near(hunter, t, 9); } },
  // The whole body, with a lantern in the hand.
  jump: { play(p, t, _d, { hunter }) { p.lantern = true; near(hunter, t, 8); p.yaw = p.aim = 0.1; } },
  no: { play(p, t, _d, { friend }) { p.lantern = true; Object.assign(friend, { x: 1.2, z: 4, status: after(t) ? 'down' : 'up' }); } },
  nohands: { play(_p, t, _d, { friend }) { Object.assign(friend, { x: 1.2, z: 4, status: after(t) ? 'down' : 'up' }); } },
  // There is no boat in this room.
  cheer: { play(p, t, dt) { p.lantern = true; if (t >= 0 && t < dt) start('cheer'); } },
  // There is no boat in this room.
  who: { play(p, t, dt) { p.lantern = true; if (t >= 0 && t < dt) start('who'); } },
  won: { play(_p, t, _d, _o, say) { if (after(t)) say.mood.act = 'win'; } },
  left: { play(_p, t, _d, _o, say) { if (after(t)) say.mood.act = 'lose'; } },
  talk: { play(_p, t, _d, _o, say) { if (after(t, 3)) { say.mood.act = 'talk'; say.mood.loud = Math.max(0, Math.sin(t * 13) * 0.6 + Math.sin(t * 21) * 0.4) * (Math.sin(t * 3.1) > -0.6 ? 1 : 0); } } },
  ghost: { before: 1, play(p, t, _d, _o, say) { p.status = 'ghost'; if (after(t)) say.mood.act = 'lose'; } },
  wave: emote(1), point: emote(2), come: emote(3), hush: emote(4), thumb: emote(5), shiver: emote(6), sit: emote(7), dance: emote(8),
  sees: { killer: true, play(_p, t, _d, { friend }) { Object.assign(friend, after(t) ? { x: 0.4, z: 7 } : { x: 80, z: 80 }); } },
  stunned: { killer: true, play(p, t) { p.stun = after(t, 2.6) ? 2.6 - t : 0; } },
  swing: { killer: true, play(p, t, _d, { friend }) { Object.assign(friend, { x: 0.4, z: 3 }); const k = t % 1.6; p.windup = after(t) && k < 0.35 ? 0.35 - k : 0; if (after(t) && k >= 0.35 && p.swings === Math.floor(t / 1.6)) p.swings++; } },
};

export interface Take {
  who: string; what: string; secs: number; fps?: number; wide?: number; tall?: number; yaw?: number;
  /** Metres from the camera, seen as in the game. Otherwise a portrait: how much of the head and shoulders, in metres. */
  away?: number; room?: number; bare?: boolean;
}
let now: { p: Player; person: Person; take: Take; scene: Scene; time: number; head: number; world: World; hunter: Player; friend: Player; aim?: THREE.Vector3 } | undefined;
const people = new Map<string, Person>();
const lamp = makeLantern();
const load = { battery: makeItem('battery'), propeller: makeItem('propeller') };
scene.add(lamp, load.battery, load.propeller);

const human = (id: number, more: object) => ({
  id, role: 'survivor', look: 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0.25, aim: 0.25, speed: 0, grounded: true, pose: 0, poseTime: 0, limp: 0,
  q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, stamina: 100, hold: 0, ledge: 0, food: 0, lantern: false, snared: 0, hp: 3, emote: 0, tilt: 0, load: 1, ...more,
}) as unknown as Player;

function tick(dt: number): void {
  const n = now!;
  const { p, person, world } = n;
  const say: Say = { mood: moodOf(world, p, false), talking: false };
  n.scene.play(p, n.time - 0.6, dt, n, say);
  const { act, loud } = say.mood;
  const mood = moodOf(world, p, say.talking);
  mood.act = act ?? mood.act;
  mood.loud = loud;
  // Nothing to look at: at us, so the face stays in the picture.
  mood.look ??= { x: 0.2, y: 0.4, z: 3 };
  // On the spot, or they would run out of the picture.
  person.update(p, dt, n.time + 20 + (Number(n.take.who) || 0) * 2.3, mood);
  lamp.visible = person.lampOut;
  lamp.position.copy(person.handAt);
  lamp.quaternion.copy(person.lampTurn);
  load.battery.visible = p.carry === 1;
  load.propeller.visible = p.carry === 2;
  if (p.carry >= 0) person.hold(p.carry === 1 ? load.battery : load.propeller, p.yaw, p.carry === 1 ? 'battery' : 'propeller');
  n.time += dt;
}

const at = new THREE.Vector3();
function frame(): void {
  const { person, take } = now!;
  const { wide = 260, tall = 260 } = take;
  person.root.updateMatrixWorld(true);
  person.root.getObjectByName('eyes')!.getWorldPosition(at);
  const goal = (now!.aim ??= at.clone());
  goal.lerp(at, 0.35);
  const size = person.root.scale.x;
  cam.aspect = wide / tall;
  if (take.away) {
    cam.fov = (Math.atan((Math.tan(0.522) * tall) / 900) * 360) / Math.PI;
    cam.position.set(0.1, 1.45, take.away);
    cam.lookAt(goal.x, goal.y - 0.15, goal.z);
  } else {
    const away = 3.4 * size;
    cam.fov = (Math.atan(((take.room ?? 1) * now!.head * size) / 2 / away) * 360) / Math.PI;
    cam.position.set(goal.x * 0.8, goal.y + 0.1 * size, goal.z + away);
    cam.lookAt(goal.x, goal.y - 0.07 * size, goal.z);
  }
  cam.updateProjectionMatrix();
  shoot(cam);
}

Object.assign(window, {
  scenes: Object.keys(SCENES),
  /** For looking into a picture that is wrong. */
  lab: { scene, cam, r, frame, THREE },
  async begin(take: Take): Promise<number> {
    const { who, wide = 260, tall = 260 } = take;
    r.setSize(wide, tall, false);
    const what = SCENES[take.what];
    const killer = Number.isNaN(Number(who));
    let person = people.get(who);
    if (person) scene.remove(person.root);
    // A new person each time: nobody brings a mood along.
    people.set(who, (person = new Person(makeBody(who), killer)));
    scene.add(person.root);
    while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
    people.forEach((q) => (q.root.visible = false));
    const yaw = take.yaw ?? 0.25;
    const p = human(1 + take.what.length + (Number(who) || 9) * 7, { look: Number(who) || 0, role: killer ? 'killer' : 'survivor', yaw, aim: yaw });
    const hunter = human(202, { role: 'killer', x: 60, z: 60 });
    const friend = human(203, { x: 80, z: 80 });
    const items = [['totem', 90], ['battery', 91], ['propeller', 92]].map(([kind, x]) => ({ kind, x, y: 0, z: 90, holder: -1 }));
    const world = { phase: 'play', killerWait: 0, players: killer ? [p, friend] : [p, hunter, friend], items, sailing: 0, engine: 0 } as unknown as World;
    now = { p, person, take, scene: what, time: -(what.before ?? 1), head: 0.36 + 3.7 * (person.root.getObjectByName('eyes')!.children[0] as THREE.Mesh).geometry.boundingSphere!.radius, world, hunter, friend };
    while (now.time < 0) { tick(1 / 60); if (Math.random() < 0.1) frame(); }
    // To see whether something covers the eyes.
    if (take.bare) person.root.traverse((o) => { if (o instanceof THREE.SkinnedMesh) o.layers.disableAll(); });
    now.aim = undefined;
    frame();
    return Math.round(take.secs * (take.fps ?? 15));
  },
  next(): string {
    const fps = now!.take.fps ?? 15;
    for (let i = 0; i < 4; i++) tick(1 / fps / 4);
    frame();
    return canvas.toDataURL('image/jpeg', 0.94);
  },
});
document.body.dataset.ready = '1';
