/** What is different tonight: its sign and its name, the same for everybody, whoever they are. A plain night has none. */
import './tonight.css';
import { nightOf } from './deck';
import { NIGHT, type Words } from './nightwords';
import type { World } from './sim/game';

type Tonight = Pick<World, 'twist' | 'map' | 'out' | 'lesson'>;
export function wordsOf(world: Tonight): Words | undefined {
  const night = nightOf(world);
  return world.lesson || night === 'plain' ? undefined : NIGHT[night];
}

/** One small plank, or nothing. What it means is said while somebody points at it, or after a tap. */
export function tonightStrip(world: Tonight): string {
  const words = wordsOf(world);
  if (!words) return '';
  const [look, name, tell] = words;
  return `<div class="tonight" tabindex="0" role="note" aria-label="${name}. ${tell}">${look}<b>${name}</b><span>${tell}</span></div>`;
}

/** It goes when the next card comes up (loading.ts), before anybody knows what kind of night that will be. */
export function showTonight(card: HTMLElement, world: Tonight): void {
  card.querySelector('#pinned')?.remove();
  const strip = tonightStrip(world);
  if (strip) card.append(Object.assign(document.createElement('div'), { id: 'pinned', innerHTML: strip }));
}
