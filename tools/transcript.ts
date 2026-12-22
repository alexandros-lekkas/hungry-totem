/**
 * Plays whole matches without a screen and prints every word in order, with what caused it.
 *   npx vite build --ssr tools/transcript.ts --outDir <dir> && node <dir>/transcript.js [first seed] [how many] [keeper]
 * Computer players stand in for people. One of them looks after the totem: `feeds`, `starves`, `throws`, or `killer` (the killer has it).
 */
declare const process: { argv: string[] };
import { Bots } from '../src/sim/bots';
import { Game, ON_GROUND, TICK, idleInput, type GameEvent, type Player } from '../src/sim/game';
import { nearestPlace } from '../src/sim/island';
import { RIDDLE } from '../src/story';
import { physicsReady } from '../src/sim/physics';

const [first = '1', many = '1', wanted] = process.argv.slice(2);
const KEEPERS = ['feeds', 'starves', 'throws', 'killer'] as const;
const NAMES = ['Alex', 'Nikos', 'Mia', 'Todd', 'Linda'];
const nameOf = (text: string) => Object.keys(RIDDLE).find((name) => text.includes(RIDDLE[name]));
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function play(seed: number, keeper: string): void {
  const game = new Game(NAMES.map((name, look) => ({ name, bot: false, look })), seed, seed);
  const bots = new Bots(game, seed);
  const w = game.world;
  const guests = w.players.filter((p) => p.role !== 'killer');
  const who = keeper === 'killer' ? game.killer! : guests[seed % guests.length];
  const roles = w.players.map((p) => `${p.name} ${p.role === 'killer' ? w.killerLook : p.role}`).join(', ');
  console.log(`\n=== Match ${seed}. Keeper: ${who.name}, who ${keeper === 'killer' ? 'is the killer' : keeper + ' it'}. (${roles}) ===`);
  const say = (kind: string, text: string) => console.log(`${clock(w.time).padStart(5)}  ${kind.padEnd(26)} ${text}`);
  let grabAt = 32;
  let mealAt = 70;
  let throwAt = keeper === 'throws' ? 105 : Infinity;
  let holder = ON_GROUND;
  const food = w.players.map(() => 0);

  /** Whether a hint was true, for whoever reads this. The player cannot tell. */
  const truth = (e: Extract<GameEvent, { type: 'tip' }>): string => {
    if (!e.place) return '';
    const part = w.items.find((i) => i.kind === e.about);
    const real = part ? [part] : e.about === 'hunter' ? [game.killer!] : w.players.filter((p) => p.role === 'survivor' && p.status === 'up');
    return real.some((o) => nearestPlace(o).name === e.place) ? '   [true]' : '   [lie]';
  };

  for (let tick = 0; tick < 1100 / TICK && w.phase !== 'over'; tick++) {
    for (const p of w.players) {
      const input = bots.think(p);
      if (p === who && p.status === 'up' && p.limp <= 0) {
        const totem = game.totem;
        if (totem.holder === ON_GROUND && totem.lost <= 0 && w.time > grabAt && p.carry < 0 && p.hiding < 0 && (keeper === 'killer' ? w.killerWait <= 0 : true)) {
          // Saves the walk there. Everything after this is the real rules.
          game.physics.placeItem(totem.id, p.x, p.y + 0.4, p.z);
          Object.assign(totem, { x: p.x, y: p.y + 0.4, z: p.z, hot: 0 });
          input.tapUse = true;
        }
        const mine = totem.holder === p.id;
        if (mine && w.time > throwAt) {
          throwAt = w.time + 80;
          grabAt = w.time + 9;
          input.act = true;
        } else if (mine) input.act = input.drop = false;
        if (mine && w.time > mealAt && keeper !== 'starves') {
          mealAt = w.time + 38 + ((seed * 7 + tick) % 40);
          p.food = Math.max(1, p.food);
          input.feed = true;
        } else if (mine) input.feed = false;
      }
      game.drive(p, input);
    }
    game.step();
    for (const e of game.events) {
      // People solve the riddles. Their stand-ins cannot.
      bots.hear((e.type === 'tip' ? { ...e, place: e.place ?? nameOf(e.text) } : e) as never);
      if (e.type === 'news') say('ALL READ', e.text);
      else if (e.type === 'tip') {
        const p = w.players[e.to];
        say(`${e.by ? 'reads' : 'totem'} -> ${p.name} (${p.role[0]})`, `${e.text}${truth(e)}`);
      } else if (e.type === 'end') {
        console.log('       RESULTS');
        e.lines.forEach((line, i) => console.log(`         ${w.players[i].name}, ${w.players[i].role === 'survivor' ? w.players[i].status === 'escaped' ? 'escaped' : 'stuck' : w.players[i].role}: ${line}`));
        console.log(`         Totem: ${e.last}`);
      }
    }
    game.events = [];
    const now: Player | undefined = w.players[game.totem.holder];
    if (game.totem.holder !== holder) {
      holder = game.totem.holder;
      say('  .', now ? `${now.name} has the totem at the ${nearestPlace(now).name}` : 'nobody has the totem');
    }
    for (const p of w.players) {
      if (p.food < food[p.id] && p === who) say('  .', `${p.name} used some food. Belly ${Math.round(w.belly)}`);
      food[p.id] = p.food;
    }
  }
  if (w.phase !== 'over') console.log('       (stopped after 18 minutes)');
}

// One evening on one browser: the story remembers what the matches before used.
const kept = new Map<string, string>();
Object.assign(globalThis, { window: globalThis });
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) } });
await physicsReady;
void idleInput;
for (let i = 0; i < Number(many); i++) play(Number(first) + i, wanted ?? KEEPERS[(Number(first) + i) % KEEPERS.length]);
