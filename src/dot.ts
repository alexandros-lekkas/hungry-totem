import { pictureHeight } from './glass';
/** Where the dot is: in the middle of the window, and higher on an upright phone, whose lower third belongs to the thumbs. */
export const DOT = { high: 0 };
/** Pixels from the top. */
export const dotY = (): number => pictureHeight() * (0.5 - DOT.high);
