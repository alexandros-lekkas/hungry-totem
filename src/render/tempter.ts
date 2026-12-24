/**
 * The totem comes to whoever it asks. On their own screen, and on nobody else's, its head breaks out of the ground
 * (unearth.ts) and stays where it stands. It leans over with a heart between its lips, has one look at the friend it would
 * have for it, and waits. Sold: the mouth snaps shut, and something green runs into your hands. Loyal: it snorts, and drops.
 * Drawn from your own `deal` alone.
 */
import * as THREE from 'three';
import type { Player, World } from '../sim/game';
import { clearLine, dist, floorAt, isBlocked, landHeight } from '../sim/island';
import { Deal, foeOf, isAsked } from '../sim/weight';
import { makeTotem, type Totem } from './things';
import { Earth, FALLEN, FIRST, SECOND, THUD, falls, risen, strains, tilted } from './unearth';

const { sin, cos, min, max, atan2, hypot } = Math;
export const TEMPT = new THREE.Color('#4dff62');
/** Metres off, the best first. */
const AWAY = [3.4, 4.2, 2.7, 5, 2.1];
/** On an upright screen it stands further off, or your own head would hide its mouth. */
const UPRIGHT = [7, 6, 5, 4.2, 3.4, 2.7];
/** On a slope as near as can be, or it would stand high above the cards. */
const NEAR = [2.1, 2.7, 3.4];
/** Its share of the height of the picture, if there is room for that between the cards. */
const WIDE = 0.27;
/** The cards come first: it has to know how much room they leave. */
const AFTER = 0.22;
/** From when it stands, in seconds: it leans over to you and opens its mouth, and it looks at the friend from here to there. */
const LEANS = 0.12, LOOKS = [1.05, 2.1];
/** From the answer: how long it stays for you to see what it does. */
const STAYS = { sold: 0.7, loyal: 0.42, silent: 0 };
/** The pulse on its way to your hands, and how long they glow. */
const RUNS = [0.06, 0.4], GLOWS = 0.55;
const soft = (v: number) => { const k = min(1, max(0, v)); return k * k * (3 - 2 * k); };
const wrap = (a: number) => atan2(sin(a), cos(a));

const heartShape = (() => {
  let made: THREE.BufferGeometry | undefined;
  return () => {
    if (made) return made;
    const s = new THREE.Shape();
    s.moveTo(0, -0.1);
    s.bezierCurveTo(-0.03, -0.065, -0.115, -0.01, -0.115, 0.045);
    s.bezierCurveTo(-0.115, 0.105, -0.025, 0.12, 0, 0.055);
    s.bezierCurveTo(0.025, 0.12, 0.115, 0.105, 0.115, 0.045);
    s.bezierCurveTo(0.115, -0.01, 0.03, -0.065, 0, -0.1);
    made = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 10 }).translate(0, 0, -0.018);
    made.userData.keep = true;
    return made;
  };
})();

export class Tempter {
  readonly root = new THREE.Group();
  /** Its light, for view.ts. */
  readonly light = { x: 0, y: 0, z: 0, power: 0, color: TEMPT };
  private body?: Totem;
  private heart = new THREE.Mesh(heartShape(), new THREE.MeshStandardMaterial({ color: '#d8202c', emissive: '#c0101c', emissiveIntensity: 0.4, roughness: 0.35 }));
  readonly earth = new Earth();
  /** How far you flinch from it, in radians, and a knock for the camera, once (view.ts). */
  flinch = 0;
  private knock = 0;
  /** 0 under the ground, 1 all there. */
  private up = 0;
  private asked = false;
  /** It has its place, and keeps it. */
  private placed = false;
  private face = 0;
  /** What came of it, since when, and how far out it was. */
  private answer?: keyof typeof STAYS;
  private over = 0;
  private height = 1;
  private left = 0;
  private snorted = false;
  private eye = new THREE.Vector3();
  private at = { x: 0, y: 0, z: 0 };
  private size = 1;
  private hp = 0;
  /** Since the answer: the heart comes to you. */
  private given = 9;
  private from = new THREE.Vector3();
  private mouth = new THREE.Vector3();

  /** Since it was asked for, and the page's own cards: it stands between them. */
  private since = 0;
  private cards?: HTMLElement | null;
  private gap = { x: 0, wide: 0 };

