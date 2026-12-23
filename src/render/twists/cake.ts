/** The tour company's cake: two tiers, icing that runs down, and candles that never go out. */
import * as THREE from 'three';
import { ball, shape, solid, tube, type Vec3 } from '../kit';
import { SMOOTH } from '../patterns';
import { GLOW_MAP, uncut } from '../sky';

const TAU = Math.PI * 2;
export function makeCake(): THREE.Object3D {
  const parts: THREE.BufferGeometry[] = [
    shape(tube(0.4, 0.36, 0.035, 28), '#b98a56', SMOOTH, { at: [0, 0.02, 0] }),
    shape(tube(0.31, 0.32, 0.2, 28), '#f0a3a6', SMOOTH, { at: [0, 0.135, 0] }),
    shape(tube(0.2, 0.205, 0.17, 24), '#f6dfc0', SMOOTH, { at: [0, 0.33, 0] }),
  ];
  // Icing: a soft rim on each tier, and drops of uneven length below it.
  const ice = (r: number, y: number, n: number, color: string) => {
    parts.push(shape(new THREE.TorusGeometry(r - 0.012, 0.03, 8, 30), color, SMOOTH, { at: [0, y, 0], turn: [Math.PI / 2, 0, 0] }), shape(tube(r - 0.01, r - 0.01, 0.03, 26), color, SMOOTH, { at: [0, y + 0.012, 0] }));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const long = 0.035 + ((i * 7) % 5) * 0.014;
      parts.push(shape(ball(0.026, 8), color, SMOOTH, { at: [Math.sin(a) * r, y - long, Math.cos(a) * r], size: [1, 1 + long * 22, 0.8] }));
    }
  };
  ice(0.32, 0.235, 13, '#fff3df');
  ice(0.205, 0.415, 9, '#e2574a');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    parts.push(shape(ball(0.034, 9), '#c9322f', SMOOTH, { at: [Math.sin(a) * 0.262, 0.275, Math.cos(a) * 0.262] }));
  }
  const flames: Vec3[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const at: Vec3 = [Math.sin(a) * 0.12, 0.49, Math.cos(a) * 0.12];
    parts.push(shape(tube(0.014, 0.014, 0.13, 8), i % 2 ? '#7cc4e0' : '#ffd772', SMOOTH, { at }));
    flames.push([at[0], 0.592, at[2]]);
  }
  const cake = solid(parts);
  const fire = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), new THREE.MeshBasicMaterial({ color: '#ffd98a', fog: false }));
  for (const at of flames) {
    const flame = fire.clone();
    flame.position.set(...at);
    flame.scale.set(0.8, 1.9, 0.8);
    cake.add(flame);
  }
  const halo = new THREE.Sprite(uncut(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#ffb45a', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 0.5));
  halo.position.y = 0.6;
  halo.scale.setScalar(1.1);
  cake.add(halo);
  return cake;
}
