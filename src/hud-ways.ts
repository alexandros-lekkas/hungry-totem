/** Every way off this island that this match really has: what the page before it says of them (start/pages.ts). */
import { icon } from './hud-icons';
import { mapSign } from './map-icons';
import { seatsFor } from './sim/balloon';
import { isPart, type World } from './sim/game';

export interface WayOut { way: number; name: string; words: string; /** Markup: the round sign, and what it costs, each in an <em>. */ sign: string; needs: string }
/** Who sits in the basket: heads of ours as stickers, like the parts. Files in public/art (lane icons); none yet, and then their place stays free. */
const SEATS: string[] = [];
const em = (inside: string) => `<em>${inside}</em>`;

/** The same for everybody, whoever they are. The balloon is there on its own night only, and its radio wakes late. */
export const ways = (world: Pick<World, 'items' | 'players' | 'out'>): WayOut[] => [
  { way: 1, name: 'Boat', words: 'Find the parts.', sign: mapSign('boat'), needs: world.items.filter(isPart).map((i) => em(icon(`no ${i.kind}`))).join('') },
  ...(world.out && !world.out.left ? [{ way: 2, name: 'Balloon', words: 'Later: call it by radio.', sign: mapSign('balloon'), needs: SEATS.slice(0, seatsFor(world.players.length)).map((file) => em(`<img src="/art/${file}.webp" alt="">`)).join('') }] : []),
];
