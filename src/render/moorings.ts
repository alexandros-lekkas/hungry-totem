/** The two ropes that tie the boat to the pier: they hang while it waits, stretch when the motor pulls, and tear when it goes. */
import * as THREE from 'three';
import { PIER_SIZE, pierPoint } from '../sim/island';

const { sin, cos, max, min, exp, atan2, PI } = Math;
/** Round which post, m along the pier, and where on the boat. */
const TIES: [post: number, side: number, ahead: number][] = [[22.2, -0.82, 1.9], [18.6, -1.0, -2.2]];
/** Of each half of a rope. */
const LINKS = 7;
const UP = new THREE.Vector3(0, 1, 0);
const [A, B, P, Q, M, D, SIZE] = Array.from({ length: 7 }, () => new THREE.Vector3());
const [TURN, MATRIX] = [new THREE.Quaternion(), new THREE.Matrix4()];

export class Moorings {
  readonly mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6, 1), new THREE.MeshStandardMaterial({ color: '#a08d62', roughness: 1 }), TIES.length * 2 * LINKS);
  constructor() { this.mesh.frustumCulled = false; }

  /** `gone`: seconds since they tore, below 0 while they hold. `pull`: 0 to 1, how hard the motor tears at them. */
  update(boat: THREE.Object3D, gone: number, pull: number): void {
    const { mesh } = this;
    mesh.visible = gone < 7;
    if (!mesh.visible) return;
    boat.updateMatrixWorld();
    TIES.forEach(([post, side, ahead], n) => {
      const at = pierPoint(post, 1.98);
      A.set(at.x, PIER_SIZE.top + 0.45, at.z);
      boat.localToWorld(B.set(side, 0.72, ahead));
      const held = gone < 0;
      M.lerpVectors(A, B, 0.5);
      for (const end of [0, 1]) {
        const from = end ? B : A;
        P.copy(from);
        const way = atan2(at.x - B.x, at.z - B.z) + (end ? 0 : PI);
        // Behind the boat it drags.
        const rest = end ? 0.75 : 0;
        for (let i = 0; i < LINKS; i++) {
          if (held) {
            const k = (i + 1) / LINKS;
            Q.lerpVectors(from, M, k).y -= (0.42 - 0.4 * pull) * (1 - (1 - k) ** 2);
          } else {
            // A whip: the loose end comes last. It swings down until it hangs, and floats where it meets the sea.
            const t = max(0, gone - i * 0.085);
            const lean = rest + (PI / 2 + 0.9 * sin(min(1, t * 6) * PI) - rest) * exp(-t * 2.6) * cos(t * 6.5);
            Q.set(sin(way) * sin(lean), -cos(lean), cos(way) * sin(lean)).multiplyScalar(1.15 / LINKS).add(P);
            Q.y = max(Q.y, 0.04);
          }
          const long = max(1e-3, D.subVectors(Q, P).length());
          TURN.setFromUnitVectors(UP, D.divideScalar(long));
          mesh.setMatrixAt((n * 2 + end) * LINKS + i, MATRIX.compose(P.lerp(Q, 0.5), TURN, SIZE.set(1, long * 1.06, 1)));
          P.copy(Q);
        }
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
}
