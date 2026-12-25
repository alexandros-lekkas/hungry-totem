/** What tonight's twist looks like. One group, made with the match; it draws nothing until something happens. */
import * as THREE from 'three';
import type { World } from '../../sim/game';
import { BeastScene } from './beast';
import { DropScene } from './drop';
import { ParrotScene } from './parrots';
import { RowScene } from './rowboat';

export interface Spark { x: number; y: number; z: number; power: number; color?: THREE.Color }
export interface Night {
  readonly root: THREE.Object3D;
  /** For the lamps of view.ts. */
  spark?: Spark;
  update(world: World, camera: THREE.Camera, dt: number, time: number): void;
}

/** Several at once. */
class ChaosScene implements Night {
  readonly root = new THREE.Group();
  spark?: Spark;
  private all: Night[];
  constructor(world: World) {
    this.all = [new DropScene(world), new BeastScene()];
    this.root.add(...this.all.map((n) => n.root));
  }
  update(world: World, camera: THREE.Camera, dt: number, time: number): void {
    for (const n of this.all) n.update(world, camera, dt, time);
    this.spark = this.all.find((n) => n.spark)?.spark;
  }
}

export const nightScene = (world: World): Night | undefined =>
  (world.twist?.name === 'chaos' ? new ChaosScene(world) : world.twist?.name === 'drop' ? new DropScene(world) : world.twist?.name === 'rowboat' ? new RowScene() : world.twist?.name === 'beast' ? new BeastScene() : world.twist?.name === 'parrots' ? new ParrotScene() : undefined);