  private spot = new THREE.Vector3();


  constructor() {
    this.root.name = 'tempter';
    this.heart.name = 'heart';
    this.root.add(this.heart, this.earth.root);
    this.root.visible = false;
  }

  /** Where it stands while it asks, so that leaves make way (view.ts). */
  get stands(): { x: number; z: number } | undefined {
    return this.asked && this.placed ? this.at : undefined;
  }

  /** Built while the match loads, so nothing waits for it later. */
  begin(): void {
    if (!this.body) {
      this.body = makeTotem();
      this.root.add(this.body.root);
    }
    this.rest();
    this.part(false);
  }

  /** A knock for the camera since it was last asked. */
  knocked(): number {
    const { knock } = this;
    this.knock = 0;
    return knock;
  }

  /** Your own hands are right before your eyes: a glow in them would fill the picture. */
  private near(hand: THREE.Vector3): number { return hand.distanceTo(this.eye); }

  private rest(): void {
    Object.assign(this, { up: 0, asked: false, placed: false, answer: undefined, given: 9, flinch: 0, knock: 0 });
    this.earth.end();
    this.root.visible = false;
    this.light.power = 0;
  }

  /** `hands` are yours, as they are drawn. */
  update(world: World, me: number, off: boolean, dt: number, time: number, camera: THREE.PerspectiveCamera, hands: readonly THREE.Vector3[] = []): void {
    const p = world.players[me];
    const { body } = this;
    const asking = !!p && world.phase === 'play' && isAsked(p.deal);
    const asks = asking && !off;
    if (!p || !body || off || (!asks && !this.asked && !this.answer)) {
      this.rest();
      // A machine that turns weak in the middle keeps the cards where they are.
      if (!asking) this.part(false);

      return;
    }
    if (asks && !this.asked) {
      this.rest();
      this.part(true);
      Object.assign(this, { asked: true, since: 0, hp: p.hp, snorted: false });
    }
    if (!asks && this.asked) {
      this.part(false);
      this.asked = false;
      // Only you know what your screen shows. Silence is no answer, and it just goes.
      this.answer = p.role === 'traitor' ? 'sold' : this.left > 0.25 && p.status === 'up' ? 'loyal' : 'silent';
      Object.assign(this, { over: 0, height: this.up });
      if (this.answer === 'loyal' && p.hp > this.hp && this.heart.visible) { this.given = 0; this.from.copy(this.heart.position); }
      if (!this.placed) return this.rest();
    }
    if (asks) Object.assign(this, { left: p.dealTime, hp: p.hp });
    const was = this.since;
    this.since += dt;
    if (asks && !this.placed && this.since >= AFTER) {
      this.come(p, camera);
      const { at, size } = this, eye = camera.position;
      // At you, but so that you see its face past your own back.
      const you = atan2(p.x - at.x, p.z - at.z);
      this.face = you + 0.8 * wrap(atan2(eye.x - at.x, eye.z - at.z) - you);
      // On planks the ground is flat, whatever lies below them.
      const land = landHeight(at.x, at.z), flat = Math.abs(land - at.y) > 0.3;
      this.earth.begin(at, size, land < 0 && at.y < 0.1 ? 'water' : flat ? 'planks' : 'ground', (x, z) => (flat ? 0 : min(0.4, max(-0.4, landHeight(at.x + x, at.z + z) - land))));
      this.placed = true;
    }
    if (!this.placed) return;
    this.root.visible = true;
    this.eye.copy(camera.position);
    this.stand(world, p, was - AFTER, this.since - AFTER, dt, time, hands);
  }

