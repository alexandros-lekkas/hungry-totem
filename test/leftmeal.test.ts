/** Leaving a match while the totem swallows him: nothing of that match may stay for the next one (render/gulp.ts). */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import type { Player, World } from '../src/sim/game';
import view from '../src/render/view.ts?raw';
import './measure';
import type { Person } from '../src/render/person';

const { Gulp } = await import('../src/render/gulp');

/** One match: people hang on `match`, and he is half way in. */
function swallowed(gulp: InstanceType<typeof Gulp>, match: THREE.Group) {
  const k = { id: 1, role: 'killer', status: 'up', x: 1, y: 0, z: 0, yaw: 0, under: 0.3, limp: 0, hiding: -1 };
  const totem = { id: 0, kind: 'totem', x: 0, y: 0, z: 0, holder: -1, hot: 1 };
  const world = { players: [k], items: [totem] } as unknown as World;
  const idol = new THREE.Group();
  const person = { root: new THREE.Group(), first: false, moves: 0, moved() { this.moves++; }, update() {} };
  match.add(person.root, idol);
  gulp.step(world, idol, 1 / 60);
  gulp.stone(world, idol, 1 / 60, 0);
  const play = () => gulp.play(k as unknown as Player, person as unknown as Person, 1 / 60, 0);
  expect(play()).toBe(true);
  expect(person.root.parent).toBe(gulp.root);
  return { person, idol, play };
}

it('takes him and the dark of its mouth away with the match, and the next feeding has both again', () => {
  const gulp = new Gulp();
  const [match, next] = [new THREE.Group(), new THREE.Group()];
  const { person, idol, play } = swallowed(gulp, match);
  expect(idol.children).toHaveLength(1);
  gulp.clear();
  expect(gulp.root.children).toHaveLength(0);
  expect(person.root.parent).toBe(match);
  expect(idol.children).toHaveLength(0);
  // Were it the same match, he stands where he is at once.
  const { moves } = person;
  expect(play()).toBe(false);
  expect(person.moves).toBe(moves + 1);
  expect(play()).toBe(false);
  expect(person.moves).toBe(moves + 1);
  expect(swallowed(gulp, next).idol.children).toHaveLength(1);
});

it('does so before the people of the old match are thrown away', () => {
  const begins = view.slice(view.indexOf('async begin('));
  expect(begins.indexOf('this.gulp.clear()')).toBeGreaterThan(0);
  expect(begins.indexOf('this.gulp.clear()')).toBeLessThan(begins.indexOf('p.dispose()'));
});
