/** What is different tonight: one photo on the card, the same for everybody, whoever they are. A plain night has none. */
import './tonight.css';
import { card as about, nightOf, type Night } from './deck';
import { mapSign } from './map-icons';
import type { World } from './sim/game';

/** public/art/tonight-*.webp. Neither a killer nor anybody of the crew may be in one. */
export const PHOTOS: readonly Night[] = ['balloon', 'boar', 'crate', 'drums', 'slides', 'mill', 'bells', 'heads', 'chaos'];
export function photoOf(world: Pick<World, 'twist' | 'map' | 'lesson'>): Night | undefined {
  const night = nightOf(world);
  return !world.lesson && PHOTOS.includes(night) ? night : undefined;
}

/** It goes when the next card comes up (loading.ts), before anybody knows what kind of night that will be. */
export function showTonight(card: HTMLElement, world: Pick<World, 'twist' | 'map' | 'lesson'>): void {
  card.querySelector('#pinned')?.remove();
  const photo = photoOf(world);
  if (!photo) return;
  // The house has the sign it has on the map and in the world.
  const box = document.createElement('figure');
  box.id = 'pinned';
  box.innerHTML = `<img src="/art/tonight-${photo}.webp" width="400" height="320" alt="" />${about(photo).house ? `<i>${mapSign('padlock')}</i>` : ''}<figcaption>Tonight</figcaption>`;
  card.append(box);
}
