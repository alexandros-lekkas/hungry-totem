/** Steps a tiny world with one of each shape of physics.ts, so that everything in the engine has run once. See main.ts. */
import RAPIER from '@dimforge/rapier3d-compat';

await RAPIER.init();
const { ColliderDesc: Shape, RigidBodyDesc: Body } = RAPIER;
const world = new RAPIER.World({ x: 0, y: -22, z: 0 });
world.timestep = 1 / 60;
world.createCollider(Shape.heightfield(4, 4, new Float32Array(25), { x: 8, y: 1, z: 8 }));
world.createCollider(Shape.cuboid(1, 1, 1).setTranslation(2, 0, 2));
world.createCollider(Shape.cylinder(1, 1).setTranslation(-2, 0, -2));
// Each lies in something already, so they touch at once.
const loose: [RAPIER.ColliderDesc, number, number, number][] = [
  [Shape.ball(0.3), 0, 0.29, 0], [Shape.roundCuboid(0.4, 0.4, 0.4, 0.05), 2, 1.4, 2], [Shape.cylinder(0.4, 0.3), -2, 1.39, -2], [Shape.capsule(0.3, 0.3), 0, 0.5, 0.4],
];
for (const [shape, x, y, z] of loose) world.createCollider(shape.setMass(5), world.createRigidBody(Body.dynamic().setTranslation(x, y, z).setCcdEnabled(true)));
const walker = world.createRigidBody(Body.kinematicPositionBased().setTranslation(0.5, 0.9, 0));
world.createCollider(Shape.capsule(0.3, 0.3), walker);
for (let i = 0; i < 8; i++) {
  walker.setNextKinematicTranslation({ x: 0.5 - i * 0.05, y: 0.9, z: 0 });
  world.step();
}
postMessage('done');