  /** `t` since the ground first moved. */
  private stand(world: World, p: Player, was: number, t: number, dt: number, time: number, hands: readonly THREE.Vector3[]): void {
    const { at, size, body, heart, light, earth, answer, face } = this;
    const root = body!.root;
    const passes = (when: number, from: number, to: number) => from < when && to >= when;
    for (const [when, hard] of [[FIRST, 0.12], [SECOND, 0.16], [THUD, 0.3]]) if (!answer && passes(when, was, t)) this.knock = max(this.knock, hard);
    const before = this.over;
    if (answer) this.over += dt;
    const { over } = this;
    // Whoever answers before it is out sees it go back, and no more.
    const stays = answer && this.height > 0.6 ? STAYS[answer] : 0;
    this.up = answer ? this.height * falls(over - stays) : risen(t);
    const back = answer ? over - stays - FALLEN : -1;
    if (answer && passes(stays + FALLEN, before, over)) this.knock = 0.2;

    const stands = t - THUD;
    const leans = soft((stands - LEANS) / 0.35);
    const friend = world.players[foeOf(p.deal)] ?? world.players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up' && q.hiding < 0).sort((a, b) => dist(a, p) - dist(b, p))[0];
    // You, the friend, you. Its whole weight goes round with the look, a little, and back.
    const looks = friend && isAsked(p.deal) && p.deal !== Deal.left ? soft((stands - LOOKS[0]) / 0.28) * (1 - soft((stands - LOOKS[1]) / 0.28)) : 0;
    const there = friend ? wrap(atan2(friend.x - at.x, friend.z - at.z) - face) : 0;
    const turned = looks * max(-0.45, min(0.45, there * 0.5));
    // It lunges as it snaps, and rears before it snorts.
    const lunge = answer === 'sold' && stays ? soft(over / 0.06) * (1 - soft((over - 0.12) / 0.3)) : 0;
    const rears = answer === 'loyal' && stays ? soft(over / 0.13) * (1 - soft((over - 0.13) / 0.07)) : 0;
    const jerks = answer === 'loyal' && stays ? soft((over - 0.14) / 0.06) * (1 - soft((over - 0.22) / 0.2)) : 0;
    const shake = answer ? 0 : 0.02 * strains(t) * size;
    root.visible = this.up > 0.02;
    root.scale.setScalar(size);
    root.rotation.set(0.15 * leans * (1 - 0.4 * looks) + 0.13 * lunge - 0.2 * rears + 0.16 * jerks, face + turned, tilted(t), 'YXZ');
    root.position.set(at.x + sin(time * 61) * sin(time * 23) * shake + sin(face) * 0.22 * lunge * size, at.y - (1 - this.up) * 1.45 * size, at.z + cos(time * 53) * sin(time * 19) * shake + cos(face) * 0.22 * lunge * size);
    if (root.visible) {
      const you = wrap(atan2(p.x - at.x, p.z - at.z) - root.rotation.y);
      const mouth = answer ? (answer === 'sold' ? 0 : 0.12) : leans;
      const working = !answer && t < THUD + 0.1 ? 1 : looks > 0.02 && looks < 0.98 ? 0.7 : answer && over > stays ? 1 : 0;
      body!.update({ belly: 50, talk: 0, bloodMoon: false, tempt: answer === 'loyal' ? 0 : 1, maw: mouth, near: { yaw: looks > 0.5 ? wrap(there - turned) : max(-1.5, min(1.5, you)), pitch: 0 }, moved: working }, dt, time);
    }
    root.updateMatrixWorld();
    root.localToWorld(this.mouth.set(0, 0.5, 0.5));
    const shows = !answer && leans > 0.35;
    heart.visible = shows || this.given < 1;
    if (shows) {
      heart.position.copy(this.mouth);
      heart.rotation.set(0, root.rotation.y + 0.2 * sin(time * 1.3), 0);
      const pops = soft((leans - 0.35) / 0.4) * (1 + 0.25 * sin(min(1, (leans - 0.35) / 0.65) * Math.PI));
      heart.scale.setScalar(size * ((this.gap.wide < 170 ? 1 : 0.72) + max(0, sin(time * 5.2)) ** 6 * 0.14) * pops);
    } else if (heart.visible) {
      this.given += dt * 1.9;
      const g = min(1, max(0, this.given));
      heart.position.lerpVectors(this.from, this.mouth.set(p.x, p.y + 0.85, p.z), g * g);
      heart.position.y += 0.7 * g * (1 - g);
      heart.scale.setScalar(1.3 * size * (1 - 0.75 * g));
    }

    if (answer === 'loyal' && stays && over >= 0.17 && !this.snorted) {
      this.snorted = true;
      earth.snort(root.localToWorld(this.spot.set(0, 0.8, 0.5)), root.rotation.y);
      this.knock = max(this.knock, 0.1);
    }
    const [from, to] = RUNS;
    if (answer === 'sold') {
      root.localToWorld(this.mouth.set(0, 0.5, 0.55));
      // Several steps in one picture, or it would be a string of pearls.
      for (let i = 0; i < 4; i++) {
        const k = (before + ((i + 1) / 4) * dt - from) / (to - from);
        if (k < 0 || k > 1) continue;
        hands.forEach((h, n) => {
          const e = k * k * (3 - 2 * k), side = (n ? 1 : -1) * 0.25 * sin(e * Math.PI);
          earth.spark(this.mouth.x + (h.x - this.mouth.x) * e + cos(face) * side, this.mouth.y + (h.y - this.mouth.y) * e + 0.3 * sin(e * Math.PI), this.mouth.z + (h.z - this.mouth.z) * e - sin(face) * side, min(0.36, 0.3 * this.near(h)), 0.17);
        });
      }
      if (passes(to, before, over)) this.knock = max(this.knock, 0.3);
      const glows = over > to ? 1 - (over - to) / GLOWS : 0;
      if (glows > 0) for (const h of hands) earth.spark(h.x, h.y, h.z, (0.25 + 0.4 * glows) * min(1, 0.5 * this.near(h)), 0.06);
    }
    // Your own body answers: back from the thud, harder from what runs into your hands, a little from its breath.
    const hit = (since: number, much: number) => (since < 0 ? 0 : much * soft(since / 0.07) * Math.exp(-5.5 * max(0, since - 0.07)));
    this.flinch = (answer ? 0 : hit(stands, 0.07)) + (answer === 'sold' ? hit(over - to, 0.24) : answer === 'loyal' && stays ? hit(over - 0.17, 0.12) : 0);

    earth.update(t, back, dt, (0.75 + 0.25 * sin(time * 9)) * (answer === 'loyal' ? max(0, 1 - over * 4) : 1));
    const k = answer ? (answer === 'sold' ? 1 : max(0, 1 - over * 4)) * min(1, this.up) : max(0.35 * min(1, t / 0.2), min(1, this.up));
    Object.assign(light, { x: at.x + sin(face) * 1.05 * size, y: at.y + (0.25 + 0.5 * min(1, this.up)) * size, z: at.z + cos(face) * 1.05 * size });
    light.power = 9 * k * (0.9 + 0.1 * sin(time * 2.1));
    if (answer && back > 0 && !earth.root.visible && this.given >= 1 && over > to + GLOWS + 0.2) this.rest();
  }

