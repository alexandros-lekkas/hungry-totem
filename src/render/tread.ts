/** Plants give way to whoever walks through them, and swing back behind. */
import * as THREE from 'three';
import type { Player } from '../sim/game';

const MOST = 4;
/** Who bends the plants: x, height of the feet, z, and how far around them (0 is nobody). */
export const TREADS = { value: Array.from({ length: MOST }, () => new THREE.Vector4()) };

interface Track { x: number; y: number; z: number; r: number }
let tracks: Track[] = [];

/** Every frame. Only the few nearest to the eye count. */
export function tread(players: Player[], eye: THREE.Vector3, dt: number): void {
  if (tracks.length !== players.length) tracks = players.map((p) => ({ x: p.x, y: p.y, z: p.z, r: 0 }));
  const [near, soft] = [1 - Math.exp(-14 * dt), 1 - Math.exp(-7 * dt)];
  players.forEach((p, i) => {
    const t = tracks[i];
    const there = p.status !== 'ghost' && p.status !== 'escaped' && p.hiding < 0;
    if (Math.hypot(p.x - t.x, p.z - t.z) > 3) t.r = 0;
    // Leaves are a little late, so they brush along the body.
    const k = t.r < 0.05 ? 1 : near;
    t.x += (p.x - t.x) * k;
    t.y += (p.y - t.y) * k;
    t.z += (p.z - t.z) * k;
    t.r += ((there ? (p.role === 'killer' ? 1.15 : 0.85) : 0) - t.r) * soft;
  });
  const order = tracks.filter((t) => t.r > 0.02).sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z));
  TREADS.value.forEach((v, i) => (order[i] ? v.set(order[i].x, order[i].y, order[i].z, order[i].r) : v.set(0, -999, 0, 0)));
}

/** For the vertex shader, once `root` (where the plant stands) and `transformed` are known. */
export const TREAD_GLSL = `
  for (int i = 0; i < ${MOST}; i++) {
    vec4 who = treads[i];
    if (who.w < 0.02 || abs(root.x - who.x) > 3.0 || abs(root.z - who.z) > 3.0) continue;
    mat3 m = mat3(modelMatrix) * mat3(instanceMatrix);
    vec3 off3 = m * transformed;
    vec3 from = root + off3 - who.xyz;
    float d = length(from.xz);
    // The root holds, what hangs over your head is left alone.
    float free = smoothstep(0.02, 0.4, off3.y) * smoothstep(-0.4, 0.1, from.y) * (1.0 - smoothstep(1.5, 2.1, from.y));
    float push = max(0.0, who.w - d) * free;
    if (push <= 0.0) continue;
    // What is right under the feet is pressed down, not spread: its corners lie on both sides of them.
    vec3 away = vec3(from.x, 0.0, from.z) / max(d, who.w) * push;
    away.y = -min(push * 0.75, max(0.0, off3.y - 0.04));
    transformed += transpose(m) * away / dot(m[1], m[1]);
  }`;

/** After it: a plant you stand in lies low before your eyes, and round whoever lies on the ground (`prone`) all of them do, all of it by the same measure, so no petal is drawn out into a spike. */
export const EYES_GLSL = `
  float squat = 1.0 - smoothstep(0.45 + 0.75 * prone, 1.4 + 1.6 * prone, length(root.xz - cameraPosition.xz));
  if (squat > 0.0 && abs(root.y - cameraPosition.y) < 3.5) {
    mat3 m = mat3(modelMatrix) * mat3(instanceMatrix);
    float up = (m * transformed).y;
    transformed -= transpose(m) * vec3(0.0, max(0.0, up) * mix(0.65, 0.94, prone) * squat * (1.0 - smoothstep(1.9, 3.2, up)), 0.0) / dot(m[1], m[1]);
  }`;
