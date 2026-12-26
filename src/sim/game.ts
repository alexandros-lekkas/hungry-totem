/**
 * The rules of a match. Pure logic: no rendering, no network, no clock.
 * The host's browser runs this and sends the result to everyone else.
 */
import {
  BOAT, CAMP, DOCK, HIDING_SPOTS, LOOSE, PLACES, ROADS, SIZE, SPOTS, TRAILS,
  LOCKS, buildIsland, clamp, clearLine, dist, fits, floorHeight, inlandAt, isBlocked, landHeight, makeRng, roofAt, setMovable, sizeFor,
  type Vec2,
} from './island';
import type { Show } from './show';
import { AIMS, PERSON, Pose, aimed, angleBetween, canTouch, climbing, dragged, handRoom, heightOf, jostle, holdPoint, movePlayer, radiusOf, reach, type Input, type Mover, type Role } from './move';
import { Emotes } from './emotes';
import { ELBOW_ROOM, lookOut, roomy, spotFor, unsteady, viewFrom } from './arrive';
import { Nests, beginBy, firstNests, type Nest } from './clues';
import { Ground } from './bored';
import { Meal, pull, spitOut } from './meal';
import { Vigil, comeUp } from './vigil';
import { gripped } from './bored';
import { bounty } from './bounty';
import { FLAT, FLOORED, HARDENED, KNEEL, Musket, gunOf, light, raise } from './musket';
import { besidePrize, besideStand, layPrizes } from './prizes';
import { hiccups } from './drink';
import { pestered } from './hive';
import { Gadgets, isGadget, mayPocket, type GadgetKind } from './gadgets';
import { useOf } from './uses';
import { fendsOff } from './umbrella';
import { noWait, stillWaits, type Wait } from './ready';
import { NEXT_BLOW, Prowl, absent, bound, unarmed, LEAP, STRIKE, struckBy } from './prowl';
import { GHOST_EYE, REVIVE, frightens, guardedFriend, hurlFar, hurls } from './offer';
import { Flocks } from './flock';
import { Toll } from './toll';
import { TAKES, carriedBy } from './current';
import { FACE_WAIT, Gimmick, HIMSELF, LONG_LINE, STIFF, decoyOf, lineHolds, masked, posing, reins } from './gimmick';
import { Physics } from './physics';
import { Nooses, nooseAhead, nooseOf, type Noose } from './noose';
import { Powder, type Keg } from './powder';
import { Watch, type Sky } from './observatory';
import { Whistle, type Horn } from './cargo';
import { Gunner, type Cannon } from './cannon';
import { Vaults, barred, caged, firstVaults, shelfOf, vaultSolids, type Vault } from './vaults';
import { made } from './twists/chaos';
import { Twists, firstTwist, looseSolids, type MatchNight, type Twist } from './twists';
import { Flight, seatsFor, wakesFor, wakesUnder, type Balloon } from './balloon';
import { UPRIGHT, strikers, type Prop, type Quat } from './props';
import { joined, stranded } from './stranded';
import { isKnot, knotFor, layDown, tapKnot, tieKnots } from './knots';
import { DUEL_ENGINE, DUEL_JAM, DUEL_SAIL, DUEL_START, HEAD_START, Round, placesFor, type Duel, type Run } from './duel';
import { LOUD } from './noise';
import { Story, type Mood, type Sign } from '../story';
import { CONFESS_TIME, Weight, listener, type Act } from './weight';
import type { SchoolLesson } from './school/chapter';
import { SPARED, SPILL, perchOf, trunkAt, trunkBefore, wear } from './trees';

export { PERSON, idleInput, movePlayer } from './move';
export type { Input, Mover, Role, Status } from './move';

export const TICK = 1 / 60;
export const MAX_PLAYERS = 8;
export const PART_KINDS = ['fuel can', 'battery', 'propeller'] as const;
export type PartKind = (typeof PART_KINDS)[number];
export type ItemKind = PartKind | 'coconut' | 'fish' | 'bandage' | 'totem' | 'snare' | 'cake' | 'musket' | 'powder' | GadgetKind;
export type KillerLook = 'fisherman' | 'clown' | 'hermit' | 'junkman';
/** The Junkman lies about the parts, so somebody new meets one of the others first. */
const EASY = ['fisherman', 'clown', 'hermit'] as const;
const KILLERS = [...EASY, 'junkman'] as const;

export interface Player extends Mover {
  id: number;
  name: string;
  bot: boolean;
  look: number;
  hp: number;
  food: number;
  lantern: boolean;
  safe: number;
  /** Protected from even the shove of a blow while safe after getting up. */
  shield?: boolean;
  /** Seconds of work already done by friends, and of the bedside pause left this fall. */
  aid?: number;
  respite?: number;
  windup: number;
  cooldown: number;
  bleed: number;
  hold: number;
  /** Powder horns in the pocket, and how long this one has been loading the musket. */
  powder: number;
  ram: number;
  /** The one small thing in their pocket (gadgets.ts), or -1, and the number of its kind while it is switched on, or 0. */
  gadget: number;
  using: number;
  /** Counts punches and swings, so everyone sees each one. */
  swings: number;
  /** Seconds until this player's trick works again: hook, snare, joke, whisper or boo. */
  trick: number;
  /** Seconds left in a snare. */
  snared: number;
  /** A traitor everyone knows about. */
  caught: boolean;
  /** What the totem leaves on people, 0 to 3, or 4 while it flares (weight.ts). Loyal people get it too. */
  mark: number;
  /** Only their own: what the totem asks or wants (`Deal`), seconds to answer, and seconds it still looks after them. */
  deal: number;
  dealTime: number;
  grace: number;
  /** A traitor who did all it asked. Written when the match is over, never before. */
  paid: boolean;
  /** What they are saying without words (emotes.ts), or 0, and how far up or down they point. */
  emote: number;
  tilt: number;
  /** The killer: how fed up the totem is with his waiting, 0 to 1, which only he is told, and seconds since the ground took him, or 0 (bored.ts). */
  bored: number;
  under: number;
  /** Sees the island and has read who they are (ready.ts). Everybody starts together. */
  here: boolean;
  /** Seconds for which there is still paint on their hands (vaults.ts). */
  paint: number;
  /** Their place in the basket, 1 or 2, or 0 (balloon.ts). They keep it once they have flown off. */
  seat: number;
}

export interface Item extends Vec2 {
  id: number;
  kind: ItemKind;
  y: number;
  q: Quat;
  /** Player id, or ON_GROUND, IN_BOAT or GONE. */
  holder: number;
  thrower: number;
  /** Time left in which it can still hit someone. */
  hot: number;
  lost: number;
  /** A clown's joke, not food. Never sent to anyone. */
  fake: boolean;
  /** What still holds a part where it lies: blows for a lock, seconds of pulling for a jam. */
  stuck: number;
  /** The musket: a ball is in it. */
  loaded: boolean;
  /** The sea spoiled the last charge. */
  wet?: boolean;
}

export const ON_GROUND = -1;
export const IN_BOAT = -2;
export const GONE = -3;
/** What E is held for when it is the night's own business. */
const TWIST = -4;
const VAULT = -5;
const SKY = -7;
const POWDER = -6;

export type GameEvent =
  /** Said to one player: how hungry the totem sounds, 0 to 3, or something written down. `aside`: it cannot look them in the eye. */
  | { type: 'tip'; to: number; text: string; mood?: Mood; by?: 'note'; about?: Sign; place?: string; aside?: boolean }
  | { type: 'ping'; x: number; z: number; why: PingWhy }
  /** The fisherman's hook: from his hand to where it stopped, and who it caught, or -1. */
  | { type: 'hook'; x: number; y: number; z: number; tx: number; ty: number; tz: number; hit: number }
  /** A musket shot: from the eyes of who fired to where the ball stopped, and who it hit, or -1. */
  | { type: 'shot'; by: number; x: number; y: number; z: number; tx: number; ty: number; tz: number; hit: number }
  /** A powder keg went off. */
  | { type: 'blast'; x: number; y: number; z: number }
  | { type: 'sound'; name: SoundName; x: number; z: number }
  | { type: 'news'; text: string }
  /** Only once the match is over. */
  | { type: 'end'; lines: string[]; last: string; acts?: Act[] };
/** So long the totem smells one and the same person for him, in seconds: long enough to follow. */
const TRAIL = 20;

/** Only the killer is told of a 'reveal'. */
export type PingWhy = 'redstar' | 'yell' | 'boat' | 'reveal' | 'boo' | 'shot' | 'cough' | 'blast' | 'horn' | 'air' | 'radio' | 'flare';
/** How hard a blow shoves somebody it cannot hurt yet, m/s. */
const SHOVED = 5;

export type SoundName =
  // One line a kind for the pocket: its own sounds (audio/prizes.ts).
  | 'hivebreak'
  | 'coinswap'
  | 'coinflip'
  | 'hiccup'
  | 'gulp'
  | 'umbrellaopens' | 'umbrellacloses' | 'umbrellabreaks'
  | 'crackle'
  | 'squawk'
  | 'windsup'
  | 'cymbals'
  | 'rundown'
  | 'ignite'
  | 'creak' | 'shake'
  | 'hit' | 'swing' | 'throw' | 'thud' | 'eat' | 'yell' | 'pickup' | 'install'
  | 'engine' | 'down' | 'revive' | 'hide' | 'splash' | 'moon' | 'punch' | 'grab' | 'bounce'
  | 'rattle' | 'rustle' | 'cough' | 'squeak' | 'poof' | 'honk' | 'snap' | 'hook' | 'bite' | 'boo' | 'rise' | 'whisper'
  | 'clang' | 'pull' | 'unlock' | 'plane' | 'landing' | 'beep' | 'feast' | 'shove' | 'launch' | 'oar' | 'foghorn'
  | 'drum' | 'chime' | 'bell' | 'latch' | 'gate' | 'gatefall' | 'wreck' | 'tug' | 'smear' | 'bars' | 'crack' | 'newslide'
  | 'cannon' | 'burner' | 'rip' | 'lift' | 'radio' | 'answer' | 'land' | 'flare'
  | 'fit' | 'snore' | 'wake' | 'roar' | 'gallop' | 'chew' | 'burst' | 'mimic' | 'flock' | 'groan' | 'fuse' | 'empty' | 'ram' | 'loaded' | 'laugh' | 'jolt' | 'whip' | 'crackers';

export type Phase = 'reveal' | 'play' | 'over';

export interface World {
  /** The number this match's island is made from. */
  map: number;
  /** How big it is. */
  size: number;
  phase: Phase;
  time: number;
  killerLook: KillerLook;
  killerWait: number;
  bloodMoon: boolean;
  /** How well fed the totem is, 0 to 100. Players never see this number. */
  belly: number;
  hunger: number;
  engine: number;
  sailing: number;
  players: Player[];
  items: Item[];
  /** Crates, kegs, balls and logs. */
  props: Prop[];
  /** Where parts lie or lay, for the clues (clues.ts). */
  nests: Nest[];
  /** Only in How to play (school/chapter.ts): what is being taught right now. */
  lesson?: SchoolLesson;
  /** What is different tonight (twists/). */
  twist?: Twist;
  /** The light under the dome (observatory.ts), once somebody has lit it. */
  sky?: Sky;
  /** The horn of the ship (cargo.ts), once somebody has pulled it. */
  horn?: Horn;
  /** The cannon of the circus (cannon.ts), once somebody has climbed in. */
  cannon?: Cannon;
  /** Parts behind locks (vaults.ts), in the order of LOCKS. */
  vaults?: Vault[];
  /** The second way out (balloon.ts). */
  out?: Balloon;
  /** Powder kegs (powder.ts). */
  kegs?: Keg[];
  /** Rope loops on the roads (noose.ts). */
  nooses?: Noose[];
  /** How the evening is told (src/show). Only once the match is over. */
  show?: Show;
  /** Two people, two rounds (duel.ts). */
  duel?: Duel;
  /** Seconds this round of it has run. */
  ran?: number;
}

/** Who you are can be read for this long. If somebody is still loading then, the match stands still for them. */
export const REVEAL_TIME = 3.5;
/** In a duel nobody reads, and one slow phone holds up the other for no longer than this. */
const LONGEST_WAIT = 12;
export const KILLER_WAIT = 22;
const ENGINE_TIME = 12;
/** A whole boat waits this long for hands, and then takes this long without. */
const LEFT_ALONE = 20;
const WARM_TIME = 55;
export const SAIL_TIME = 45;
/** Bigger groups play on a bigger island, and everyone should have a chance to get there. */
export const sailTime = (players: number) => SAIL_TIME + players * 4;
/** This close to the boat you are on it when it leaves. */
export const ABOARD = 9;
export const BLEED_TIME = 40;
const RESPITE = 6;
export const SHIELD_TIME = 5;
/** Without food the blood moon comes this long after the start. */
const HUNGER_TIME = 270;
/** The totem bites for its holder when it is at least this full. */
export const BITE = 50;
/** How long someone can hide before they cough. */
export const BREATH = 18;
/** Somebody who has hidden for this long has a loud fit of coughing that the killer hears, and again after so many seconds. A breather is free, a stay is not. */
export const STALE = 45;
const AGAIN = 14;
/** How far off his mark lies, fit after fit, in metres. In the end it is the place itself. */
export const CLOSER = [10, 6, 3, 0];
export const SNARE_TIME = 3;
const HOOK_WINDUP = 0.55;
/** The hook flies where he looked this long before letting go. */
const HOOK_SET = 0.2;
/** Seconds on the ground for whoever puts a hand on the Junkman. */
const DRAGGED = 2;
/** Seconds between tricks. */
export const TRICKS = { fisherman: 13, /* Asked late: gimmick.ts imports this file too. */ get clown() { return FACE_WAIT; }, hermit: 10, junkman: 14, whisper: 30, boo: 9 } as const;
/** Fewer feet on a smaller island: he can set traps more often and rush a little faster. */
export const trickWait = (w: World, trick: keyof typeof TRICKS = w.killerLook) => trick === 'hermit' && w.players.length < 6 ? 8 : TRICKS[trick];
/** After a theft, before the traitor can do anything else. */
const STOLE = 45;
/** Each kind of part is its own small problem. The fuel can is chained: this many loud blows. */
export const LOCK = 30;
/** The propeller is jammed: this many seconds of pulling for one person. */
export const JAM = 10;
/** Two pull better than twice as well. */
const TEAM = 1.25;
/** The battery is heavy: how fast you go with it alone. */
const HEAVY = 0.6;
/** This close, a friend takes the other end. */
export const HELPING = 2.6;
/** From this many players a blow under the blood moon takes two hearts. */
export const MAUL_FROM = 7;
export const partsFor = (players: number) => (players >= 6 ? 4 : 3);
export const REACH = 2.1;
/** Hands stay on a crank and on a jammed part, so whoever works there has to stand as near as this. */
export const AT_HAND = 1.4;
/** With two things in reach, E means the one you look at. Smaller is more meant. */
export const meant = (p: Mover, o: Vec2) => dist(p, o) + 0.9 * Math.abs(angleBetween(p.aim, Math.atan2(o.x - p.x, o.z - p.z)));
export const BOAT_REACH = 4.6;
/** Metres from land. The water round the pier and the boat is nearer than this on every island (20 at most on 153 of them). */
const FAR_OUT = -21;
/** Seconds until the sea takes a part from somebody who stays out there. */
export const SEA_TAKES = 25;
/** Close enough to run the engine. Not from the water. */
export const atHelm = (p: Mover) => p.pose !== Pose.swim && dist(p, BOAT) < BOAT_REACH;
/** Once the boat is waiting, holding E at the helm this long starts to hurry it. */
export const CAST_OFF = 1;
/** How much faster it then leaves. Friends ashore hear the horn and see the seconds run. */
const HURRY = 9;
/** And with a friend still ashore. */
const DESERT = 3;
/** A ghost who makes the killer jump this often while it hunts someone comes back. The hearts count them. */
export const scaresFor = (_players: number) => 3;
/** A ghost throws the nearest loose thing this fast, m/s, and rests this long after it, or longer when it hit a friend. */
const HURL = { speed: 14, rest: 5, friend: 14, lift: 0.45 };
const ALONE = -1;
const TWISTS = [1.1, 7, -7];