  /** After the boat has left it comes for whoever has not paid (finale.ts). */
  take(due: { x: number; z: number; yaw: number; up: number; maw: number }, eye: THREE.Vector3, dt: number, time: number): void {
    const { body, light } = this;
    if (!body) return;
    const size = 3;
    // Half towards whoever watches, or the motor would hide its mouth.
    const yaw = due.yaw + 0.6 * wrap(atan2(eye.x - due.x, eye.z - due.z) - due.yaw);
    this.root.visible = body.root.visible = true;
    this.heart.visible = this.earth.root.visible = false;
    body.root.scale.setScalar(size);
    body.root.position.set(due.x, -0.05 - (1 - due.up) * 1.4 * size, due.z);
    body.root.rotation.set(0, yaw, 0);
    body.update({ belly: 50, talk: 0, bloodMoon: false, tempt: 1, maw: due.maw, moved: due.up < 1 ? 1 : 0 }, dt, time);
    Object.assign(light, { x: due.x + sin(yaw) * 3, y: 2.4, z: due.z + cos(yaw) * 3, power: 13 * due.up });
  }

  /** Makes room between the cards, or takes it back (weight.css). */
  private part(open: boolean): void {
    this.cards ??= document.getElementById('bargain');
    this.cards?.classList.toggle('faced', open);
  }

