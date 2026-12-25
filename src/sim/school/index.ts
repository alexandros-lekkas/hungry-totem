import type { ChapterCard } from './chapter';
import { deal } from './deal';
import { dead } from './dead';
import { save } from './save';
import { stop } from './stop';
import { FIRST } from './first';
import { KILLER } from './killer';

/** In the order they stand on the screen. */
export const CHAPTERS: ChapterCard[] = [FIRST, KILLER, stop, save, dead, deal];