export interface Seat {
  name: string;
  bot: boolean;
  look: number;
  /** Someone practising alone may choose. Otherwise roles are random. */
  wants?: Role;
  /** Has been the killer, and lets the others go first. Never leaves the host. */
  waits?: boolean;
  /** Was sold or left behind in the last match. Never leaves the host either. */
  owed?: boolean;
  /** Plays the first match of all. */
  fresh?: number;
}

/** A part counts as found from this near, in clear sight. The same as in `diary.ts`. */
const FIND = 12;
/** So long without finding a new part, and the totem gives them all a riddle about one. So much later, the name of the place. */
const HELP_RIDDLE = 75, HELP_NAME = 45;

/** Below the lowest ground around it. Not over the edge of a cliff, where it falls down the front. */
const buried = (i: Vec2 & { y: number }) => i.y < Math.min(...[[0, 0], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]].map(([x, z]) => landHeight(i.x + x, i.z + z))) - 0.25 && landHeight(i.x, i.z) > -0.3;

export class Game {
  readonly world: World;
  events: GameEvent[] = [];
  private rng: () => number;
  /** Which way people fly. From the island's number, which everybody knows: it gives nothing away and shifts no other draw. */
  private turns: () => number;
  private sinceProgress = 0;
  /** Which parts one of the crew has seen, how long ago the last new one was, and which one the totem helps with. Only the host knows: never in `world`. */
  private found = new Set<number>();
  private sinceFind = 0;
  private helping = -1;
  /** How long the killer has been near nobody. */
  private lonely = 0;
  private moonAt = 0;
  /** How long the boat has waited past its time for the first one aboard. */
  private overdue = 0;
  /** When each player last had the killer near. */
  private met = new Map<number, number>();
  /** Whose trail it gives him, and when it last named each of them. */
  private trail = { id: -1, until: 0 };
  private named = new Map<number, number>();
  private sailPing = 0;
  /** Who has not let go of E since the engine started, so nobody leaves early by accident. */
  private cranking = new Set<number>();
  /** What they held was taken out of their hands. E does nothing for them until they have let go of it as well. */
  private unhanded = new Set<number>();
  private laid = new Map<number, number>();
  private hook?: { aim: number };
  /** Only the host spends food. Keep the press and the pause across a change of host. */
  private tossing = new Set<number>();
  private tossed = new Map<number, number>();
  /** How long each player has been hiding, and running with a part. */
  private breath = new Map<number, number>();
  private stay = new Map<number, number>();
  /** How long the deep has had somebody without strength. */
  private sinking = new Map<number, number>();
  /** How many fits each has had in this stay. */
  private fits = new Map<number, number>();
  private rattle = new Map<number, number>();
  /** How long somebody has sat on each bough, and not yet been off it again. */
  private worn = new Map<number, number>();
  private sinceHit = 0;
  private yellClock = 0;
  readonly physics!: Physics;
  /** Everything anybody says or reads. It watches the world, so nothing here needs words. */
  private story!: Story;
  /** Who threw each prop, and for how long it can still hurt. */
  private thrown = new Map<number, { by: number; left: number; /** How it flew a tick ago. */ was?: { x: number; y: number; z: number } }>();
  /** What a ghost has in the air beside it, about to be thrown. */
  private lifts = new Map<number, { by: number; left: number }>();
  /** The same for people. */
  private flung = new Map<number, { by: number; left: number }>();
  /** Punches the killer has taken lately, and how long it cannot be knocked over again. */
  private bruises = new Map<number, { count: number; left: number }>();
  /** Who was already shoved since the last blow that hurt them. */
  private shoved = new Set<number>();
  /** Seconds since any person did anything, and where each last looked. */
  untouched = 0;
  private looked = new Map<number, number>();
  private steady = new Map<number, number>();
  /** Hands that let go and have not been opened since. They do not grab again straight away. */
  private spent = new Set<number>();
  /** What each player holds E for: a friend's id, or one of the holder numbers. */
  private holding = new Map<number, number>();
  /** The last tick of help received by each fallen friend. */
  private helpedAt = new Map<number, number>();
  /** Whom each of them pulled up with their last keys. */
  private pulls = new Map<number, number>();
  /** How long each item has lain where nobody can get at it. */
  private perched = new Map<number, number>();
  /** How long each part has been held far out at sea, and those the sea took: they come ashore at the nearest beach. */
  private adrift = new Map<number, number>();
  private taken = new Set<number>();
  /** A click just before the arm is ready still counts. */
  private eager = new Map<number, number>();
  /** When each part with a riddle was last pulled or turned, and when each player last pulled the wrong log (knots.ts). */
  readonly pressedAt = new Map<number, number>();
  readonly wrongAt = new Map<number, number>();
  private emotes = new Emotes();
  readonly weight!: Weight;
  private nests = new Nests();
  private prowl = new Prowl();
  private flocks = new Flocks();
  private toll = new Toll();
  private gimmick = new Gimmick();
  /** Takes the killer down here and lets him out there (bored.ts). */
  readonly ground = new Ground();
  /** Feeding him to the totem. */
  readonly meal = new Meal(this);
  /** When it has had enough of him sitting by the boat (vigil.ts). */
  readonly vigil = new Vigil();
  /** Who called it a night for everybody, or -1. */
  calledOff = -1;
  /** How long the boat has been whole. */
  private whole = 0;
  /** How this round of a duel ended. */
  run: Run | undefined = undefined;
  private round = new Round();
  private twists = new Twists(this, () => this.rng());
  readonly musket = new Musket();
  readonly gadgets = new Gadgets(this, useOf);
  readonly vaults = new Vaults(this, () => this.rng());
  readonly watch = new Watch(this);
  readonly whistle = new Whistle(this);
  readonly cannon = new Gunner(this);
  readonly flight = new Flight(this);
  /** Does nothing without `world.kegs`. */
  readonly powder = new Powder(this);
  /** Does nothing without `world.nooses`. */
  readonly nooses = new Nooses(this);

  /** `still`: only to be looked at, behind the menu. Nobody has a place in it and nothing can move. */
  /** Guests are told `map` but never `seed`, which would give the roles away. `killer`: the one the host asked for. */
  constructor(seats: Seat[], seed: number, map = seed, chance?: () => number, size = sizeFor(seats.length), night?: MatchNight, still = false, duel?: Duel, killer?: KillerLook) {
    buildIsland(map, size);
    // Drawn now, so that no frame waits for it later.
    joined(0, 0);
    // On the same island as last time the crates of that match would still be in the way.
    setMovable([]);
    this.rng = makeRng(seed);
    this.turns = makeRng(map ^ 0x7e57);
    // A full room, and the two who play their parts in the first night.
    const players = seats.slice(0, MAX_PLAYERS + 2).map((s, id) => this.makePlayer(s, id));
    // The seed can be worked out from where things lie. So between friends nothing secret, and nothing later on, comes from it.
    const open = this.rng;
    if (chance) this.rng = chance;
    this.dealRoles(players, seats);
    this.rng = open;
    this.world = {
      map, size, phase: 'reveal', time: 0, killerWait: KILLER_WAIT,
      killerLook: this.pick(seats.some((s) => s.fresh) ? EASY : KILLERS),
      bloodMoon: false, belly: 55, hunger: 0, engine: 0, sailing: 0,
      players, items: this.scatterItems(duel ? 1 : partsFor(seats.length)),
      props: LOOSE.map((l) => ({ kind: l.kind, x: l.x, y: l.y, z: l.z, q: UPRIGHT })),
      nests: [],
    };
    // One was drawn all the same, so that everything else lies where this seed always puts it.
    if (killer) this.world.killerLook = killer;
    if (duel) this.readyDuel(duel);
    const { twist, radio } = typeof night === 'object' ? night : { twist: night === 'balloon' ? undefined : night, radio: night === 'balloon' };
    if (radio && seatsFor(seats.length)) this.world.out = this.flight.begin();
    if (twist) this.world.twist = firstTwist(twist, this.world.items);
    if (LOCKS.length) {
      this.world.vaults = firstVaults(this.world.items, map);
      this.world.vaults.forEach((v, i) => Object.assign(this.world.items[v.item], shelfOf(LOCKS[i])));
    }
    tieKnots(this.world);
    this.world.nests = firstNests(this.world);
    if (still) return;
    this.placePlayers();
    // Drawn in secret, and from a number of its own where there is no secret, so that nothing else changes.
    if (!duel) this.leadToPrize((chance ?? makeRng(seed ^ 0x9e37))());
    const lay = (kind: ItemKind, at: Vec2 & { y: number }) => void this.world.items.push({ ...this.thing(kind, at), loaded: kind === 'musket' });
    if (!duel) Musket.lay(this.world, this.parts, lay);
    if (twist === 'chaos') bounty(this.world, lay);
    if (!duel) layPrizes((kind, at, turn) => this.world.items.push({ ...this.thing(kind, at), q: [0, Math.sin(turn / 2), 0, Math.cos(turn / 2)] }));
    this.physics = new Physics(this.world.props, this.world.items, players);
    // What the night still has up its sleeve would fall through the island for ever.
    for (const i of this.world.items) if (i.holder === GONE) this.physics.takeItem(i.id);
    setMovable(looseSolids(this.world));
    if (chance) this.rng = chance;
    this.weight = new Weight(this, players.filter((p) => seats[p.id].owed).map((p) => p.id));
    this.story = new Story(this, chance ? Math.floor(chance() * 2 ** 32) : seed);
  }

  /** One part, that anybody can lift. No totem, no other killer. */
  private readyDuel(duel: Duel): void {
    const w = this.world;
    Object.assign(w, { duel, killerLook: 'fisherman', killerWait: HEAD_START });
    const place = placesFor(w.map, duel.round);
    Object.assign(this.parts[0], this.spotNear(place, place.flat ? place.flat * 0.6 : 20), { kind: 'propeller', stuck: DUEL_JAM });
    this.totem.holder = GONE;
  }

