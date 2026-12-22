/** Draws the island and everyone on it. */
import * as THREE from 'three';
import { BOAT, CAMP, MAP, OBSTACLES, PIER, PIER_SIZE, PLACES, dist, groundHeight, landHeight, pierPoint } from '../sim/island';
import { GONE, IN_BOAT, isPart, type World } from '../sim/game';
import { Person, faceted, makeBoat, makeFlames, makeItem, makePier, makeTotem, scenery, type Totem } from './models';

const NIGHT = new THREE.Color('#1d3a4d');
const BLOOD = new THREE.Color('#5a1620');

export interface CameraPose {
  yaw: number;
  pitch: number;
}

export class View {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.1, 260);
  private moon = new THREE.DirectionalLight('#b4d0ff', 2.1);
  private sky = new THREE.HemisphereLight('#a9c8ec', '#6d7a62', 2.3);
  private fog = new THREE.FogExp2(NIGHT, 0.034);
  private lanterns: THREE.PointLight[] = [];
  private fireLight = new THREE.PointLight('#ff9a45', 60, 22, 1.7);
  private flames = makeFlames();
  private beam = new THREE.Group();
  private soil = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  private water: THREE.Mesh;
  private moonDisc: THREE.Mesh;
  private boat = makeBoat();
  private people: Person[] = [];
  private items: THREE.Object3D[] = [];
  private glows: THREE.Mesh[] = [];
  private totem: Totem = makeTotem();
  /** Everything that belongs to one island. Rebuilt when a match brings a new one. */
  private land = new THREE.Group();
  private landMap = -1;
  private match = new THREE.Group();
  private names: THREE.Sprite[] = [];
  private red = 0;
  private shake = 0;
  private talk = 0;
  private eye = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.scene.fog = this.fog;
    this.scene.background = this.fog.color;

    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    this.moon.shadow.bias = -0.0006;
    this.moon.shadow.normalBias = 0.04;
    Object.assign(this.moon.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 110 });
    this.scene.add(this.sky, this.moon, this.moon.target, this.land, this.match);
    this.water = this.makeWater();
    this.scene.add(this.water);

    this.boat.rotation.order = 'YXZ';
    this.scene.add(this.boat, this.flames, this.fireLight);

    for (let i = 0; i < 3; i++) {
      const lamp = new THREE.PointLight('#ffd391', 0, 15, 1.6);
      this.lanterns.push(lamp);
      this.scene.add(lamp);
    }
    this.makeLighthouseBeam();
    this.moonDisc = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: '#f3f0dc', fog: false }));
    this.scene.add(this.moonDisc, this.makeStars());
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  private resize(): void {
    const { innerWidth: w, innerHeight: h } = window;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private buildLand(): void {
    if (this.landMap === MAP) return;
    this.landMap = MAP;
    empty(this.land);
    const pier = makePier(PIER_SIZE.length);
    pier.position.set(PIER.x, PIER_SIZE.top, PIER.z);
    pier.rotation.y = PIER.yaw;
    this.land.add(this.makeGround(), pier);
    this.plantScenery();
    this.flames.position.set(CAMP.x, groundHeight(CAMP.x, CAMP.z), CAMP.z);
    this.fireLight.position.copy(this.flames.position).y += 1.7;
    const tower = OBSTACLES.find((o) => o.kind === 'tower')!;
    this.beam.position.set(tower.x, groundHeight(tower.x, tower.z) + 10, tower.z);
  }

  private makeGround(): THREE.Mesh {
    const size = 184;
    const geo = new THREE.PlaneGeometry(size, size, 184, 184).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color('#d9c08c');
    const wet = new THREE.Color('#8f8464');
    const grass = new THREE.Color('#4a8c4c');
    const deep = new THREE.Color('#37723f');
    const path = new THREE.Color('#9b8558');
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = landHeight(x, z);
      pos.setY(i, h);
      const patch = Math.sin(x * 0.31 + Math.sin(z * 0.17) * 2) * Math.sin(z * 0.27) * 0.5 + 0.5;
      c.copy(grass).lerp(deep, patch);
      c.lerp(sand, THREE.MathUtils.smoothstep(2.2 - h + patch * 0.35, 0.15, 0.7));
      c.lerp(wet, THREE.MathUtils.smoothstep(0.35 - h, 0, 0.5));
      for (const p of PLACES) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < p.flat) c.lerp(path, 0.55 * THREE.MathUtils.smoothstep(p.flat - d, 0, 2.5));
      }
      c.offsetHSL(0, 0, (Math.sin(x * 12.9 + z * 78.2) * 0.5) * 0.03);
      c.toArray(colors, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.soil);
    mesh.receiveShadow = true;
    return mesh;
  }

  private makeWater(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(420, 420, 90, 90).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: '#1f6d8c', roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.82, flatShading: true });
    return new THREE.Mesh(geo, mat);
  }

  private plantScenery(): void {
    const kinds = new Map<string, typeof OBSTACLES>();
    for (const o of OBSTACLES) kinds.set(o.kind, [...(kinds.get(o.kind) ?? []), o]);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (const [kind, list] of kinds) {
      const mesh = new THREE.InstancedMesh(scenery[kind as keyof typeof scenery](), faceted, list.length);
      list.forEach((o, i) => {
        const tall = kind === 'rock' && dist(o, PLACES[6]) < 6 ? 2.9 : 1;
        dummy.position.set(o.x, groundHeight(o.x, o.z) - 0.08, o.z);
        dummy.rotation.set(0, o.turn, 0);
        dummy.scale.set(o.scale, o.scale * tall, o.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, tint.setHSL(0.1, 0.1, 0.88 + ((i * 37) % 13) / 100));
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.land.add(mesh);
    }
  }

  private makeLighthouseBeam(): void {
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffe9a8', transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    for (const turn of [0, Math.PI]) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 0.5, 46, 20, 1, true).translate(0, 23, 0).rotateX(Math.PI / 2 + 0.07), mat);
      cone.rotation.y = turn;
      this.beam.add(cone);
    }
    this.scene.add(this.beam);
  }

  private makeStars(): THREE.Points {
    const at: number[] = [];
    for (let i = 0; i < 500; i++) {
      const a = i * 2.39996;
      const y = 0.12 + ((i * 61) % 500) / 580;
      const r = Math.sqrt(1 - y * y);
      at.push(Math.cos(a) * r * 200, y * 200, Math.sin(a) * r * 200);
    }
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    return new THREE.Points(geo, new THREE.PointsMaterial({ color: '#dcebff', size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.75 }));
  }

  /** Build the people and things for a new match. */
  begin(world: World, me: number): void {
    this.buildLand();
    empty(this.match);
    this.people = world.players.map((p) => new Person(p.role === 'killer', p.look, world.killerLook));
    this.totem = makeTotem();
    this.items = world.items.map((i) => (i.kind === 'totem' ? this.totem.root : makeItem(i.kind)));
    this.glows = world.items.map((i) => {
      const color = i.kind === 'totem' ? '#7dffb0' : '#ffd86b';
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.42, 5, 14, 1, true).translate(0, 2.5, 0),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      );
      mesh.visible = false;
      return mesh;
    });
    this.names = world.players.map((p) => nameTag(p.id === me ? '' : p.name));
    for (const p of this.people) this.match.add(p.root);
    this.match.add(...this.items, ...this.glows, ...this.names);
    this.red = 0;
  }

  speak(): void {
    this.talk = 2.4;
  }

  bump(amount: number): void {
    this.shake = Math.max(this.shake, amount);
  }

  render(world: World, me: number, pose: CameraPose, dt: number, time: number, showcase: boolean): void {
    const mine = world.players[me];
    this.red += ((world.bloodMoon ? 1 : 0) - this.red) * Math.min(1, dt * 0.7);
    this.fog.color.copy(NIGHT).lerp(BLOOD, this.red);
    this.fog.density = (showcase ? 0.022 : 0.036) + this.red * 0.006;
    this.moon.color.set('#a9cbff').lerp(new THREE.Color('#ff6a5a'), this.red);
    (this.moonDisc.material as THREE.MeshBasicMaterial).color.set('#f3f0dc').lerp(new THREE.Color('#ff4a3a'), this.red);

    world.players.forEach((p, i) => {
      const person = this.people[i];
      person?.update(p, dt, time);
      if (!person) return;
      if (p.status === 'ghost' && mine?.status !== 'ghost' && world.phase !== 'over') person.root.visible = false;
      const tag = this.names[i];
      tag.visible = person.root.visible && i !== me && p.role !== 'killer' && !!mine && dist(p, mine) < 16 && !showcase;
      tag.position.set(p.x, p.y + 2.5, p.z);
    });
    this.placeItems(world, dt, time, mine?.role === 'killer', showcase);
    this.placeCamera(world, me, pose, dt, time, showcase);
    // Backed against a wall, the camera ends up in your own head.
    if (mine && !showcase && Math.hypot(this.eye.x - mine.x, this.eye.y - mine.y - 1.5, this.eye.z - mine.z) < 1.5) this.people[me].root.visible = false;
    this.placeLights(world, me, time);

    const swell = this.water.geometry.attributes.position;
    for (let i = 0; i < swell.count; i++) {
      swell.setY(i, Math.sin(swell.getX(i) * 0.35 + time) * 0.09 + Math.sin(swell.getZ(i) * 0.42 + time * 1.3) * 0.08 - 0.05);
    }
    swell.needsUpdate = true;
    this.flames.children.forEach((f, i) => f.scale.set(1 + Math.sin(time * 9 + i) * 0.1, 1 + Math.sin(time * 12 + i * 2) * 0.17, 1));
    this.fireLight.intensity = 55 + Math.sin(time * 11) * 8 + Math.sin(time * 23) * 5;
    this.beam.rotation.y = time * 0.45;

    const leaving = world.sailing > 0 && world.sailing < 2 ? 2 - world.sailing : world.phase === 'over' && world.engine >= 1 ? 2 : 0;
    const out = leaving * leaving * 2;
    this.boat.position.set(BOAT.x + Math.sin(PIER.yaw) * out, 0.25 + Math.sin(time * 1.4) * 0.07, BOAT.z + Math.cos(PIER.yaw) * out);
    this.boat.rotation.set(Math.sin(time) * 0.03, PIER.yaw, Math.sin(time * 1.2) * 0.05 + (world.engine > 0 ? Math.sin(time * 40) * 0.008 : 0));
    this.renderer.render(this.scene, this.camera);
  }

  private placeItems(world: World, dt: number, time: number, hunting: boolean, showcase: boolean): void {
    this.talk = Math.max(0, this.talk - dt);
    let slot = 0;
    world.items.forEach((item, i) => {
      const obj = this.items[i];
      const glow = this.glows[i];
      obj.visible = item.holder !== GONE && item.lost <= 0;
      glow.visible = false;
      const holder = world.players[item.holder];
      if (holder) {
        // Carried overhead, where everyone can see who has what. The totem faces its carrier's camera.
        const top = holder.role === 'killer' ? 3.35 : 2.12;
        obj.position.set(holder.x, holder.y + top + Math.sin(time * 9) * 0.03 * Math.min(1, holder.speed / 4), holder.z);
        obj.rotation.set(0, holder.yaw + (item.kind === 'totem' ? Math.PI : 0), 0);
        obj.visible = holder.hiding < 0;
      } else if (item.holder === IN_BOAT) {
        const seat = pierPoint(PIER_SIZE.length - 4.6 + slot++ * 0.9, 3.1);
        obj.position.set(seat.x, 0.35 + Math.sin(time * 1.4) * 0.07, seat.z);
      } else {
        obj.position.set(item.x, item.y, item.z);
        if (item.flying) obj.rotation.x += dt * 9;
        else obj.rotation.set(0, item.kind === 'totem' ? Math.sin(time * 0.6) * 0.7 : i * 1.3, 0);
        const special = item.kind === 'totem' || (isPart(item) && (!hunting || world.bloodMoon));
        glow.visible = special && obj.visible;
        glow.position.copy(obj.position);
      }
    });
    if (showcase) {
      const t = this.totem.root;
      const y = groundHeight(CAMP.x, CAMP.z);
      t.visible = true;
      t.position.set(CAMP.x, y + 0.1, CAMP.z + 2.4);
      t.rotation.set(0, Math.sin(time * 0.5) * 0.25, 0);
      this.glows[world.items.findIndex((i) => i.kind === 'totem')].visible = false;
    }
    const size = showcase ? 2 : 1;
    const chatter = this.talk > 0 ? Math.abs(Math.sin(time * 15)) : Math.max(0, Math.sin(time * 1.3)) * 0.25;
    this.totem.jaw.position.y = 0.2 - chatter * 0.17;
    this.totem.jaw.rotation.x = chatter * 0.25;
    this.totem.root.scale.set(size, size * (1 + chatter * 0.07), size);
    this.totem.pupils.forEach((p, i) => {
      const a = time * (this.talk > 0 ? 14 : 1.1) + i * 1.9;
      p.position.set(Math.cos(a) * 0.055, Math.sin(a * 1.2) * 0.055, 0.125);
    });
  }

  private placeCamera(world: World, me: number, pose: CameraPose, dt: number, time: number, showcase: boolean): void {
    const cam = this.camera;
    if (showcase || !world.players[me]) {
      const y = groundHeight(CAMP.x, CAMP.z);
      const a = Math.sin(time * 0.12) * 0.22;
      cam.position.set(CAMP.x + Math.sin(a) * 7.6, y + 2.1, CAMP.z + 2.4 + Math.cos(a) * 7.6);
      // Look a little to the left, so the totem sits to the right of the menu.
      cam.lookAt(CAMP.x - 1.9, y + 1.75, CAMP.z + 2);
      this.moonDisc.position.copy(cam.position).add(new THREE.Vector3(-90, 85, -120));
      this.moonDisc.lookAt(cam.position);
      return;
    }
    const p = world.players[me];
    const big = p.role === 'killer';
    const far = big ? 5.6 : 4.3;
    const up = p.y + (big ? 2.9 : 1.95);
    const flat = Math.cos(pose.pitch);
    const fx = Math.sin(pose.yaw) * flat;
    const fz = Math.cos(pose.yaw) * flat;
    // Slightly over the shoulder, so you can see what is in front of you.
    const sx = p.x - Math.cos(pose.yaw) * 0.8;
    const sz = p.z + Math.sin(pose.yaw) * 0.8;
    let reach = far;
    for (let d = 0.6; d < far; d += 0.4) {
      const x = sx - fx * d;
      const z = sz - fz * d;
      const blocked = OBSTACLES.some((o) => o.r > 0.6 && Math.hypot(o.x - x, o.z - z) < o.r + 0.15);
      if (blocked || up + Math.sin(pose.pitch) * d < groundHeight(x, z) + 0.3) {
        reach = Math.max(0.9, d - 0.4);
        break;
      }
    }
    const want = new THREE.Vector3(sx - fx * reach, up + Math.sin(pose.pitch) * reach, sz - fz * reach);
    if (this.eye.distanceTo(want) > 8) this.eye.copy(want);
    else this.eye.lerp(want, 1 - Math.exp(-28 * dt));
    this.shake = Math.max(0, this.shake - dt * 1.6);
    cam.position.copy(this.eye);
    cam.position.x += Math.sin(time * 61) * this.shake * 0.22;
    cam.position.y += Math.sin(time * 73) * this.shake * 0.22;
    cam.lookAt(this.eye.x + fx * 10, this.eye.y - Math.sin(pose.pitch) * 10, this.eye.z + fz * 10);
    this.moonDisc.position.copy(cam.position).add(new THREE.Vector3(-90, 85, -120));
    this.moonDisc.lookAt(cam.position);
  }

  private placeLights(world: World, me: number, time: number): void {
    const centre = world.players[me] ?? CAMP;
    const y = groundHeight(centre.x, centre.z);
    // Move in whole steps so shadow edges do not crawl.
    const x = Math.round(centre.x * 2) / 2;
    const z = Math.round(centre.z * 2) / 2;
    this.moon.position.set(x - 24, y + 42, z - 30);
    this.moon.target.position.set(x, y, z);
    const lit = world.players
      .filter((p) => p.lantern && p.status === 'up' && p.hiding < 0 && p.role !== 'killer')
      .sort((a, b) => dist(a, centre) - dist(b, centre));
    this.lanterns.forEach((lamp, i) => {
      const p = lit[i];
      lamp.intensity = p ? 17 + Math.sin(time * 13 + i) : 0;
      if (p) lamp.position.set(p.x + Math.sin(p.yaw) * 0.5, p.y + 1.7, p.z + Math.cos(p.yaw) * 0.5);
    });
  }

  /** Mean frame cost helper for tests. */
  get stats() {
    return this.renderer.info.render;
  }

  get element(): HTMLCanvasElement {
    return this.canvas;
  }
}

/** Takes everything out of a group and frees its graphics memory. */
function empty(group: THREE.Group): void {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
    if (o instanceof THREE.Sprite) o.material.map?.dispose();
  });
  group.clear();
}

function nameTag(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 56;
  const c = canvas.getContext('2d')!;
  c.font = '34px "Lilita One"';
  c.textAlign = 'center';
  c.lineWidth = 7;
  c.strokeStyle = '#10212c';
  c.fillStyle = '#fff';
  c.strokeText(text, 128, 40);
  c.fillText(text, 128, 40);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false }));
  sprite.scale.set(1.9, 0.42, 1);
  return sprite;
}
