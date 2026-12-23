/** What tonight's twist looks like. One group, made with the match; it draws nothing until something happens. */
import type * as THREE from 'three';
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

export const nightScene = (world: World): Night | undefined =>
  (world.twist?.name === 'drop' ? new DropScene(world) : world.twist?.name === 'rowboat' ? new RowScene() : world.twist?.name === 'beast' ? new BeastScene() : world.twist?.name === 'parrots' ? new ParrotScene() : undefined);