  /** A secret number from 0 to 1. */
  roll(): number {
    return this.rng();
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rng() * list.length)];
  }

  private shuffled<T>(list: T[]): T[] {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  private makePlayer(seat: Seat, id: number): Player {
    return {
      id, name: seat.name, bot: seat.bot, look: seat.look, role: 'survivor', status: 'up',
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0,
      mark: 0, deal: 0, dealTime: 0, grace: 0, paid: false,
      hp: 3, stamina: 100, tired: false, rest: 9, food: 0, carry: -1, grip: -1, heldBy: ALONE, hiding: -1, lantern: true,
      grounded: true, coyote: 0, buffer: 0, jumpHeld: false, face: 0, pose: Pose.stand, poseTime: 0, ledge: 0, limp: 0, q: UPRIGHT,
      stun: 0, safe: 0, shield: false, aid: 0, windup: 0, cooldown: 0, bleed: 0, hold: 0, swings: 0, trick: 0, snared: 0, caught: false, emote: 0, tilt: 0, fuse: 0, powder: 0, ram: 0, gadget: -1, using: 0, guise: HIMSELF, bored: 0, under: 0, here: seat.bot, paint: 0, seat: 0,
    };
  }

  private dealRoles(players: Player[], seats: Seat[]): void {
    const wanting = (role: Role) => players.find((p) => seats[p.id].wants === role);
    const free = players.filter((p) => !seats[p.id].wants);
    const friends = free.filter((p) => !p.bot);
    // Between friends a friend is the killer, and one who has not been for a while.
    const next = friends.filter((p) => !seats[p.id].waits);
    const killer = wanting('killer') ?? this.pick(friends.length < 2 ? free : next.length ? next : friends);
    if (killer) killer.role = 'killer';
    // Nobody is dealt this any more: the totem asks (weight.ts). Only for practice, and for the first night.
    const traitor = wanting('traitor');
    if (traitor && traitor !== killer) traitor.role = 'traitor';
    // The draws that dealt one stay, so a seed still gives the island it always gave.
    if (!traitor && players.length >= 5 && this.rng() < 0.6) this.rng();
  }

  /** A free spot near a place, in or out of doors, that can be walked to. */
  private spotNear(place: Vec2, far: number): Vec2 & { y: number } {
    for (let i = 0; i < 120; i++) {
      const a = this.rng() * Math.PI * 2;
      const d = 1.5 + this.rng() * (far + i * 0.12);
      const spot = { x: place.x + Math.cos(a) * d, z: place.z + Math.sin(a) * d };
      if (isBlocked(spot.x, spot.z) || landHeight(spot.x, spot.z) < 0.25 || besideStand(spot) || caged(spot) || unsteady(spot, (this.world as World | undefined)?.props ?? LOOSE)) continue;
      return { ...spot, y: floorHeight(spot.x, spot.z, landHeight(spot.x, spot.z) + 0.5, 0.3) };
    }
    return { x: place.x, z: place.z, y: floorHeight(place.x, place.z, landHeight(place.x, place.z) + 0.5, 0.3) };
  }

  /** The nearest dry ground that can be walked to from the camp. Not an islet: nobody would look there. */
  private ashore(from: Vec2): Vec2 & { y: number } {
    for (let r = 1; r < 200; r++) {
      for (let k = 0; k < r * 6; k++) {
        const a = (k / (r * 6)) * Math.PI * 2;
        const [x, z] = [from.x + Math.cos(a) * r, from.z + Math.sin(a) * r];
        if (joined(x, z) && landHeight(x, z) > 0.4 && !caged({ x, z })) return { x, z, y: floorHeight(x, z, landHeight(x, z) + 0.5, 0.3) };
      }
    }
    return this.spotNear(DOCK, 6);
  }

  private thing(kind: ItemKind, at: Vec2 & { y: number }, id = this.world.items.length): Item {
    return { id, kind, x: at.x, z: at.z, y: at.y + 0.1, q: UPRIGHT, holder: ON_GROUND, thrower: -1, hot: 0, lost: 0, fake: false, stuck: 0, loaded: false };
  }

  private scatterItems(parts: number): Item[] {
    const items: Item[] = [];
    const add = (kind: ItemKind, place: Vec2, reach: number) => {
      const s = this.spotNear(place, reach);
      items.push({ ...this.thing(kind, s, items.length), stuck: kind === 'fuel can' ? LOCK : kind === 'propeller' ? JAM : 0 });
    };
    // Worth a trip, but not to the other end of the island and back.
    const out = PLACES.filter((p) => p !== DOCK && p !== CAMP && dist(p, DOCK) > 60).sort((a, b) => dist(a, DOCK) - dist(b, DOCK));
    const far = this.shuffled(out.filter((p, i) => i < parts + 2 || dist(p, DOCK) < SIZE));
    for (let i = 0; i < parts; i++) {
      const place = far[i % far.length];
      add(PART_KINDS[i % PART_KINDS.length], place, place.flat ? place.flat * 0.6 : 20);
    }
    add('totem', far[parts % far.length], 5);
    // Every second one lies on the way somewhere, so a walk finds something.
    const ways = this.shuffled([...ROADS, ...TRAILS].flatMap((w) => w.filter((_, i) => i % 9 === 4)));
    for (let i = 0; i < 26; i++) add(i % 4 === 3 ? 'fish' : 'coconut', i % 2 && ways.length ? ways[i % ways.length] : PLACES[(i >> 1) % PLACES.length], i % 2 ? 3 : 15);
    for (let i = 0; i < 5; i++) add('bandage', this.pick(PLACES), 9);
    // Now and then the part of a house lies upstairs: where it fell decides, one in three, and never two on an island.
    const high = SPOTS.filter((s) => s.loft).flatMap((s) => items.filter((i) => isPart(i) && dist(i, s) < 24 && Math.floor(Math.abs(i.x * 10 + i.z * 10)) % 3 === 0).map((i) => ({ i, l: s.loft![0] })))[0];
    if (high) Object.assign(high.i, { x: high.l.x, y: high.l.y + 0.1, z: high.l.z });
    // What waits upstairs is the nearest one of its kind, so there are no more of them than on other islands.
    const moved = new Set<Item>();
    for (const l of SPOTS.flatMap((s) => s.loft ?? []).filter((l) => l !== high?.l)) {
      const near = items.filter((i) => i.kind === l.kind && !moved.has(i)).sort((a, b) => dist(a, l) - dist(b, l) || a.id - b.id)[0];
      if (near) moved.add(Object.assign(near, { x: l.x, y: l.y + 0.1, z: l.z }));
    }
    // Up the killer's sleeve until used. Everyone gets all of them, whoever the killer is.
    for (const kind of ['snare', 'snare', 'snare', 'coconut', 'coconut'] as const) {
      add(kind, CAMP, 5);
      Object.assign(items.at(-1)!, { holder: GONE, fake: kind === 'coconut' });
    }
    return items;
  }

  private placePlayers(): void {
    if (this.world.duel) return this.placeTwo();
    // Nobody starts beside the killer, and nobody starts on top of a part.
    const away = PLACES.filter((p) => p !== CAMP && dist(p, CAMP) > 45);
    const quiet = away.filter((p) => this.parts.every((i) => dist(i, p) > 38));
    const starts = this.shuffled(quiet.length > 1 ? quiet : away);
    this.world.players.forEach((p, i) => {
      const start = starts[i % starts.length];
      const s = p.role === 'killer' ? this.byTheFire() : spotFor(start, 9, this.rng) ?? this.spotNear(start, 9);
      p.x = s.x;
      p.z = s.z;
      p.y = s.y;
      p.yaw = p.aim = p.role === 'killer' ? Math.atan2(CAMP.x - s.x, CAMP.z - s.z) : lookOut(s, CAMP);
      if (p.role === 'killer') return;
      // Within sight of a first mark, each at their own.
      const free = (gap: number) => (q: Vec2) => roomy({ ...q, y: landHeight(q.x, q.z) }, 0.2) && dist(q, CAMP) > 45
        && this.parts.every((o) => dist(o, q) > 38) && this.world.players.every((o, k) => k >= i || dist(o, q) > gap);
      // On its night the balloon is in their sky as well: near the middle for a narrow screen, or anywhere in the picture.
      const { out } = this.world;
      const sky = (most: number) => out && beginBy(this.world.nests, s, (q) => dist(q, s) < 90 && free(25)(q), (at, yaw) => wakesFor(out, at, yaw, most));
      const by = sky(0.3) ?? sky(0.6) ?? (out && wakesUnder(out, s, free(25))) ?? beginBy(this.world.nests, s, free(25)) ?? beginBy(this.world.nests, s, free(12));
      if (by) Object.assign(p, { x: by.x, y: by.y, z: by.z, yaw: by.yaw, aim: by.yaw });
    });
  }

  /** One friend wakes beside a prize and so finds out what such a thing is for. Any of them, the traitor like the others. */
  private leadToPrize(luck: number): void {
    const { players } = this.world;
    const friends = players.filter((p) => p.role !== 'killer');
    const one = friends[Math.floor(luck * friends.length)];
    // As far from him and from the parts as every start, and no post before one's nose.
    const at = one && besidePrize((q) => roomy(q, 0.2) && viewFrom(q, q.yaw) >= ELBOW_ROOM && joined(q.x, q.z) && dist(q, CAMP) > 45
      && this.parts.every((o) => dist(o, q) > 38) && players.every((o) => o === one || dist(o, q) > 12),
    // The camera needs room behind the right shoulder, or one's back is in the middle and covers the prize.
    (q) => [0.35, 0.8].every((r) => viewFrom({ x: q.x - Math.cos(q.yaw) * r, y: q.y, z: q.z + Math.sin(q.yaw) * r }, q.yaw + Math.PI) > 4));
    if (at) Object.assign(one, { x: at.x, y: at.y, z: at.z, yaw: at.yaw, aim: at.yaw });
  }

  /** Both rounds begin about as far from the part, by one of its marks and out of his sight. */
  private placeTwo(): void {
    const [part] = this.parts;
    for (const p of this.world.players) {
      if (p.role === 'killer') {
        const s = this.byTheFire();
        Object.assign(p, s, { yaw: Math.atan2(CAMP.x - s.x, CAMP.z - s.z) });
      } else {
        // Rather from the far side, so that the way to the boat leads past everything.
        const away = Math.atan2(part.x - DOCK.x, part.z - DOCK.z);
        const from = { x: part.x + Math.sin(away) * DUEL_START, z: part.z + Math.cos(away) * DUEL_START };
        const ok = (off: number, camp: number) => (q: Vec2) => roomy({ ...q, y: landHeight(q.x, q.z) }, 0.2) && dist(q, CAMP) > camp && Math.abs(dist(q, part) - DUEL_START) < off;
        // No mark there: beyond a part by the beach is only the sea. Then as near to that side as there is dry land that can be walked to.
        const dry = () => {
          for (const near of [1, 0.8, 0.6]) for (let i = 0; i < 24; i++) {
            const turn = away + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 12);
            const q = { x: part.x + Math.sin(turn) * DUEL_START * near, z: part.z + Math.cos(turn) * DUEL_START * near };
            if (landHeight(q.x, q.z) > 1 && joined(q.x, q.z) && roomy({ ...q, y: landHeight(q.x, q.z) }, 0.2) && dist(q, CAMP) > 38) return this.spotNear(q, 3);
          }
          return this.ashore(from);
        };
        const s = beginBy(this.world.nests, from, ok(6, 45)) ?? beginBy(this.world.nests, from, ok(14, 45)) ?? beginBy(this.world.nests, from, ok(26, 38)) ?? dry();
        Object.assign(p, { x: s.x, y: s.y, z: s.z, yaw: 'yaw' in s ? s.yaw : lookOut(s, CAMP) });
      }
      p.aim = p.yaw;
    }
  }

  /** The killer wakes with the fire before him, not in his face. */
  private byTheFire(): Vec2 & { y: number } {
    let s = this.spotNear(CAMP, 7);
    for (let i = 0; i < 40 && (dist(s, CAMP) < 5 || !clearLine(s, CAMP) || viewFrom(s, Math.atan2(CAMP.x - s.x, CAMP.z - s.z)) < 3); i++) s = this.spotNear(CAMP, 7);
    return s;
  }

  get killer(): Player | undefined {
    return this.world.players.find((p) => p.role === 'killer');
  }

  get totem(): Item {
    return this.world.items.find((i) => i.kind === 'totem')!;
  }

  get parts(): Item[] {
    return this.world.items.filter(isPart);
  }

  /** Something got the crew further. */
  progress(): void {
    this.sinceProgress = 0;
  }

  /** Only the killer is told. */
  reveal(at: Vec2): void {
    this.ping(at, 'reveal');
  }

  /** `effort`: so many seconds of work on something stuck went into it, if it was more than one blow. */
  sound(name: SoundName, at: Vec2, effort = 0): void {
    this.events.push({ type: 'sound', name, x: at.x, z: at.z });
    const groans = this.toll.heard(this.world, name, at, effort);
    if (groans) this.events.push({ type: 'sound', name: 'groan', ...groans });
  }

  ping(at: Vec2, why: PingWhy): void {
    if (this.world.duel && (why === 'reveal' || why === 'cough')) this.vigil.told(at, this.world.time);
    this.events.push({ type: 'ping', x: at.x, z: at.z, why });
  }

  /** Someone closed their tab: a bot takes over so the match can go on. */
  leave(id: number): void {
    const p = this.world.players[id];
    if (p) p.bot = true;
  }

  frozen(p: Mover): boolean {
    const w = this.world;
    return w.phase !== 'play' || bound(w, p);
  }

  /** Advance one player by one input. Kept apart from step() so late inputs can catch up. */
  drive(p: Player, input: Input): void {
    this.pulls.delete(p.id);
    // Whoever does something is there, whatever their page says: nobody waits in vain, and nobody goes about unseen.
    p.here ||= input.here || !!(input.mx || input.mz || input.jump || input.use || input.tapUse || input.act || input.grab || input.feed || input.drop || input.gadget);
    // The view sways a little by itself.
    const turned = Math.abs(input.yaw - (this.looked.get(p.id) ?? Infinity)) > 0.02;
    if (turned) this.looked.set(p.id, input.yaw);
    if (!p.bot && (turned || input.mx || input.mz || input.jump || input.use || input.tapUse || input.act || input.grab || input.feed || input.drop || input.lantern || input.emote || input.gadget)) this.untouched = 0;
    const falling = p.vy;
    const pose = p.pose;
    const tapped = input.jump && !p.jumpHeld;
    const { fuse } = p;
    movePlayer(p, input, TICK, this.world.bloodMoon, this.frozen(p));
    reins(this.world, p, input.act);
    if (fuse > 0 && p.fuse < 0) this.shoot(p, input);
    raise(this.world, p, input);
    // Whoever loses it while aiming does not grab the next best thing with the same hand.
    if (p.grip === AIMS) this.spent.add(p.id);
    if (p.fuse) p.tilt = input.pitch;
    if (falling < -5 && p.vy > 8) this.sound('bounce', p);
    // Out of the cannon they come down rolling, unhurt.
    if (pose === Pose.fly && p.pose !== Pose.fly && p.status === 'up') { this.sound('bounce', p); this.topple(p, 1, p.vx, 3, p.vz); }
    // A long drop knows no mercy.
    else if (falling < -19 && p.grounded && p.pose !== Pose.swim && p.status === 'up') this.topple(p, 0.9, p.vx, 3, p.vz);
    if (pose !== Pose.swim && p.pose === Pose.swim) this.sound('splash', p);
    if (p.pose === Pose.dive) this.tackle(p);
    // Jumping breaks you free.
    if (tapped && p.heldBy >= 0 && p.status === 'up') this.freeFrom(p);
    // Pull, pull, pull.
    if (tapped && p.snared > 0) p.snared -= 0.3;
    if (tapped && p.limp > 0 && p.role === 'killer') this.prowl.scramble(p, pull(this.world, p));
    const playing = this.world.phase === 'play';
    if (playing && p.status === 'up' && !unarmed(this.world, p) && !pestered(this.world, p)) this.act(p, input, tapped);
    else {
      if (playing && p.status === 'down' && input.tapUse) this.patchUp(p);
      if (playing && p.status === 'ghost' && (input.act || input.feed)) this.boo(p);
      if (playing && p.seat && p.status === 'escaped' && input.tapUse) this.flight.point(p, input);
      p.hold = 0;
      this.eager.delete(p.id);
      if (p.grip >= 0) this.letGo(p, input, false);
    }
    this.gadgets.drive(p, input, playing && p.status === 'up' && p.hiding < 0 && !p.seat && p.stun <= 0 && p.limp <= 0 && p.snared <= 0 && !unarmed(this.world, p) && !pestered(this.world, p));
    this.emotes.press(p, input, this.world.time, made(this.world, p));
  }

  /** They dance, whether they want to or not (twists/chaos.ts). */
  dance(p: Player, on: boolean): void {
    this.emotes.make(p, on, this.world.time);
  }

  /** The two change places (coin.ts). What they carry goes with them, what they only drag or hold on to stays. */
  swap(a: Player, b: Player): void {
    const [p, q] = [a, b].map(({ x, y, z }) => ({ x, y, z }));
    for (const [who, to] of [[a, q], [b, p]] as const) {
      // Whoever is fishing (rod.ts, if it is there) pulls the line in.
      if ((who as { line?: number }).line) (this as unknown as { rods?: { use(p: Player, pitch: number): void } }).rods?.use(who, 0);
      this.freeFrom(who);
      if (who.grip >= 0) this.letGo(who, undefined, false);
      Object.assign(who, to, { vx: 0, vy: 0, vz: 0, windup: 0, hold: 0, snared: 0, emote: 0 });
      this.sound('coinswap', to);
    }
    if (a.role === 'killer' || b.role === 'killer') this.hook = undefined;
  }
  /** Bees (hive.ts): whatever the arms hold is let go of. */
  dropAll(p: Player): void {
    if (p.grip >= 0) this.letGo(p, undefined, false);
    if (p.carry >= 0) this.release(p, 0.6, 1);
  }

  /** Puts someone on the floor. */
  topple(p: Player, seconds: number, vx: number, vy: number, vz: number): void {
    // The ground has him: nothing else moves him now.
    // Nor does anything reach whoever flies.
    if (gripped(p) || p.pose === Pose.fly) return;
    if (p.seat) this.flight.spill(p, Math.atan2(vx, vz));
    // A hard blow, such as a killer's, sends them over straight or twisting to either side. They land as far away.
    this.physics.tumble(p.id, vx, vy, vz, 1.1, Math.hypot(vx, vz) > 8 ? TWISTS[Math.floor(this.turns() * TWISTS.length)] : undefined);
    p.limp = Math.max(p.limp, seconds);
    p.windup = p.hold = p.snared = 0;
    p.grounded = false;
    p.pose = Pose.stand;
    if (p.grip >= 0) this.letGo(p, undefined, false);
    if (p.carry >= 0) this.release(p, 2.5, 3);
    this.freeFrom(p);
  }

  /** Nobody holds this person any more. */
  private freeFrom(p: Player): void {
    const holder = this.world.players[p.heldBy];
    if (holder && holder.grip === PERSON + p.id) {
      holder.grip = -1;
      this.spent.add(holder.id);
    }
    p.heldBy = ALONE;
  }

  /** Diving into someone takes you both down. */
  private tackle(p: Player): void {
    if (this.world.phase !== 'play' || unarmed(this.world, p)) return;
    const hit = this.world.players.find((q) => q !== p && q.status === 'up' && q.limp <= 0 && q.hiding < 0 && reach(p, q) < 0.55 + radiusOf(q)
      // Not whoever is behind you.
      && (q.x - p.x) * p.vx + (q.z - p.z) * p.vz > 0.3 * dist(p, q) * Math.hypot(p.vx, p.vz));
    if (!hit) return;
    if (hit.role === 'killer') {
      if ((this.steady.get(hit.id) ?? 0) <= 0) this.floor(hit, 1.6, p.vx * 0.5, 2.5, p.vz * 0.5);
    } else if ((this.steady.get(hit.id) ?? 0) > 0) {
      hit.vx += p.vx * 0.4;
      hit.vz += p.vz * 0.4;
      hit.stun = Math.max(hit.stun, 0.15);
    } else {
      this.topple(hit, 0.8, p.vx * 0.7, 3, p.vz * 0.7);
      this.unmask(hit, p);
    }
    this.sound('hit', hit);
    this.topple(p, 0.45, -p.vx * 0.15, 3, -p.vz * 0.15);
  }

  /** Knocks the killer out for a while. It cannot happen again straight away. */
  private floor(p: Player, seconds: number, vx: number, vy: number, vz: number): void {
    if (gripped(p)) return;
    seconds += pull(this.world, p);
    this.steady.set(p.id, seconds + 4);
    this.topple(p, seconds, vx, vy, vz);
  }

  /** Somebody does not see the island yet. */
  private get loading(): boolean {
    return this.world.players.some((p) => !p.here && !p.bot);
  }
  /** How long the match has waited for them. */
  private wait = noWait();
  /** Whoever takes over a match that they only saw goes on counting from what their page has counted: nobody waits twice. */
  waited({ stood, half }: Wait): void {
    this.wait = { stood: Math.max(this.wait.stood, stood), half: Math.max(this.wait.half, half) };
  }

  step(): void {
    const w = this.world;
    const dt = TICK;
    if (w.phase === 'reveal') {
      const waits = w.duel ? this.loading && (this.wait.stood += dt) <= LONGEST_WAIT : stillWaits(this.wait, w.players, dt);
      if (w.time + dt >= REVEAL_TIME) {
        if (waits) return;
        w.phase = 'play';
      }
    }
    w.time += dt;
    this.moveHeld();
    jostle(w.players, dt);
    this.physics.doors(vaultSolids(w));
    this.physics.step(w.props, w.items, ON_GROUND);
    setMovable(looseSolids(w));
    this.flyingThings(dt);
    for (const p of w.players) this.recover(p, dt);
    this.musket.step(w);
    this.emotes.step(w.players, w.time);
    if (w.phase !== 'play') return;

    w.killerWait = Math.max(0, w.killerWait - dt);
    this.gimmick.look(w);
    for (const p of w.players) this.tickPlayer(p, dt);
    this.tickTraps();
    if (!w.duel) this.tickTotem(dt);
    this.meal.step();
    this.tickStalls(dt);
    const up = this.flocks.step(w, this.killer, dt);
    if (up) this.events.push({ type: 'sound', name: 'flock', ...up });
    if (!w.duel) this.weight.step(dt);
    this.nests.step(w, dt);
    this.boughs(dt);
    this.twists.step(dt);
    // A whole boat that nobody gets to starts by itself in the end, so that nobody can wait for ever.
    this.whole = this.boatReady() && !w.lesson ? this.whole + dt : 0;
    if (w.sailing <= 0 && this.whole > LEFT_ALONE) w.engine = Math.min(1, w.engine + dt / WARM_TIME);
    if (w.engine >= 1 && w.sailing <= 0) {
      w.sailing = w.duel ? DUEL_SAIL : sailTime(w.players.length);
      this.sailPing = 6;
      for (const q of w.players) this.cranking.add(q.id);
      this.ping(BOAT, 'boat');
    }
    this.vaults.step(dt);
    this.watch.step(dt);
    this.whistle.step();
    this.cannon.step();
    this.flight.step(dt);
    this.powder.step(dt);
    this.gadgets.step(dt);
    hiccups(this, dt);
    this.nooses.step();
    this.twists.listen();
    if (w.sailing > 0) {
      // It never leaves empty: it waits for the first one aboard.
      w.sailing = Math.max(TICK, w.sailing - dt);
      // Nobody left to wait for.
      if (w.sailing > 3 && w.players.every((p) => p.role === 'killer' || p.status === 'ghost' || p.status === 'escaped' || this.aboard(p))) w.sailing = 3;
      this.sailPing -= dt;
      if (this.sailPing <= 0) {
        this.sailPing = 6;
        this.ping(BOAT, 'boat');
        this.sound('engine', BOAT);
      }
      if (w.sailing <= TICK) this.overdue += dt;
      // Not for ever, though: someone may have walked away from their keyboard.
      if (this.overdue > 60 || (w.sailing <= TICK && w.players.some((p) => p.status === 'up' && this.aboard(p)))) this.sail();
    } else this.overdue = 0;
    const playing = w.players.filter((p) => p.role === 'survivor' && (p.status === 'up'));
    this.untouched += dt;
    if (w.duel) this.run = this.round.step(w, w.duel, (p, off) => this.smell(p, off * Math.sqrt(this.rng())));
    if ((this.run || playing.length === 0 || this.deserted || this.calledOff >= 0) && w.phase === 'play') this.finish();
    this.story.step(dt);
  }

  private recover(p: Player, dt: number): void {
    this.steady.set(p.id, Math.max(0, (this.steady.get(p.id) ?? 0) - dt));
    if (p.limp <= 0) return;
    p.limp -= dt;
    // Nobody stands up in mid-air. Hanging still over a wall or a branch is not mid-air.
    if (p.limp <= 0.05 && p.y - floorHeight(p.x, p.z, p.y, 0.3) > 0.7 && p.y > 0.3 && Math.hypot(p.vx, p.vy, p.vz) > 0.5) {
      p.limp = Math.max(p.limp, 0.02);
      return;
    }
    if (p.limp > 0) return;
    p.limp = 0;
    this.physics.standUp(p.id);
    // Face the way the body fell.
    const [x, y, z, qw] = p.q;
    p.yaw = (p.stun > 0.5 ? this.musket.blame.get(p.id) : undefined) ?? Math.atan2(2 * (x * z + qw * y), 1 - 2 * (x * x + y * y));
    p.y = Math.max(p.y, floorHeight(p.x, p.z, p.y + 0.3, 0.3));
    p.vx *= 0.5;
    p.vz *= 0.5;
    p.vy = 0;
    p.stun = Math.max(p.stun, 0.15);
    // Nobody is kept on the floor.
    if (p.role !== 'killer') this.steady.set(p.id, 1.5);
  }

  private tickPlayer(p: Player, dt: number): void {
    p.safe = Math.max(absent(this.world, p) ? 0.5 : 0, p.safe - dt);
    if (!p.safe) p.shield = false;
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.trick = Math.max(0, p.trick - dt);
    if (p.windup > 0) {
      p.windup -= dt;
      if (this.hook && p.windup > HOOK_SET) this.hook.aim = p.aim;
      if (p.windup <= 0) {
        if (this.hook) this.throwHook(p, this.hook);
        else this.swing(p);
      }
    } else if (p.role === 'killer') this.hook = undefined;
    if (p.snared > 0) {
      p.snared = Math.max(0, p.snared - dt);
      p.stun = Math.max(p.stun, Math.min(p.snared, 0.15));
    }
    const sinks = p.tired && p.limp <= 0 && carriedBy(p).deep ? (this.sinking.get(p.id) ?? 0) + dt : 0;
    this.sinking.set(p.id, sinks >= TAKES ? 0 : sinks);
    if (sinks >= TAKES) return this.drown(p);
    // Nobody can hold their breath for ever.
    const shut = p.hiding >= 0 && !perchOf(p.hiding);
    const held = shut ? (this.breath.get(p.id) ?? 0) + dt : 0;
    this.breath.set(p.id, held >= BREATH ? BREATH - 5 : held);
    // Getting out for a moment does not help: it wears off as slowly as it came.
    const stay = Math.max(0, (this.stay.get(p.id) ?? 0) + (shut ? dt : -dt));
    this.stay.set(p.id, stay);
    if (stay <= 0) this.fits.delete(p.id);
    if (held >= BREATH) {
      const loud = stay >= STALE && p.role !== 'killer' && this.world.killerWait <= 0;
      this.sound(loud ? 'fit' : 'cough', p);
      const hunter = this.world.duel && p.role !== 'killer' ? this.killer : undefined;
      if (hunter && dist(hunter, p) < LOUD.cough!) this.vigil.told(p, this.world.time);
      if (loud) {
        const n = this.fits.get(p.id) ?? 0;
        this.fits.set(p.id, n + 1);
        this.stay.set(p.id, STALE - AGAIN);
        this.smell(p, CLOSER[Math.min(n, CLOSER.length - 1)], 'cough');
      }
    }
    // Two carry a battery better than one.
    if (p.role === 'killer') {
      this.prowl.step(this.world, p, dt);
      this.ground.step(p, dt * this.meal.pace);
      if (p.under > 0) this.gimmick.show(p);
      const heard = p.under > 0 ? undefined : this.gimmick.step(this.world, p, dt);
      if (heard) this.sound(heard, p);
    } else p.load = this.world.items[p.carry]?.kind === 'battery'
      && !this.world.players.some((q) => q !== p && q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && reach(p, q) < HELPING) ? HEAVY : 1;
    // A part under your arm rattles when you run.
    if (p.carry >= 0 && p.status === 'up' && p.speed > 4.4 && isPart(this.world.items[p.carry])) {
      const left = (this.rattle.get(p.id) ?? 0) - dt;
      this.rattle.set(p.id, left <= 0 ? 0.8 : left);
      if (left <= 0) this.sound('rattle', p);
    }
    const loading = this.musket.load(this.world, p, dt);
    if (loading) this.sound(loading, p);
    if (p.status === 'down') {
      const pulling = this.inHands(p);
      if (p.aid && !pulling) p.aid = Math.max(0, p.aid - dt / 5);
      // One allowance per fall, shared by everyone who takes a turn beside them.
      const left = p.respite ?? RESPITE;
      if (left > 0 && p.heldBy < 0 && p.limp <= 0 && this.world.players.some((q) =>
        q.status === 'up' && q.role !== 'killer' && q.hiding < 0 && !q.seat && q.pose < Pose.barrel &&
        q.stun <= 0 && q.limp <= 0 && q.snared <= 0 && reach(p, q) < REACH && !barred(this.world, p, q) &&
        !absent(this.world, q) && !unarmed(this.world, q) && !pestered(this.world, q))) p.respite = Math.max(0, left - dt);
      else p.bleed = Math.max(0, p.bleed - (this.allDown ? dt / 2 : dt));
      // Not in the hands of a friend: when the time is up they go as soon as nobody pulls any more.
      if (p.bleed <= 0 && !pulling) {
        p.status = 'ghost';
        this.spill(p);
        // Whoever carried them has empty hands at once, not a moment later.
        if (p.heldBy >= 0) this.letGo(this.world.players[p.heldBy], undefined, false);
      }
    }
  }

  /** Does a friend pull them up? What the friend's last keys did counts until the next ones: on a poor line steps go by without any. */
  private inHands(p: Player): boolean {
    return p.heldBy < 0 && p.limp <= 0 && this.world.players.some((q) => this.pulls.get(q.id) === p.id && q.status === 'up' && q.hold > 0 && q.stun <= 0 && q.limp <= 0 && reach(p, q) < REACH);
  }

  /** Two or more people play for real, and none of them is on their feet: only computer friends can come, often from far off. */
  private get allDown(): boolean {
    const crew = this.world.players.filter((p) => p.role !== 'killer');
    const real = crew.filter((p) => !p.bot);
    return real.length > 1 && real.length < crew.length && real.every((p) => p.status !== 'up');
  }

  // --- What a player can do -------------------------------------------------

  private act(p: Player, input: Input, jumped: boolean): void {
    const w = this.world;
    const throwing = input.feed || (p.hiding >= 0 && input.act);
    const freshThrow = throwing && !this.tossing.has(p.id);
    if (throwing) this.tossing.add(p.id);
    else this.tossing.delete(p.id);
    if (this.weight.answer(p, input)) input = { ...input, feed: false };
    if (input.lantern) p.lantern = !p.lantern;
    if (p.stun > 0 || p.limp > 0) {
      p.hold = 0;
      // Hitting back while you reel comes out as soon as you can.
      const empty = p.grip < 0 && p.carry < 0 && p.limp <= 0;
      this.eager.set(p.id, input.act && empty ? 0.2 : (this.eager.get(p.id) ?? 0) - TICK);
      return;
    }
    if (p.hiding >= 0) {
      this.eager.delete(p.id);
      if (input.tapUse || jumped) this.unhide(p);
      // From up a tree a coconut falls on whoever stands below.
      else if (freshThrow && (input.feed || input.act) && p.food > 0 && perchOf(p.hiding)) this.throwFood(p, 1.5);
      return;
    }
    if (p.pose >= Pose.barrel) {
      this.eager.delete(p.id);
      if (p.pose === Pose.barrel) this.cannon.inside(p, input, jumped);
      return;
    }
    if (p.seat) {
      this.eager.delete(p.id);
      this.flight.use(p, input, jumped);
      return;
    }
    if (input.drop && p.carry >= 0) this.release(p, 1.2, 1);
    // F is your own trick. Only a survivor, who has none, feeds with it too.
    if (input.feed && !this.rob(p) && !this.twists.own(p) && !(p.role === 'survivor' && this.feed(p))) {
      if (posing(p)) { this.sound('rattle', p); this.gimmick.rise(p); }
      else if (masked(p)) this.burst(p);
      else if (this.canTrick(p)) this.trick(p);
      else if (freshThrow && p.food > 0) this.throwFood(p, input.pitch);
    }
    if (input.drop && p.grip >= 0) this.letGo(p, input, false);
    const full = p.grip >= 0 || p.carry >= 0;
    this.hands(p, input);
    const wait = input.act && !full ? 0.15 : (this.eager.get(p.id) ?? 0) - TICK;
    this.eager.set(p.id, p.cooldown > 0 || p.pose === Pose.dive || p.pose === Pose.slide ? wait : 0);
    if ((input.act || (wait > 0 && !full)) && p.pose !== Pose.dive && p.pose !== Pose.slide) {
      if (gunOf(w, p) && p.role !== 'killer') {
        if (light(w, p, input)) this.sound('fuse', p);
        else if (input.act && p.fuse === 0) this.sound('empty', p);
      } else if (p.carry >= 0) this.release(p, Math.cos(input.pitch) * 11, 3 - Math.sin(input.pitch) * 11);
      else if (!full && p.grip < 0 && p.cooldown <= 0) {
        if (masked(p) || posing(p)) {
          // Out of the borrowed face first, and the blow follows by itself: 0.4 s from the puff to the hit. A leap takes 0.5: whoever sees it and steps back gets away.
          p.cooldown = posing(p) ? LEAP : 0.1;
          this.burst(p, STIFF);
          this.eager.set(p.id, 0.3);
        } else if (p.role === 'killer') {
          p.windup = STRIKE;
          p.cooldown = NEXT_BLOW;
          this.sound('swing', p);
        } else this.jab(p);
      }
    }
    this.useThings(p, input, w);
  }

  // --- Hands ---------------------------------------------------------------------

  private hands(p: Player, input: Input): void {
    if (p.grip >= 0) {
      // Over a plate that wants weight an opened hand lays it down. A click still throws.
      if (!input.grab || input.act) this.letGo(p, input, input.act || !this.vaults.overPlate(p));
      return;
    }
    if (!input.grab) this.spent.delete(p.id);
    if (!input.grab || this.spent.has(p.id) || p.carry >= 0 || p.pose === Pose.swim || p.pose === Pose.dive || climbing(p)) return;
    const w = this.world;
    const from = holdPoint(p);
    // Aim with the camera, not the body.
    from.x = p.x + Math.sin(p.aim) * 1.05;
    from.z = p.z + Math.cos(p.aim) * 1.05;
    from.y = p.y + clamp(0.9 - Math.tan(input.pitch) * 1.05, 0.2, 1.9);
    const near = radiusOf(p) + 0.85;
    let best = near;
    let grip = -1;
    w.props.forEach((o, i) => {
      const d = Math.hypot(o.x - from.x, (o.y - from.y) * 0.6, o.z - from.z);
      if (d < best && !w.players.some((q) => q.grip === i) && canTouch(p, o)) {
        best = d;
        grip = i;
      }
    });
    for (const q of w.players) {
      if (q === p || q.hiding >= 0 || q.heldBy >= 0 || (p.role === 'killer' && absent(w, q)) || (q.status !== 'up' && q.status !== 'down') || q.role === 'killer') continue;
      // Nobody is pulled out of the cannon, or out of the air.
      if (q.pose >= Pose.barrel) continue;
      // The rope has them.
      if (nooseOf(w, q)) continue;
      // Still tumbling. Keep holding and you catch them as they get up.
      if ((q.status === 'up' && q.limp > 0) || Math.abs(q.y - p.y) > 1.4) continue;
      const d = Math.hypot(q.x - from.x, (q.y + 0.4 - from.y) * 0.5, q.z - from.z);
      if (d < best && canTouch(p, q)) {
        best = d;
        grip = PERSON + q.id;
      }
    }
    if (grip < 0) return;
    p.grip = grip;
    this.thrown.delete(grip);
    this.sound('grab', p);
    const friend = w.players[grip - PERSON];
    if (friend) {
      if (friend.status === 'down') {
        friend.limp = 0;
        this.physics.standUp(friend.id);
      }
      // Out of the basket with you.
      if (friend.seat) this.flight.spill(friend, Math.atan2(p.x - friend.x, p.z - friend.z));
      friend.heldBy = p.id;
      if (friend.grip >= 0) this.letGo(friend, undefined, false);
    }
  }

  /** Opens the hands. What was in them flies where you look. */
  private letGo(p: Player, input: Input | undefined, toss: boolean): void {
    const grip = p.grip;
    p.grip = -1;
    if (grip < 0) return;
    this.spent.add(p.id);
    const go = toss ? aimed(p, input?.pitch ?? 0, 8.5, 3.6) : { vx: 0, vy: 0, vz: 0 };
    const up = go.vy;
    const vx = p.vx * 0.8 + go.vx;
    const vz = p.vz * 0.8 + go.vz;
    if (toss) this.sound('throw', p);
    if (grip < PERSON) {
      const heavy = this.world.props[grip].kind === 'ball' ? 1.35 : 1;
      // Thrown while it still swings round behind you, it leaves from in front all the same.
      const o = this.world.props[grip];
      const front = (o.x - p.x) * Math.sin(p.aim) + (o.z - p.z) * Math.cos(p.aim) > 0.7 * dist(o, p);
      const out = handRoom(p, p.role === 'killer' ? 1.45 : 1.05);
      this.physics.letGo(grip, vx * heavy, up, vz * heavy, toss && !front ? { x: p.x + Math.sin(p.aim) * out, z: p.z + Math.cos(p.aim) * out } : undefined);
      if (toss) this.thrown.set(grip, { by: p.id, left: 1.6 });
      return;
    }
    const q = this.world.players[grip - PERSON];
    q.heldBy = ALONE;
    if (q.status === 'down') {
      const out = handRoom(p, 0.7);
      q.x = p.x + Math.sin(p.aim) * out;
      q.z = p.z + Math.cos(p.aim) * out;
      // Off your shoulder, not through the ceiling.
      q.y = Math.min(q.y, roofAt(p.x, p.z, p.y + 0.72, 0.35) - 0.8);
      this.topple(q, 0.7, vx * 0.55, Math.min(up, 2), vz * 0.55);
    } else if (toss && (this.steady.get(q.id) ?? 0) > 0) {
      // Only just up again: a shove, not another fall.
      q.vx += vx * 0.4;
      q.vz += vz * 0.4;
      q.stun = Math.max(q.stun, 0.15);
    } else if (toss) {
      this.topple(q, 0.5, vx * 0.9, clamp(up, 2, 6), vz * 0.9);
      this.flung.set(q.id, { by: p.id, left: 0.8 });
    }
  }

  /** Hit out of somebody's arms. */
  knockLoose(prop: number): void {
    const p = this.world.players.find((q) => q.grip === prop);
    if (p) this.letGo(p, undefined, false);
  }

  private moveHeld(): void {
    const w = this.world;
    for (const p of w.players) {
      if (p.grip < 0) continue;
      if (p.grip < PERSON) {
        if (!this.physics.carry(p.grip, p)) this.letGo(p, undefined, false);
        continue;
      }
      const q = w.players[p.grip - PERSON];
      if (q.heldBy !== p.id || q.status === 'ghost' || q.status === 'escaped') {
        if (q.heldBy === p.id) q.heldBy = ALONE;
        p.grip = -1;
        continue;
      }
      if (q.status === 'down') {
        // Over the shoulder.
        const top = heightOf(p) + 0.12;
        Object.assign(q, { x: p.x, z: p.z, y: p.y + top - 0.1, vx: 0, vy: 0, vz: 0, yaw: p.yaw + Math.PI / 2 });
        const half = q.yaw / 2;
        const s = Math.SQRT1_2;
        q.q = [-Math.cos(half) * s, Math.sin(half) * s, Math.sin(half) * s, Math.cos(half) * s];
        continue;
      }
      if (dist(p, q) > 2.4 || Math.abs(p.y - q.y) > 1.5 || q.limp > 0) {
        this.freeFrom(q);
        continue;
      }
      dragged(q, p, TICK);
    }
  }

  private jab(p: Player): void {
    p.swings++;
    p.cooldown = 0.36;
    this.sound('swing', p);
    const sin = Math.sin(p.aim);
    const cos = Math.cos(p.aim);
    const inFront = (o: Vec2 & { y: number }, far: number) => {
      const d = dist(o, p);
      return d < far && Math.abs(o.y - p.y) < 1.7 && (d < 0.4 || (sin * (o.x - p.x) + cos * (o.z - p.z)) / d > 0.35);
    };
    const q = this.world.players.filter((o) => o !== p && o.status === 'up' && o.hiding < 0 && o.limp <= 0 && inFront(o, 1.15 + radiusOf(o)) && canTouch(p, o) && !barred(this.world, p, o))
      .sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (q) {
      this.sound('punch', q);
      const mark = this.bruises.get(q.id) ?? { count: 0, left: 0 };
      this.bruises.set(q.id, mark);
      const killer = q.role === 'killer';
      // Punches in the first moments on your feet do not count towards the next fall.
      if (killer || (this.steady.get(q.id) ?? 0) <= 0) mark.count++;
      mark.left = 5;
      const push = killer ? 2.2 : 4;
      q.vx += sin * push;
      q.vz += cos * push;
      if (!killer) q.stun = Math.max(q.stun, 0.12);
      // Folded up as he is, one is enough.
      if ((mark.count < (killer ? 5 : 4) && !posing(q)) || (this.steady.get(q.id) ?? 0) > 0) return;
      mark.count = 0;
      if (killer) this.floor(q, 2.2, sin * 4, 3, cos * 4);
      else {
        this.topple(q, 1.1, sin * 5, 3.5, cos * 5);
        // Nobody minds hitting a known traitor.
        if (q.caught) this.wound(q);
        this.unmask(q, p);
      }
      return;
    }
    const snare = this.world.items.find((i) => i.kind === 'snare' && i.holder === ON_GROUND && inFront(i, 1.8));
    if (snare) {
      this.putAway(snare);
      this.sound('snap', snare);
      return;
    }
    const tree = trunkBefore(p, 1.7);
    if (tree >= 0) return this.shake(tree, p);
    if (this.vaults.punch(p)) return;
    const chained = this.world.items.find((i) => isLocked(i) && i.holder === ON_GROUND && inFront(i, 1.9));
    if (chained && isKnot(chained)) return this.sound('clang', chained);
    if (chained) {
      chained.stuck--;
      this.sinceProgress = 0;
      this.sound(chained.stuck > 0 ? 'clang' : 'unlock', chained);
      return;
    }
    const near = this.world.props.filter((o) => inFront({ ...o, y: o.y - 0.4 }, 1.6) && canTouch(p, o)).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (!near) return;
    const prop = this.world.props.indexOf(near);
    this.sound('thud', this.world.props[prop]);
    this.knockLoose(prop);
    const v = this.world.props[prop].kind === 'ball' ? 11 : 4.5;
    this.physics.shove(prop, sin * v, v * 0.4, cos * v);
    this.thrown.set(prop, { by: p.id, left: 1 });
  }

  unhand(p: Player): void {
    p.hold = 0;
    this.unhanded.add(p.id);
  }

  private useThings(p: Player, input: Input, w: World): void {
    if (!input.use || input.tapUse) this.unhanded.delete(p.id);
    else if (this.unhanded.has(p.id)) return;
    // He lies there for a moment only: nothing else in reach comes before him.
    if (input.tapUse && this.meal.take(p)) return;
    const friend = p.role === 'killer' ? undefined
      : w.players.find((q) => q.status === 'down' && q !== p && q.heldBy < 0 && q.limp <= 0 && reach(p, q) < REACH);
    const canStart = p.role !== 'killer' && this.boatReady() && w.sailing <= 0 && atHelm(p);
    const jam = p.role === 'killer' || p.carry >= 0 ? undefined : w.items.find((i) => isJammed(i) && i.holder === ON_GROUND && reach(p, i) < AT_HAND && !isKnot(i));
    // Whoever is at the helm may leave early, with or without the others. A punch stops it.
    const canLeave = p.role !== 'killer' && w.sailing > 0 && atHelm(p);
    if (!input.use) this.cranking.delete(p.id);
    // A tap is for what lies there. Holding on is for the helm.
    if (input.use && !input.tapUse && !friend && canLeave && !this.cranking.has(p.id)) {
      if (this.holding.get(p.id) !== IN_BOAT) p.hold = 0;
      this.holding.set(p.id, IN_BOAT);
      if (p.hold < CAST_OFF && p.hold + TICK >= CAST_OFF) this.ping(BOAT, 'boat');
      p.hold += TICK;
      if (p.hold < CAST_OFF) return;
      w.sailing = Math.max(TICK, w.sailing - TICK * this.weight.hurry(p, HURRY, DESERT));
      if (Math.floor(p.hold) !== Math.floor(p.hold - TICK)) this.sound('engine', BOAT);
      return;
    }
    if (input.use && (friend || canStart || jam)) {
      // Time spent on one thing does not count for the next.
      const what = friend ? friend.id : canStart ? IN_BOAT : ON_GROUND;
      if (this.holding.get(p.id) !== what) p.hold = 0;
      this.holding.set(p.id, what);
      p.hold += TICK;
      if (friend) {
        this.pulls.set(p.id, friend.id);
        // Two friends can take over from each other, but not do the same tick twice.
        if (this.helpedAt.get(friend.id) !== w.time) {
          this.helpedAt.set(friend.id, w.time);
          friend.aid = (friend.aid ?? 0) + TICK;
        }
        p.hold = friend.aid ?? 0;
      }
      if (friend && p.hold >= REVIVE) {
        p.hold = 0;
        // Still held from this, it does not cast off.
        this.cranking.add(p.id);
        const hp = this.weight.back(p, friend);
        // If the killer is camping the body, use the same safe places as a returning ghost.
        if (this.killer && dist(this.killer, friend) < 6) this.rise(friend, this.graves(), hp);
        else this.standAgain(friend, hp);
      } else if (!friend && !canStart && jam) {
        const hands = w.players.filter((q) => q.hold > 0 && q.role !== 'killer' && reach(q, jam) < AT_HAND).length;
        const before = jam.stuck;
        jam.stuck = Math.max(0, jam.stuck - TICK * (hands > 1 ? TEAM : 1));
        this.sinceProgress = 0;
        if (Math.floor(before / 0.8) !== Math.floor(jam.stuck / 0.8)) this.sound('pull', jam);
        if (jam.stuck <= 0) {
          p.hold = 0;
          this.sound('unlock', jam);
          this.pickUp(p, jam);
        }
      } else if (!friend && canStart) {
        w.engine = clamp(w.engine + TICK / (w.duel ? DUEL_ENGINE : ENGINE_TIME), 0, 1);
        if (Math.floor(p.hold * 2) !== Math.floor((p.hold - TICK) * 2)) this.sound('engine', BOAT);
        if (p.hold <= TICK * 1.5) this.ping(BOAT, 'boat');
        if (w.engine >= 1) p.hold = 0;
      }
      return;
    }
    // Before all that merely stands beside it: what the sign says is what E does.
    if ((knotFor(w, p)?.k ?? -1) >= 0) {
      p.hold = 0;
      const knot = input.tapUse ? tapKnot(this, p) : undefined;
      if (knot) this.sinceProgress = 0;
      if (knot && knot.stuck <= 0) this.pickUp(p, knot);
      return;
    }
    if (input.use && this.powder.hold(p, this.holding.get(p.id) === POWDER ? p.hold : 0)) {
      p.hold = this.holding.get(p.id) === POWDER ? p.hold + TICK : TICK;
      this.holding.set(p.id, POWDER);
      return;
    }
    if (!friend && this.flight.use(p, input)) return;
    if (input.use && this.twists.hold(p, TICK)) {
      p.hold = this.holding.get(p.id) === TWIST ? p.hold + TICK : TICK;
      this.holding.set(p.id, TWIST);
      return;
    }
    if (input.use && !input.tapUse && this.vaults.hold(p, this.holding.get(p.id) === VAULT ? p.hold : 0, TICK)) {
      p.hold = this.holding.get(p.id) === VAULT ? p.hold + TICK : TICK;
      this.holding.set(p.id, VAULT);
      return;
    }
    if (input.use && this.watch.hold(p, this.holding.get(p.id) === SKY ? p.hold : 0, TICK)) {
      p.hold = this.holding.get(p.id) === SKY ? p.hold + TICK : TICK;
      this.holding.set(p.id, SKY);
      return;
    }
    // Telling a friend what you did.
    const ear = input.use && !input.tapUse ? listener(w.players, p) : undefined;
    if (ear) {
      if (this.holding.get(p.id) !== PERSON + ear.id) p.hold = 0;
      this.holding.set(p.id, PERSON + ear.id);
      p.hold += TICK;
      if (p.hold < CONFESS_TIME) return;
      p.hold = 0;
      this.weight.confess(p, ear);
      return;
    }
    p.hold = 0;
    if (!input.tapUse || this.twists.tap(p) || this.vaults.tap(p) || this.whistle.tap(p) || this.cannon.tap(p)) return;
    const stuck = p.role === 'killer' ? undefined : w.players.find((q) => q !== p && q.snared > 0 && reach(p, q) < REACH);
    if (stuck) {
      stuck.snared = stuck.stun = 0;
      this.sound('snap', stuck);
      return;
    }
    if (p.carry >= 0) {
      const held = w.items[p.carry];
      if (isPart(held) && dist(p, BOAT) < BOAT_REACH) {
        this.physics.takeItem(held.id);
        held.holder = IN_BOAT;
        held.x = BOAT.x;
        held.z = BOAT.z;
        p.carry = -1;
        this.sinceProgress = 0;
        this.sound('install', BOAT);
        this.ping(BOAT, 'boat');
        return;
      }
    }
    // E is for the thing in front of you, and the totem is hungry before it is luggage.
    if (this.totem.holder === ON_GROUND && this.feed(p)) return;
    if (this.pickUp(p) || (this.totem.holder === p.id && this.feed(p))) return;
    const trap = p.role === 'killer' ? undefined : snareAhead(w, p);
    if (trap) {
      this.putAway(trap);
      this.sound('snap', trap);
      return;
    }
    const spot = nearestSpot(p);
    // Hiding comes first: whoever runs for a cupboard must not end up with a rope in their hands.
    const loop = spot < 0 && p.role !== 'killer' ? nooseAhead(w, p) : undefined;
    if (loop) this.nooses.undo(loop);
    if (spot < 0) return;
    const tree = perchOf(spot);
    if (p.role === 'killer') {
      if (!tree) this.searchSpot(p, spot);
      // Nothing to look into: he hits it.
      else if (p.cooldown <= 0 && p.windup <= 0 && !masked(p)) {
        p.windup = STRIKE;
        p.cooldown = NEXT_BLOW;
        this.sound('swing', p);
      }
    }
    else if (p.carry < 0 && p.grip < 0 && !w.players.some((q) => q.hiding === spot)) {
      p.hiding = spot;
      p.x = HIDING_SPOTS[spot].x;
      p.z = HIDING_SPOTS[spot].z;
      p.y = HIDING_SPOTS[spot].y;
      p.vy = 0;
      p.pose = tree ? Pose.climb : Pose.stand;
      p.poseTime = 0;
      this.freeFrom(p);
      this.sound('hide', p);
    }
  }

  /** `only`: this and nothing beside it. */
  private pickUp(p: Player, only?: Item): boolean {
    const lure = only || p.role === 'killer' ? undefined : decoyOf(this.world);
    const near = (only ? [only] : lure ? [...this.world.items, lure] : this.world.items)
      .filter((i) => i.holder === ON_GROUND && i.hot <= 0 && i.lost <= 0 && reach(p, i) < REACH && this.canTake(p, i))
      .sort((a, b) => meant(p, a) - meant(p, b))[0];
    if (!near) return false;
    if (p.grip >= 0) return false;
    if (near === lure) return this.snatch(p, this.killer!);
    this.sound('pickup', p);
    this.physics.takeItem(near.id);
    if (near.fake) {
      near.holder = GONE;
      if (p.role === 'killer') return true;
      this.sound('honk', near);
      this.ping(near, 'reveal');
      this.topple(p, 1.5, -Math.sin(p.aim) * 4, 5.5, -Math.cos(p.aim) * 4);
      return true;
    }
    if (near.kind === 'bandage') {
      p.hp = Math.min(3, p.hp + 1);
      near.holder = GONE;
    } else if (isFood(near)) {
      p.food++;
      near.holder = GONE;
    } else if (near.kind === 'powder') {
      p.powder++;
      near.holder = GONE;
    } else if (isGadget(near)) this.gadgets.take(p, near);
    else {
      near.holder = p.id;
      p.carry = near.id;
    }
    return true;
  }

  /** Their hand was on him. */
  private snatch(p: Player, by: Player): true {
    this.burst(by, STIFF);
    by.swings++;
    by.cooldown = NEXT_BLOW;
    this.sound('snap', p);
    this.prowl.landed(by);
    const { hp } = p;
    this.hurt(p, by, true);
    this.gimmick.caught();
    // He has pulled them down by the hand: they lie longer than after a blow, at his feet.
    if (p.status === 'up' && p.hp < hp) this.topple(p, DRAGGED, Math.sin(by.aim) * 3, 4, Math.cos(by.aim) * 3);
    return true;
  }

  canTake(p: Player, item: Item): boolean {
    if (item.kind === 'snare') return false;
    if (item.kind === 'bandage') return p.role !== 'killer' && p.hp < 3;
    if (isFood(item)) return p.food < 3;
    if (item.kind === 'powder') return p.role !== 'killer' && p.powder < 1;
    if (isGadget(item)) return mayPocket(p, item);
    if (isPart(item) && (p.role === 'killer' || item.stuck > 0)) return false;
    return p.carry < 0 && !barred(this.world, p, item);
  }

  private release(p: Player, push: number, lift: number): void {
    const item = this.world.items[p.carry];
    p.carry = -1;
    p.fuse = 0;
    this.launch(item, p, push, lift);
  }

  launch(item: Item, p: Player, push: number, lift: number): void {
    item.holder = ON_GROUND;
    const hard = Math.hypot(push, lift) > 5;
    item.hot = hard ? 1.6 : 0.25;
    item.thrower = p.id;
    this.perched.delete(item.id);
    // Not through the wall you are leaning on.
    let out = handRoom(p, 0.7);
    // Nor into the face of a cliff.
    while (out > 0 && landHeight(p.x + Math.sin(p.aim) * out, p.z + Math.cos(p.aim) * out) > p.y + heightOf(p) * 0.7 - 0.25) out = Math.max(0, out - 0.1);
    item.x = p.x + Math.sin(p.aim) * out;
    item.z = p.z + Math.cos(p.aim) * out;
    item.y = p.y + heightOf(p) * 0.7;
    this.physics.placeItem(item.id, item.x, item.y, item.z, Math.sin(p.aim) * push + p.vx * 0.5, lift, Math.cos(p.aim) * push + p.vz * 0.5);
    if (hard) this.sound('throw', p);
  }

  private throwFood(p: Player, pitch: number): void {
    // Two queued presses can reach the same tick.
    if (this.world.time - (this.tossed.get(p.id) ?? -1) < 0.4 - 1e-6) return;
    const item = this.world.items.find((i) => i.holder === GONE && isFood(i) && !i.fake);
    if (!item) return;
    this.tossed.set(p.id, this.world.time);
    p.food--;
    p.face = 0.45;
    this.launch(item, p, Math.cos(pitch) * 15, 3 - Math.sin(pitch) * 15);
  }

  /** Returns true when there was something to do. */
  private rob(p: Player): boolean {
    const w = this.world;
    if (p.role === 'traitor' && !p.caught && p.carry < 0 && dist(p, BOAT) < BOAT_REACH && p.trick <= 0 && w.sailing <= 0) {
      const part = this.parts.find((i) => i.holder === IN_BOAT);
      if (part) {
        // In plain sight, and the boat complains. Now run. Whoever or whatever was in the hands is let go of.
        this.letGo(p, undefined, false);
        part.holder = p.id;
        p.carry = part.id;
        w.engine = 0;
        // One clock for all treachery, and the traitor sees it.
        p.trick = STOLE;
        this.weight.deed(p, 'steal', p);
        this.sound('engine', BOAT);
        this.ping(BOAT, 'boat');
        return true;
      }
    }
    return false;
  }

  /** Returns true when it ate. */
  private feed(p: Player): boolean {
    const w = this.world;
    const totem = this.totem;
    const inReach = totem.holder === p.id || (totem.holder === ON_GROUND && totem.lost <= 0 && reach(p, totem) < REACH);
    if (p.food <= 0 || !inReach) return false;
    p.food--;
    w.belly = clamp(w.belly + 38, 0, 100);
    w.hunger = Math.max(0, w.hunger - 9);
    this.sound('eat', p);
    this.weight.fed(p);
    // It looks after whoever feeds it: a heart back.
    if (p.role !== 'killer') p.hp = Math.min(3, p.hp + 1);
    // It returns the favour: it can smell people.
    const prey = p.role === 'killer' ? this.nearestPrey(p, true) : undefined;
    if (prey) this.smell(prey);
    // Eaten food grows back somewhere, so the island never runs dry.
    const eaten = w.items.find((i) => i.holder === GONE && isFood(i) && !i.fake);
    if (eaten) {
      this.putDown(eaten, this.spotNear(this.pick(PLACES), 15));
    }
    return true;
  }

  /** Somewhere open near a place. */
  putNear(item: Item, at: Vec2): void {
    this.putDown(item, this.spotNear(at, 3));
  }

  putDown(item: Item, at: Vec2 & { y: number }): void {
    Object.assign(item, { holder: ON_GROUND, hot: 0, lost: 0, x: at.x, y: at.y + 0.1, z: at.z, q: UPRIGHT });
    if (isKnot(item)) layDown(item);
    this.physics.placeItem(item.id, item.x, item.y, item.z);
  }

  unhide(p: Player): void {
    const spot = HIDING_SPOTS[p.hiding];
    p.hiding = -1;
    p.buffer = 0;
    if (spot.kind === 'perch') {
      // Straight down beside the trunk.
      p.pose = Pose.stand;
      p.poseTime = 0;
      p.grounded = false;
      this.sound('hide', p);
      return;
    }
    // Cupboards and tents open at the front.
    const fixed = spot.kind === 'locker' || spot.kind === 'tent';
    const far = spot.kind === 'tent' ? 1.75 : 1.05;
    // Out of a bush where you look, or as near to it as there is room: not into the wall behind it.
    // A bush may have grown round a trunk.
    const inside = !fits({ ...spot, y: spot.y + 0.75 }, 0.02, 0.5);
    const free = (a: number) => {
      const to = { x: spot.x + Math.sin(a) * far, z: spot.z + Math.cos(a) * far };
      return (inside || canTouch(spot, to)) && fits({ ...to, y: Math.max(spot.y, landHeight(to.x, to.z)) }, radiusOf(p), heightOf(p));
    };
    const out = fixed ? spot.turn : [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI].map((a) => p.aim + a).find(free) ?? p.aim;
    p.x = spot.x + Math.sin(out) * far;
    p.z = spot.z + Math.cos(out) * far;
    p.y = Math.max(spot.y, landHeight(p.x, p.z));
    p.yaw = out;
    this.sound('hide', p);
  }

  /** The trunk was hit, or the bough broke: leaves come down, and so does whoever sits there, on their back. */
  shake(spot: number, by?: Vec2): void {
    const tree = perchOf(spot);
    if (!tree) return;
    this.sound('shake', tree);
    const p = this.world.players.find((q) => q.hiding === spot);
    if (!p) return;
    this.unhide(p);
    // Away from the trunk, and as far as that goes towards whoever did it.
    let [x, z] = [Math.sin(tree.turn), Math.cos(tree.turn)];
    const d = by ? dist(by, tree) : 0;
    if (by && d > 0.3 && ((by.x - tree.x) * x + (by.z - tree.z) * z) / d > -0.2) {
      [x, z] = [x + (by.x - tree.x) / d, z + (by.z - tree.z) / d];
      const l = Math.hypot(x, z);
      [x, z] = [x / l, z / l];
    }
    p.yaw = Math.atan2(-x, -z);
    p.safe = Math.max(p.safe, SPARED);
    this.topple(p, SPILL, x * 1.7, 0.6, z * 1.7);
  }

  private boughs(dt: number): void {
    const { creaks, breaks } = wear(this.worn, this.world.players, dt);
    for (const i of creaks) this.sound('creak', perchOf(i)!);
    for (const i of breaks) {
      const p = this.world.players.find((q) => q.hiding === i)!;
      this.sound('crack', p);
      if (this.world.killerWait <= 0) this.smell(p, 3, 'cough');
      this.shake(i);
    }
  }

  private searchSpot(killer: Player, spot: number): void {
    this.sound('hide', killer);
    const found = this.world.players.find((q) => q.hiding === spot);
    if (!found) return;
    // No friend does that.
    if (masked(killer)) this.burst(killer);
    this.unhide(found);
    this.hurt(found, killer);
  }

  /** The killer learns roughly where someone is. */
  smell(q: Player, off = 3 + this.rng() * 7, why: PingWhy = 'reveal'): void {
    const a = this.rng() * Math.PI * 2;
    this.ping({ x: q.x + Math.cos(a) * off, z: q.z + Math.sin(a) * off }, why);
  }

  // --- Fighting --------------------------------------------------------------

  /** Where a killer who plays from afar saw the others when his blow came down. The host knows (session.ts). */
  seenBy?: (id: number) => ((q: Player) => { x: number; y: number; z: number }) | undefined;

  private swing(killer: Player): void {
    if (killer.stun > 0 || killer.status !== 'up' || killer.limp > 0) return;
    killer.swings++;
    const target = struckBy(this.world, killer, this.seenBy?.(killer.id));
    if (target) {
      this.prowl.landed(killer);
      this.hurt(target, killer);
      this.gimmick.caught();
    } else {
      const tree = trunkBefore(killer, 2.3);
      if (tree >= 0) this.shake(tree, killer);
      this.vaults.smash(killer);
      this.flight.slash(killer);
      this.gadgets.smash(killer);
      this.prowl.missed(killer);
    }
    // The swing also sends crates flying.
    this.world.props.forEach((o, i) => {
      const d = dist(o, killer);
      if (d > 2.6 || Math.abs(o.y - killer.y) > 2 || Math.sin(killer.aim) * (o.x - killer.x) + Math.cos(killer.aim) * (o.z - killer.z) < 0.4 * d || !canTouch(killer, o)) return;
      this.knockLoose(i);
      this.physics.shove(i, Math.sin(killer.aim) * 9, 4, Math.cos(killer.aim) * 9);
      this.thrown.set(i, { by: killer.id, left: 1.2 });
      this.powder.struck(i, killer.id);
    });
  }

  private hurt(p: Player, by: Player, took = false): void {
    const w = this.world;
    const d = dist(p, by) || 1;
    if (p.shield && p.safe > 0) return;
    if (fendsOff(this, p, by)) return;
    if (p.safe > 0) return this.graze(p, (p.x - by.x) / d, (p.z - by.z) / d);
    if (this.totem.holder === p.id && w.belly >= BITE) {
      // Nobody hits whoever feeds it.
      w.belly = 10;
      p.safe = 2;
      this.sound('bite', p);
      if (!this.musket.firm(w)) this.floor(by, 2.4, ((by.x - p.x) / d) * 7, 5, ((by.z - p.z) / d) * 7);
      return;
    }
    p.safe = 2.6;
    this.shoved.delete(p.id);
    this.topple(p, 0.95, ((p.x - by.x) / d) * 9.5, 5.2, ((p.z - by.z) / d) * 9.5);
    this.flung.set(p.id, { by: by.id, left: 0.8 });
    this.sound('hit', p);
    // With this many to hunt he has to be worse to be feared at all.
    // Whoever puts a hand on the Junkman loses two as well, though that second one is never their last. His own leap costs one.
    if ((w.bloodMoon && w.players.length >= MAUL_FROM) || (took && p.hp > 2)) p.hp = Math.max(1, p.hp - 1);
    this.wound(p);
  }

  /**
   * Whoever was hit a moment ago loses no second heart, but no blow goes through anybody: it thumps, and once it shoves them on.
   * Only ever the way they already run, or straight away from him if they stand; never towards him, into water or off an edge.
   */
  private graze(p: Player, x: number, z: number): void {
    this.sound('punch', p);
    if (this.shoved.has(p.id) || p.limp > 0 || p.stun > 0 || !p.grounded || p.pose === Pose.swim) return;
    const v = Math.hypot(p.vx, p.vz);
    if (v > 0.5) {
      if (p.vx * x + p.vz * z < 0) return;
      [x, z] = [p.vx / v, p.vz / v];
    }
    for (const m of [0.3, 0.6, 0.9, 1.2]) {
      const at = { x: p.x + x * m, z: p.z + z * m };
      const y = floorHeight(at.x, at.z, p.y, 0.3);
      if (Math.abs(y - p.y) > 0.4 || y < 0.3 || !clearLine(p, at)) return;
    }
    this.shoved.add(p.id);
    p.vx += x * SHOVED;
    p.vz += z * SHOVED;
  }

  /** Out of strength in the deep. The sea takes a heart, though never the last one, and gives them back to the nearest beach with whomever they held. */
  private drown(p: Player): void {
    const friend = this.world.players[p.grip - PERSON];
    this.sound('splash', p);
    const part = this.parts.find((i) => i.id === p.carry);
    if (part) this.overboard(p, part);
    else if (p.carry >= 0) this.release(p, 1, 1);
    if (p.grip >= 0) this.letGo(p, undefined, false);
    const { x, y, z } = this.ashore(p);
    const at = { x, y: y + 0.4, z, vx: 0, vy: 0, vz: 0, pose: Pose.stand };
    for (const q of friend ? [p, friend] : [p]) {
      Object.assign(q, at);
      this.topple(q, 1.2, 0, 1.5, 0);
    }
    p.stamina = 40;
    p.tired = false;
    p.safe = 2.6;
    this.sound('splash', p);
    if (p.hp > 1) this.wound(p);
  }

  /** One heart less. */
  wound(p: Player): void {
    p.hp--;
    this.sinceHit = 0;
    if (p.hp > 0) return;
    p.status = 'down';
    p.bleed = BLEED_TIME;
    p.respite = RESPITE;
    p.aid = 0;
    p.hold = 0;
    // Not every wound knocks you over first: whoever confesses with their last heart just sinks down.
    if (p.grip >= 0) this.letGo(p, undefined, false);
    if (p.carry >= 0) this.release(p, 1, 1);
    this.sound('down', p);
  }

  /** Lost items come back, and thrown things hit people. */
  private flyingThings(dt: number): void {
    const w = this.world;
    for (const mark of this.bruises.values()) {
      mark.left -= dt;
      if (mark.left <= 0) mark.count = 0;
    }
    for (const i of w.items) {
      if (i.lost > 0) {
        i.lost -= dt;
        if (i.lost <= 0) this.putDown(i, this.taken.delete(i.id) ? this.ashore(i) : this.spotNear(this.pick(PLACES.filter((p) => p !== CAMP)), 8));
        continue;
      }
      const holder = w.players[i.holder];
      if (holder) {
        i.x = holder.x;
        i.z = holder.z;
        i.y = holder.y + 0.8;
        continue;
      }
      if (i.holder !== ON_GROUND) continue;
      // The ground is thin to physics: a log or a crate on top may press a thing through it. Back up, where there is room.
      if (i.y < landHeight(i.x, i.z) - 0.25 && buried(i)) {
        this.putDown(i, this.spotNear(i, 2));
        continue;
      }
      // Things float, and the wind takes them further out than anybody can swim.
      if (i.y < -0.5 || (i.y < 0 && inlandAt(i.x, i.z) < -28)) {
        // Lost at sea. It washes up somewhere else.
        i.lost = 6;
        // Wet powder.
        if (i.kind === 'musket' && i.loaded) i.wet = true;
        i.loaded = false;
        this.physics.takeItem(i.id);
        this.sound('splash', i);
        continue;
      }
      if (i.hot <= 0) {
        // Up a tree, on a roof or on a rock that nobody can climb. It falls down after a while.
        if (i.thrower < 0 || i.y < landHeight(i.x, i.z) + 1.2) continue;
        const left = (this.perched.get(i.id) ?? 15) - dt;
        this.perched.set(i.id, left);
        if (left <= 0 && left > -dt && stranded(i, REACH)) this.putDown(i, this.spotNear(i, 3));
        continue;
      }
      i.hot -= dt;
      const v = this.physics.itemVelocity(i.id);
      if (Math.hypot(v.x, v.y, v.z) < 4) continue;
      const hit = this.struck(i, i.thrower, 0.3);
      if (!hit) continue;
      i.hot = 0;
      // Thrown to a friend, not at one.
      if (isFood(i) && !i.fake && this.weight.catches(w.players[i.thrower], hit)) {
        this.putAway(i);
        this.sound('pickup', hit);
        continue;
      }
      this.bonk(hit, v.x, v.z, i.kind === 'totem' ? 2.6 : isPart(i) ? 2.1 : 1.5);
      this.unmask(hit, w.players[i.thrower]);
      this.physics.slowItem(i.id);
    }
    this.trunks();
    // People who are sent flying bowl others over, once.
    for (const [id, f] of this.flung) {
      const p = w.players[id];
      f.left -= dt;
      const hit = Math.hypot(p.vx, p.vy, p.vz) > 4.5 ? this.struck(p, id, 0.95) : undefined;
      const other = hit && hit.id !== f.by && canTouch(p, hit);
      if (other) this.bonk(hit, p.vx, p.vz, 1);
      if (other || f.left <= 0 || p.limp <= 0) this.flung.delete(id);
    }
    for (const [n, l] of this.lifts) this.lifted(n, l, dt);
    for (const [n, t] of this.thrown) {
      t.left -= dt;
      const v = this.physics.propVelocity(n);
      const o = w.props[n];
      const fast = Math.hypot(v.x, v.y, v.z) > 4.5;
      // It has just bounced off something upright, or off a head. Off a body it does that before its middle comes near, and it is slow by then.
      // Not a powder keg: he would lie there already, and the blast could not lift him.
      const was = t.was && o.kind !== 'powderkeg' && Math.hypot(t.was.x, t.was.y, t.was.z) > 4.5 ? t.was : undefined;
      const [side, head] = was ? [Math.hypot(v.x - was.x, v.z - was.z) > 3, was.y < -4 && v.y - was.y > 3] : [false, false];
      t.was = { x: v.x, y: v.y, z: v.z };
      const ghost = w.players[t.by]?.status === 'ghost' ? w.players[t.by] : undefined;
      const hit = fast || side ? strikers(o).map((at) => this.struck(at, t.by, ghost ? 1 : (o.kind === 'log' ? 0.38 : 0.55) + (side ? 0.45 : 0))).find(Boolean)
        : head && !ghost ? this.struck({ ...o, y: o.y - 0.7 }, t.by, 0.45, 1) : undefined;
      const { x, z } = side ? was! : v;
      if (hit && ghost) this.haunted(ghost, hit, x, z);
      else if (hit) {
        this.bonk(hit, x, z, o.kind === 'ball' ? 0.6 : 2);
        this.unmask(hit, w.players[t.by]);
      }
      if (hit || t.left <= 0) this.thrown.delete(n);
    }
  }

  /** Something thrown at a tree with somebody in it. */
  private trunks(): void {
    const w = this.world;
    if (!w.players.some((p) => perchOf(p.hiding))) return;
    const full = (at: Vec2 & { y: number }, wide: number) => { const i = trunkAt(at, wide); return w.players.some((p) => p.hiding === i) ? i : -1; };
    for (const i of w.items) {
      if (i.holder !== ON_GROUND || i.hot <= 0 || i.lost > 0 || perchOf(w.players[i.thrower]?.hiding ?? -1)) continue;
      const v = this.physics.itemVelocity(i.id);
      if (Math.hypot(v.x, v.z) < 4) continue;
      const tree = full(i, 0.75);
      if (tree >= 0) this.shake(tree, w.players[i.thrower]);
    }
    for (const n of this.thrown.keys()) {
      const v = this.physics.propVelocity(n);
      const tree = Math.hypot(v.x, v.y, v.z) > 3.5 ? full(w.props[n], 0.75) : -1;
      if (tree >= 0) this.shake(tree, { x: w.props[n].x, z: w.props[n].z });
    }
  }

  /** `above`: only from so far over the feet. */
  private struck(o: Vec2 & { y: number }, thrower: number, size: number, above = -0.3): Player | undefined {
    return this.world.players.find((p) => p.id !== thrower && p.status === 'up' && p.hiding < 0 && p.limp <= 0
      && dist(p, o) < radiusOf(p) + size && o.y > p.y + above && o.y < p.y + heightOf(p) + 0.3);
  }

  private bonk(p: Player, vx: number, vz: number, heavy: number): void {
    this.sound('hit', p);
    if (p.role !== 'killer' && (this.steady.get(p.id) ?? 0) <= 0) return this.topple(p, Math.min(0.9, heavy * 0.5), vx * 0.5, 3, vz * 0.5);
    if (p.role === 'killer' && (this.steady.get(p.id) ?? 0) <= 0) return this.floor(p, heavy, vx * 0.45, 3, vz * 0.45);
    p.stun = Math.max(p.stun, p.role === 'killer' ? 0.5 : 0.15);
    p.vx += vx * 0.3;
    p.vz += vz * 0.3;
  }

  /** Thrown into the air by powder. False when he only staggers: he was knocked over a moment ago. */
  hurl(p: Player, seconds: number, vx: number, vy: number, vz: number): boolean {
    if (gripped(p)) return false;
    if (p.role === 'killer') {
      if ((this.steady.get(p.id) ?? 0) > 0 || this.musket.firm(this.world)) {
        p.stun = Math.max(p.stun, 0.5);
        p.vx += vx * 0.4;
        p.vz += vz * 0.4;
        return false;
      }
      this.hook = undefined;
      this.floor(p, seconds + 0.5, vx, vy, vz);
    } else this.topple(p, seconds, vx, vy, vz);
    this.flung.set(p.id, { by: -1, left: 1.6 });
    return true;
  }

  /** The same for a crate or a log, and it can hit people on its way. */
  fling(prop: number, vx: number, vy: number, vz: number, by: number): void {
    this.knockLoose(prop);
    this.physics.shove(prop, vx, vy, vz);
    this.thrown.set(prop, { by, left: 1.6 });
  }

  /** The musket goes off. Whoever is in the way is out for a moment, friend or not. It costs no heart. */
  private shoot(p: Player, input: Input): void {
    const gun = gunOf(this.world, p);
    if (!gun?.loaded) return;
    gun.loaded = false;
    const { from, to, hit } = this.musket.fire(this.world, p, input);
    this.events.push({ type: 'shot', by: p.id, x: from.x, y: from.y, z: from.z, tx: to.x, ty: to.y, tz: to.z, hit });
    this.ping(p, 'shot');
    this.powder.shot(to, p.id);
    // Into the trunk, or through the leaves right where somebody sits.
    for (const o of this.world.players) {
      const tree = perchOf(o.hiding);
      if (!tree || o === p) continue;
      const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
      const t = clamp(((o.x - from.x) * dx + (o.y + 0.4 - from.y) * dy + (o.z - from.z) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1);
      if (trunkAt(to, 0.25) === o.hiding || Math.hypot(from.x + dx * t - o.x, from.y + dy * t - o.y - 0.4, from.z + dz * t - o.z) < 0.6) this.shake(o.hiding, p);
    }
    const q = this.world.players[hit];
    if (!q) return;
    const [sin, cos] = [Math.sin(p.aim), Math.cos(p.aim)];
    if (q.role !== 'killer') {
      this.topple(q, FLAT, sin * 6, 4, cos * 6);
      q.stun = FLOORED;
      this.musket.blame.set(q.id, Math.atan2(-sin, -cos));
      this.unmask(q, p);
    } else if ((this.steady.get(q.id) ?? 0) <= 0) {
      // Down on one knee, whatever he was doing.
      this.steady.set(q.id, KNEEL + HARDENED);
      this.musket.struck = this.world.time;
      if (q.grip >= 0) this.letGo(q, undefined, false);
      if (q.carry >= 0) this.release(q, 1.5, 2);
      this.hook = undefined;
      q.windup = 0;
      q.stun = KNEEL;
      q.vx = sin * 3;
      q.vz = cos * 3;
    }
  }

  /** The dead keep no powder, and nothing in the pocket. */
  private spill(p: Player): void {
    this.gadgets.empty(p);
    for (; p.powder > 0; p.powder--) {
      const horn = this.world.items.find((i) => i.kind === 'powder' && i.holder === GONE);
      if (horn) this.putDown(horn, p);
    }
  }

  // --- The totem ---------------------------------------------------------------

  private tickTotem(dt: number): void {
    const w = this.world;
    w.belly = Math.max(0, w.belly - 0.42 * dt);
    if (!w.bloodMoon) {
      w.hunger += (100 / HUNGER_TIME) * dt;
      // Hungrier with every part that goes in, and out of patience when the boat is whole.
      if (w.hunger >= 100 - 45 * this.fitted || (this.fitted === 1 && !w.lesson)) {
        w.bloodMoon = true;
        this.moonAt = w.time;
        this.sound('moon', this.totem);
        this.raiseTheDead();
      }
    }
    const holder = w.players[this.totem.holder];
    if (!holder) return;
    if (w.belly < 18) {
      this.yellClock -= dt;
      if (this.yellClock <= 0) {
        this.yellClock = 9;
        this.ping(holder, 'yell');
        this.sound('yell', holder);
      }
    }
  }

  get lieChance(): number {
    // In a duel there is nobody to compare notes with, so there it only says what is true.
    return this.world.duel ? 0 : 0.12 + 0.6 * (1 - this.world.belly / 100);
  }

  /** Nobody may stall for long: the totem nudges whichever side is stuck. */
  private tickStalls(dt: number): void {
    const w = this.world;
    this.sinceProgress += dt;
    this.sinceHit += dt;
    const killer = this.killer;
    let near = !killer || this.frozen(killer);
    for (const p of w.players) {
      if (!killer || p === killer || p.status !== 'up' || dist(p, killer) > 18) continue;
      near = true;
      this.met.set(p.id, w.time);
    }
    this.lonely = near ? 0 : this.lonely + dt;
    if (killer && !w.lesson && this.vigil.step(w, killer, this.sinceHit, dt)) this.sendOff(killer);
    // Few people get more time to breathe than many. It gets worse with every part, and after the moon by the minute.
    // Until he has met anybody at all, it helps him sooner. Never in a duel: there both know when he is shown where they are (`HINTS`).
    if (!w.duel && this.lonely > Math.max(8, this.met.size === 0 ? 10 : 32 - 2.5* (w.players.length - 1) - 14 * this.fitted - (w.bloodMoon ? 6 + (w.time - this.moonAt) / 20 : 0))) {
      // It smells whoever has had it easy for longest, for a while, and then somebody else. A traitor smells the same as anyone.
      this.lonely = 4;
      const easy = (p: Player) => Math.max(this.met.get(p.id) ?? 0, this.named.get(p.id) ?? 0);
      const all = w.players.filter((p) => p.role !== 'killer' && p.status === 'up' && p.grace <= 0).sort((a, b) => easy(a) - easy(b) || dist(a, killer!) - dist(b, killer!));
      const same = w.time < this.trail.until && all.find((p) => p.id === this.trail.id);
      const prey = same || all[0];
      if (prey) {
        if (!same) this.trail = { id: prey.id, until: w.time + TRAIL };
        this.named.set(prey.id, w.time);
        this.smell(prey);
      }
    }
    if (this.unfound(dt)) {
      // The help further down only names what they have already seen.
    } else if (Math.min(this.sinceHit, this.sinceProgress) > 60) {
      this.sinceHit = 20;
      const part = this.parts.find((i) => i.holder === ON_GROUND && i.lost <= 0);
      if (part) this.story.mercy(part);
    }
    for (const part of this.parts) this.tide(part, dt);
  }

  /**
   * While a part lies somewhere that nobody of the crew has seen, the totem helps them all to it: a riddle, and later the name of the place.
   * Whether he hits anybody meanwhile makes no difference. True as long as there is such a part.
   */
  private unfound(dt: number): boolean {
    const w = this.world;
    if (w.duel || w.lesson) return false;
    const up = w.players.filter((p) => p.role !== 'killer' && p.status === 'up');
    for (const part of this.parts) {
      if (this.found.has(part.id) || (part.holder === ON_GROUND && !up.some((p) => dist(p, part) < FIND && clearLine(p, part)))) continue;
      this.found.add(part.id);
      this.sinceFind = this.sinceProgress = 0;
      this.helping = -1;
    }
    const hidden = this.parts.filter((i) => i.lost <= 0 && !this.found.has(i.id));
    if (!hidden.length) return false;
    if (w.sailing > 0) return true;
    this.sinceFind += dt;
    const old = hidden.find((i) => i.id === this.helping);
    if (!old && this.sinceFind > HELP_RIDDLE && up.length) {
      const way = (i: Item) => Math.min(...up.map((p) => dist(p, i)));
      const part = hidden.reduce((a, i) => (way(i) < way(a) ? i : a));
      this.helping = part.id;
      this.sinceFind = HELP_RIDDLE;
      this.story.mercy(part);
    } else if (old && this.sinceFind > HELP_RIDDLE + HELP_NAME) {
      // Once: then it has said enough until they find something.
      this.sinceFind = -Infinity;
      this.story.mercy(old);
    }
    return true;
  }

  /** The part it is helping them all to. Everybody hears that at once, so they know it is no lie. */
  get helped(): Item | undefined {
    return this.helping < 0 ? undefined : this.world.items[this.helping];
  }

  /** Nobody can keep a part out at sea for ever, whoever they are. A moment back near land does not start it over. */
  private tide(part: Item, dt: number): void {
    const p = this.world.players[part.holder];
    const out = Math.max(0, (this.adrift.get(part.id) ?? 0) + (p && inlandAt(p.x, p.z) < FAR_OUT ? dt : -dt / 2));
    this.adrift.set(part.id, out);
    if (p && out >= SEA_TAKES) this.overboard(p, part);
  }

  /** Out of their hands, and later on the beach nearest to here. */
  private overboard(p: Player, part: Item): void {
    this.adrift.delete(part.id);
    this.taken.add(part.id);
    this.release(p, 0, 0);
    this.physics.takeItem(part.id);
    Object.assign(part, { hot: 0, lost: 6 });
    this.sound('splash', p);
  }

  /** Down he goes, and up where the others are. */
  private sendOff(k: Player): void {
    const to = comeUp(this.world, k, this.rng, this.vigil.found);
    if (!to) return;
    if (k.grip >= 0) this.letGo(k, undefined, false);
    if (k.carry >= 0) this.release(k, 1, 1);
    this.hook = undefined;
    this.lonely = 0;
    this.ground.pull(k, to);
  }

  /** The totem has him (meal.ts): out of all hands and off the floor, and down. */
  swallow(k: Player): boolean {
    const to = spitOut(this.world, k, this.rng);
    if (!to) return false;
    if (k.grip >= 0) this.letGo(k, undefined, false);
    if (k.carry >= 0) this.release(k, 1, 1);
    this.freeFrom(k);
    this.hook = undefined;
    this.lonely = 0;
    this.physics.standUp(k.id);
    k.limp = k.stun = 0;
    this.ground.pull(k, to);
    return true;
  }

  /** The totem stands there now, and nobody can lift it for so long. */
  setDown(item: Item, at: Vec2 & { y: number }, hot: number): void {
    this.putDown(item, at);
    item.hot = hot;
  }

  // --- Tricks -----------------------------------------------------------------------

  /** F, when there is nothing to feed. */
  private canTrick(p: Player): boolean {
    if (p.trick > 0 || p.windup > 0) return false;
    if (p.role === 'killer') return p.carry < 0 && p.grip < 0;
    // With the killer this close, food is better thrown.
    return p.role === 'traitor' && !p.caught && !(p.food > 0 && this.killer && dist(p, this.killer) < 14);
  }

  private trick(p: Player): void {
    if (p.role === 'traitor') {
      const friend = this.nearestPrey(p);
      if (!friend || dist(friend, p) >= 25) {
        if (this.weight.cry(p)) p.trick = TRICKS.whisper;
        return;
      }
      p.trick = TRICKS.whisper;
      this.weight.deed(p, 'tell', friend);
      this.ping(friend, 'reveal');
      return;
    }
    const look = this.world.killerLook;
    if (look === 'junkman') {
      if (this.gimmick.pose(this.world, p)) this.sound('hide', p);
      return;
    }
    p.trick = trickWait(this.world);
    if (look === 'fisherman') {
      this.hook = { aim: p.aim };
      p.windup = HOOK_WINDUP;
      p.cooldown = HOOK_WINDUP + 0.8;
      p.stun = Math.max(p.stun, HOOK_WINDUP);
      this.sound('swing', p);
      return;
    }
    const mine = this.world.items.filter((i) => (look === 'hermit' ? i.kind === 'snare' : i.fake));
    // The one that has been lying about longest is used again.
    const item = mine.sort((a, b) => (this.laid.get(a.id) ?? 0) - (this.laid.get(b.id) ?? 0)).find((i) => i.holder === GONE) ?? mine[0];
    item.holder = ON_GROUND;
    item.hot = item.lost = 0;
    // The Clown's drops out of the smoke at his feet, not past his own eyes.
    if (look === 'clown') {
      Object.assign(item, { hot: 0.25, thrower: p.id, x: p.x - Math.sin(p.aim) * 0.3, y: p.y + 0.35, z: p.z - Math.cos(p.aim) * 0.3 });
      this.physics.placeItem(item.id, item.x, item.y, item.z, 0, 0, 0);
    } else this.launch(item, p, 1.4, 0.5);
    this.laid.set(item.id, this.world.time);
    if (look === 'clown') this.gimmick.wear(this.world, p);
    this.sound(masked(p) ? 'poof' : 'hide', p);
  }

  /** `nose`: found by smell, which the totem can lead astray. */
  nearestPrey(p: Player, nose = false): Player | undefined {
    return this.world.players.filter((q) => q !== p && (!nose || q.grace <= 0) && q.role !== 'killer' && q.status === 'up' && !absent(this.world, q)).sort((a, b) => dist(a, p) - dist(b, p))[0];
  }

  private throwHook(p: Player, { aim }: { aim: number }): void {
    this.hook = undefined;
    if (p.limp > 0) return;
    p.swings++;
    const sin = Math.sin(aim);
    const cos = Math.cos(aim);
    const y = Math.max(p.y, -0.4) + 1.2;
    let far = 0.8;
    let hit: Player | undefined;
    // A runner can cross the sight in the last fifth of a second, once the aim is set.
    // Computers already lead their shot. Give a person half a metre either side.
    const radius = p.bot ? 0.85 : 1.35;
    for (; far < LONG_LINE && !hit; far += 0.3) {
      const at = { x: p.x + sin * far, z: p.z + cos * far };
      if (!lineHolds(p, at.x, at.z, far) || !clearLine({ ...p, y }, at)) break;
      hit = this.world.players.find((q) => q !== p && q.status === 'up' && q.hiding < 0 && q.safe <= 0 && dist(q, at) < radius
        && Math.abs((q.x - at.x) * sin + (q.z - at.z) * cos) < 0.85 && Math.abs(q.y - y + 1.2) < 2.2
        && canTouch(p, q) && clearLine(p, q) && !barred(this.world, p, q));
    }
    // Off an open umbrella it glances.
    if (hit && fendsOff(this, hit, p)) hit = undefined;
    this.events.push({ type: 'hook', x: p.x, y, z: p.z, tx: p.x + sin * far, ty: hit ? hit.y + 0.8 : y, tz: p.z + cos * far, hit: hit?.id ?? -1 });
    this.sound('hook', p);
    if (!hit) return;
    const pull = clamp((dist(hit, p) - 1.8) * 1.75, 0, 18);
    this.sound('hit', hit);
    this.topple(hit, 0.85, -sin * pull, 4.6, -cos * pull);
  }

  private burst(p: Player, stiff?: number): void {
    this.sound(posing(p) ? 'rattle' : 'poof', p);
    this.gimmick.show(p, stiff);
  }

  putAway(item: Item): void {
    this.physics.takeItem(item.id);
    item.holder = GONE;
    // Nor does it wash up later, if it was sinking.
    item.lost = 0;
  }

  /** Caught by one foot in a rope: whatever was in the hands falls. */
  hang(p: Player, seconds: number): void {
    // A friend would hang longer: with a borrowed face the time would tell.
    if (masked(p)) this.burst(p);
    if (p.carry >= 0) this.release(p, 0.6, 1);
    if (p.grip >= 0) this.letGo(p, undefined, false);
    this.hook = p.role === 'killer' ? undefined : this.hook;
    Object.assign(p, { snared: seconds, stun: 0.15, windup: 0, hold: 0, vx: 0, vz: 0 });
  }

  /** Snares close and jokes hop. */
  private tickTraps(): void {
    const w = this.world;
    for (const i of w.items) {
      if (i.holder !== ON_GROUND || i.lost > 0) continue;
      if (i.fake && Math.floor((w.time + i.id) / 3) !== Math.floor((w.time + i.id - TICK) / 3)) {
        this.physics.placeItem(i.id, i.x, i.y + 0.05, i.z, 0, 3.2, 0);
        this.sound('squeak', i);
      }
      if (i.kind !== 'snare' || i.hot > 0) continue;
      const foot = w.players.find((p) => p.role !== 'killer' && !absent(w, p) && p.status === 'up' && p.hiding < 0 && p.limp <= 0 && p.grounded && p.snared <= 0 && dist(p, i) < 0.75 && Math.abs(p.y - i.y) < 0.8);
      if (!foot) continue;
      this.putAway(i);
      foot.snared = SNARE_TIME;
      // He feels the catch even across the island: the trap lights up ready to lay again.
      const hermit = this.killer;
      if (hermit && w.killerLook === 'hermit') hermit.trick = 0;
      foot.vx = foot.vz = 0;
      if (foot.grip >= 0) this.letGo(foot, undefined, false);
      this.sound('snap', foot);
      this.ping(foot, 'reveal');
    }
  }

  /** A friend knocked over somebody who had just robbed the boat. */
  private unmask(p: Player, by: Player | undefined): void {
    if (by) this.weight.wrong(by, p);
    if (p.role !== 'traitor' || p.caught || !this.weight.ripe(p) || by?.role !== 'survivor') return;
    p.caught = true;
    this.weight.caught(p);
  }

  // --- The dead ---------------------------------------------------------------------

  /** Someone down on the ground can still use a bandage. */
  private patchUp(p: Player): void {
    const near = this.world.items.find((i) => i.kind === 'bandage' && i.holder === ON_GROUND && i.lost <= 0 && reach(p, i) < REACH);
    if (!near || p.heldBy >= 0 || p.limp > 0) return;
    this.putAway(near);
    this.standAgain(p, 1);
  }

  private standAgain(p: Player, hp: number): void {
    // Whoever bled out in somebody's arms is not held any more.
    this.freeFrom(p);
    Object.assign(p, { status: 'up', hp, safe: SHIELD_TIME, shield: true, bleed: 0, hold: 0, aid: 0, snared: 0 });
    this.sound('revive', p);
  }

  /** Ghosts throw things about, make the killer jump, and can be seen on the map while they do. */
  private boo(p: Player): void {
    const killer = frightens(this.world, p);
    // Lost on him while he lies there, so it costs nothing either.
    if (p.trick > 0 || (killer && killer.limp > 0)) return;
    const prop = hurls(this.world, p);
    if (prop >= 0) return this.lift(p, prop);
    p.trick = TRICKS.boo;
    p.swings++;
    this.sound('boo', p);
    this.ping(p, 'boo');
    this.world.props.forEach((o, i) => {
      const d = dist(o, p) || 1;
      if (d < 4) this.physics.shove(i, ((o.x - p.x) / d) * 5, 5, ((o.z - p.z) / d) * 5);
    });
    if (!killer) return;
    if (!this.musket.firm(this.world)) killer.stun = Math.max(killer.stun, 0.7);
    killer.windup = 0;
    this.guarded(p, killer);
  }

  /** The nearest loose thing rises beside the ghost, where both it and everybody else can see it. */
  private lift(p: Player, prop: number): void {
    if (this.lifts.has(prop)) return;
    p.trick = HURL.rest;
    p.swings++;
    this.sound('boo', p);
    this.ping(p, 'boo');
    this.thrown.delete(prop);
    this.lifts.set(prop, { by: p.id, left: HURL.lift });
  }

  /** Then it flies where the ghost looks. How far is helped, the direction is not. */
  private lifted(n: number, l: { by: number; left: number }, dt: number): void {
    const p = this.world.players[l.by];
    const o = this.world.props[n];
    if (p.status !== 'ghost' || this.world.players.some((q) => q.grip === n)) return void this.lifts.delete(n);
    const v = this.physics.propVelocity(n);
    const [sin, cos] = [Math.sin(p.aim), Math.cos(p.aim)];
    l.left -= dt;
    if (l.left > 0) {
      const pull = 1 / Math.max(l.left, 0.12);
      // On the side it comes from, so that it never passes before their eyes.
      const side = (o.z - p.z) * sin - (o.x - p.x) * cos > GHOST_EYE ? GHOST_EYE + 1.3 : -1.3;
      const to = { x: p.x - cos * side + sin - o.x, y: p.y + 1.4 - o.y, z: p.z + sin * side + cos - o.z };
      return this.physics.shove(n, to.x * pull - v.x, to.y * pull - v.y, to.z * pull - v.z);
    }
    this.lifts.delete(n);
    const far = hurlFar(this.world, p);
    // Straight ahead of their eyes, which look past their own right shoulder.
    const [dx, dz] = [p.x - cos * GHOST_EYE + sin * far - o.x, p.z + sin * GHOST_EYE + cos * far - o.z];
    const d = Math.max(Math.hypot(dx, dz), 1);
    const time = d / HURL.speed;
    this.physics.shove(n, dx / time - v.x, time * 11 + (p.y + 0.8 - o.y) / time - v.y, dz / time - v.z);
    this.thrown.set(n, { by: p.id, left: 1.6 });
  }

  /** What the dead throw floors the killer. A friend only stumbles, and so does a killer with a borrowed face: it tells no secrets. */
  private haunted(ghost: Player, p: Player, vx: number, vz: number): void {
    if (p.role !== 'killer' || masked(p)) {
      ghost.trick = HURL.friend;
      this.sound('hit', p);
      p.stun = Math.max(p.stun, 0.15);
      p.vx += vx * 0.3;
      p.vz += vz * 0.3;
      return;
    }
    // Only just up again: it bounces off, or several ghosts could hold him.
    if ((this.steady.get(p.id) ?? 0) > 0 || gripped(p)) return;
    this.bonk(p, vx, vz, 0.9);
    this.guarded(ghost, p);
  }

  /** Guarding a friend earns the way back. */
  private guarded(p: Player, killer: Player): void {
    if (!guardedFriend(this.world, killer)) return;
    p.hp++;
    if (p.hp >= scaresFor(this.world.players.length)) this.rise(p, this.graves(), 1);
  }

  /** Where the dead may come back: away from the killer. */
  private graves(): Vec2[] {
    const { killer } = this;
    return this.shuffled(PLACES.filter((q) => q !== DOCK && (!killer || dist(q, killer) > 40)));
  }

  /** At the first of these places with room, looking at open ground on the way to the boat. */
  private rise(p: Player, places: Vec2[], hp: number): void {
    let s: (Vec2 & { y: number }) | undefined;
    // The walking map knows no thin posts and no loose kegs. Whoever is put down in one is pushed out of it, up to a wall.
    const clear = (at: Vec2 & { y: number }) => fits(at, 0.36, 1.7) && !this.world.props.some((o) => dist(o, at) < 1.1 && Math.abs(o.y - at.y) < 2);
    for (const place of places) {
      for (let i = 0; i < 4; i++) if (!(s = spotFor(place, 8, this.rng)) || clear(s)) break;
      if (s && clear(s)) break;
    }
    s ??= this.spotNear(places[0] ?? CAMP, 8);
    const yaw = lookOut(s);
    Object.assign(p, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, trick: 0, grounded: true, limp: 0, stun: 0, emote: 0, tilt: 0 });
    // Whoever died while still tumbling does not get up over there.
    this.physics.standUp(p.id);
    // What it threw while dead hits nobody as if a living hand had thrown it.
    for (const [n, t] of this.thrown) if (t.by === p.id) this.thrown.delete(n);
    this.standAgain(p, hp);
    this.sound('rise', p);
  }

  /** Once, when the moon turns. */
  private raiseTheDead(): void {
    const far = this.graves();
    this.world.players.filter((p) => p.status === 'ghost').forEach((p, i) => {
      // Each at another place.
      const k = i % Math.max(1, far.length);
      this.rise(p, [...far.slice(k), ...far.slice(0, k)], 2);
    });
  }

  // --- The boat -----------------------------------------------------------------

  boatReady(): boolean {
    return this.parts.every((i) => i.holder === IN_BOAT);
  }

  /** How much of the boat is mended, 0 to 1. */
  private get fitted(): number {
    return this.parts.filter((i) => i.holder === IN_BOAT).length / this.parts.length;
  }

  /** After 20 minutes in which nobody has pressed a key or looked round for the last 5. Whoever only watches has none to press. */
  private get deserted(): boolean {
    const { time, players, lesson } = this.world;
    const people = players.filter((p) => !p.bot);
    return time > 1200 && this.untouched > 300 && !lesson && people.length > 0 && people.every((p) => p.status === 'up' || p.status === 'down');
  }

  private aboard(p: Player): boolean {
    return p.role !== 'killer' && (p.status === 'up' || p.status === 'down') && dist(p, BOAT) < ABOARD;
  }

  private sail(): void {
    if (this.world.lesson) return;
    for (const p of this.world.players) {
      if (this.aboard(p)) p.status = 'escaped';
    }
    this.world.sailing = 0;
    this.finish();
  }

  /** Never in a lesson: that is left by its door, and whoever falls there is stood up again. */
  private finish(): void {
    if (this.world.lesson) return;
    this.world.phase = 'over';
    // Or he would be missing from the last picture.
    if (this.killer) this.killer.under = 0;
    this.weight.settle();
    // Nobody wins by calling it off.
    const quitter = this.world.players[this.calledOff];
    if (quitter) quitter.paid = false;
  }
}