  private come(p: Player, camera: THREE.PerspectiveCamera): void {

    const { gap, at } = this;
    const [a, b] = [...(this.cards?.querySelectorAll('.offer button') ?? [])].map((e) => e.getBoundingClientRect());
    Object.assign(gap, b?.width ? { x: (a.right + b.left) / 2, wide: b.left - a.right } : { x: innerWidth / 2, wide: innerWidth });
    const eye = camera.position;
    // First on level ground where nothing stands between it and the camera either, then on a slope.
    for (const [clear, step] of [[true, 0.9], [false, 0.9], [false, 2.6]] as const) for (const away of step > 1 ? NEAR : innerWidth < innerHeight ? UPRIGHT : AWAY) {
      this.between(p, camera, away, p.y);
      const y = floorAt(at.x, at.z, p.y + 0.4, 0.4).y;
      if (Math.abs(y - p.y) > step) continue;
      this.between(p, camera, away, y);
      const r = this.size * 0.3;
      const around = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([u, v]) => isBlocked(at.x + u, at.z + v));
      if (y >= 0.1 && !around && clearLine(p, at) && (!clear || clearLine({ x: eye.x, y: p.y, z: eye.z }, at))) return;
    }
    // No room anywhere: then it comes through whatever is there, or up out of the water. Better than nobody asking.
    this.between(p, camera, 2.4, p.y);
    this.between(p, camera, 2.4, Math.max(0, p.y - 1.5, floorAt(at.x, at.z, p.y + 0.4, 0.4).y));
  }

  /** Puts it that far from you where it is seen between the cards, as big as they leave room for. */
  private between(p: Player, camera: THREE.PerspectiveCamera, away: number, y: number): void {
    const { gap, at, spot } = this;
    const x = (gap.x / innerWidth) * 2 - 1;
    let [from, to] = [-1.35, 1.35];
    for (let i = 0; i < 14; i++) {
      // To your right is a smaller angle.
      const turn = (from + to) / 2;
      spot.set(p.x + sin(p.aim + turn) * away, y + 0.6, p.z + cos(p.aim + turn) * away).project(camera);
      if (spot.x > x) from = turn;
      else to = turn;
    }

    Object.assign(at, { x: p.x + sin(p.aim + from) * away, y, z: p.z + cos(p.aim + from) * away });
    // Its cheeks may go a little behind the cards.
    const wide = min(gap.wide * 1.08, innerHeight * WIDE) / innerHeight;
    const deep = -spot.set(at.x, y + 0.6, at.z).applyMatrix4(camera.matrixWorldInverse).z;
    this.size = max(0.4, wide * 2 * Math.tan((camera.fov * Math.PI) / 360) * deep);

  }
}

/** Whom the real one looks at: whoever stands closest and can be seen by anybody, for a long time. Yaw and pitch as it sees them. */
export class Regard {
  /** What it says now is a lie: it cannot look at them. */
  aside = false;
  private who = -1;
  private until = 0;
  private turn = new THREE.Quaternion();
  private way = new THREE.Vector3();
  look(world: World, idol: THREE.Object3D, holder: number, speaks: boolean, time: number): { yaw: number; pitch: number } | undefined {
    const at = idol.position;
    // Nobody in hiding: its eyes may not tell where they are.
    const open = (p: Player, i: number) => i !== holder && p.status !== 'ghost' && p.status !== 'escaped' && p.hiding < 0 && !(p.under > 0) && hypot(p.x - at.x, p.z - at.z) < 9 && Math.abs(p.y - at.y) < 4;
    const now = world.players[this.who];
    if (!now || !open(now, this.who) || time > this.until) {
      let best = -1, far = 99;
      world.players.forEach((p, i) => {
        if (!open(p, i)) return;
        const d = hypot(p.x - at.x, p.z - at.z);
        if (d < far) [best, far] = [i, d];
      });
      if (best !== this.who) this.until = time + 4 + (best + 2) % 3;
      this.who = best;
    }
    // It speaks to the one who carries it, over its shoulder.
    const p = world.players[speaks && holder >= 0 ? holder : this.who];
    if (!p) return undefined;
    this.way.set(p.x - at.x, p.y + 1.2 - at.y - 0.85, p.z - at.z).applyQuaternion(this.turn.copy(idol.quaternion).invert());
    const yaw = atan2(this.way.x, this.way.z);
    if (speaks && this.aside) return { yaw: yaw > 0 ? -1.5 : 1.5, pitch: 0.2 };
    return { yaw, pitch: atan2(this.way.y, hypot(this.way.x, this.way.z)) };
  }
}