export const isPart = (i: { kind: ItemKind }) => (PART_KINDS as readonly string[]).includes(i.kind);
export const isLocked = (i: Item) => i.kind === 'fuel can' && i.stuck > 0;
export const isJammed = (i: Item) => i.kind === 'propeller' && i.stuck > 0;
/** A snare in reach that you have seen: E undoes it. */
export const snareAhead = (w: World, p: Mover) => w.items.find((i) => i.kind === 'snare' && i.holder === ON_GROUND && i.hot <= 0 && reach(p, i) < REACH
  && Math.abs(angleBetween(p.aim, Math.atan2(i.x - p.x, i.z - p.z))) < 0.6);
export const isFood = (i: { kind: ItemKind }) => i.kind === 'coconut' || i.kind === 'fish';

/** Over with somebody still standing, though the engine never ran and nobody got away but by air: called off, or left lying. Nobody wins or loses. */
export const calledOff = (w: Pick<World, 'players' | 'engine' | 'twist'>): boolean => w.engine < 1 && !(w.twist?.name === 'rowboat' && w.twist.rower >= 0)
  && w.players.some((p) => p.role === 'survivor' && p.status === 'up') && w.players.every((p) => p.status !== 'escaped' || p.seat > 0);

/** How many of the crew count as away. `alone`: rowed off without the rest, no win for the crew. Those in the air count once the boat gets away too. */
export function crewAway(players: Player[], alone = -1): number {
  const away = players.filter((q) => q.role === 'survivor' && q.status === 'escaped' && q.id !== alone);
  return away.some((q) => !q.seat) ? away.length : 0;
}

/** Rooms where everybody but the killer counts for this, the traitor too, so that the number is no secret: with six, three have to get away. */
const COUNTED = [6];
export const neededIn = (room: number): number | undefined => (COUNTED.includes(room) ? Math.ceil((room - 1) / 2) : undefined);
/** So many of the crew have to get away, or the killer has won: half of them. */
export const needed = (crew: number, room: number): number => neededIn(room) ?? crew / 2;

/** Who won, worked out the same way in every browser. */
export function didWin(p: Player, players: Player[], alone = -1): boolean {
  const survivors = players.filter((q) => q.role === 'survivor');
  const away = crewAway(players, alone);
  if (p.role === 'survivor') return p.status === 'escaped';
  // The totem keeps its word only to whoever kept theirs.
  return away < needed(survivors.length, players.length) && (p.role === 'killer' || p.paid);
}

/** The hiding spot in reach, or -1. */
export function nearestSpot(p: Vec2 & { y: number }): number {
  let best = 2;
  let found = -1;
  for (let i = 0; i < HIDING_SPOTS.length; i++) {
    const h = HIDING_SPOTS[i];
    // Nearly all of them are far off.
    if (Math.abs(h.x - p.x) > 2 || Math.abs(h.z - p.z) > 2) continue;
    const d = reach(p, h);
    if (d < best) {
      best = d;
      found = i;
    }
  }
  return found;
}
