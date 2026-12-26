/** Everything drawn on top of the 3D view. Pictures first, words only where a picture cannot say it. */
import { offFace, offWords, up } from './render/place';
import './hud.css';
import './first.css';
import { DOT, dotY } from './dot';
import { act } from './acts';
import { face, fetchIcons, icon, pic } from './hud-icons';
import { drawMap, lockSigns, paintIsland, placeIcon } from './hud-map';
import { mapSign } from './map-icons';
import { seatsFor, wakesAt } from './sim/balloon';
import { firstPart, pocketHint, radioRoute, SEAT } from './hud-ways';
import { toLearn } from './nights';
import { PLAIN, waysOut } from './waysout';
import {
  ABOARD, BLEED_TIME, BOAT_REACH, BREATH, IN_BOAT, KILLER_WAIT, ON_GROUND, PART_KINDS, REACH, SHIELD_TIME, TRICKS, atHelm, isPart, neededIn, scaresFor, trickWait,
  type GameEvent, type Item, type KillerLook, type Player, type World, type PingWhy,
} from './sim/game';
import { type Deed } from './settings';
import { MOVED, STANDS } from './sim/bored';
import { FACE_SLIPS, FACE_TIME, FACE_WAIT, SUNK, THINGS, POSED, UNSEEN, WATCHED, Claws, masked, posing, twinOf, watched } from './sim/gimmick';
import { MISS, NEXT_BLOW, STRIKE, unarmed } from './sim/prowl';
import { matchKeys, capFor, capsFor, firstTime, lookSign, met, titleOf, walkKeys, whoIs, type Who } from './who';
import { Lines, type Tip } from './lines';
import { Found, WORDS } from './found';
import { Taken } from './taken';
import { cardFor, deathJoke, helpsGhost, isOpening, type Ending, saysTonight } from './story';
import { BOAT, PIER, PLACES, clamp, clearLine, dist, landHeight, wayOut, type Place, type Vec2 } from './sim/island';
import { victim } from './sim/offer';
import { atWorks, touchFor } from './sim/vaults';
import { NEAR, Fallen } from './fallen';
import { fade } from './fade';
import { did, knows } from './known';
import { lastSeconds, waits } from './seconds';
import { hide, mark } from './still';
import { beating } from './sense';
import { safe } from './safe';
import { AIMS, RUNS, Pose, angleBetween, reach, tooHigh } from './sim/move';
import { REVIVE, frightens, guardedFriend, hunted, inFront, mainOffer, ownOffer, type Offer } from './sim/offer';
import { RAM, gunOf } from './sim/musket';
import { isGadget, pocketOf, type GadgetKind } from './sim/gadgets';
import { farEnd } from './sim/walkie';
import { HOLDS, perchOf, wear } from './sim/trees';
import { omens } from './omen';
import { nightOf } from './deck';
import { tonightStrip } from './tonight';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const LAYOUT = `
  <div id="veil"></div><div id="hunted"></div><div id="hurt"></div>
  <svg id="from" viewBox="-100 -100 200 200" aria-hidden="true"><path d="M-37 -83A91 91 0 0 1 37 -83L25 -76L16 -81L7 -73L0 -80L-7 -73L-16 -81L-25 -76Z"/></svg>
  <div id="marks"></div>
  <div id="cross"><i></i><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28"/><circle id="turn" cx="32" cy="32" r="28" pathLength="1"/></svg><span></span></div>
  <div id="corner"><div id="ways"><i>${mapSign('boat')}</i><div id="goal"></div><b id="seats"></b></div><div id="air"></div><div id="night-row"></div><div id="crew"></div></div>
  <div id="chart"><canvas class="shade"></canvas><canvas id="map"></canvas><div id="redmoon" hidden>${icon('moon')}</div></div>
  <div id="top"><div id="state" role="status"></div><div id="news" role="status"></div><div id="tip" role="status" hidden></div></div>
  <div id="foot"><div id="prompt"></div><div id="hint"></div></div>
  <div id="status"><div id="trick"></div><div id="hearts"></div><div id="bag"></div><div id="pocket"></div><div id="breath"><div id="slow"></div><div id="stamina"><i></i></div></div></div>
  <div id="omens"></div><div id="as" role="status"></div><ul id="mine"></ul>
  <canvas class="shade" hidden></canvas><canvas id="atlas" hidden></canvas>`;

interface Mark extends Vec2 {
  id: string;
  y: number;
  html: string;
  kind: string;
  /** How much time they have, 0 to 1. */
  left?: number;
  /** The sign shows a way round first, not the place itself. */
  round?: boolean;
}

/** One place in the boat or in the basket. */

/** From how near and how far the locked house has its sign, in metres: inside it the riddle speaks for itself. */
const [HOUSE_NEAR, HOUSE_FAR] = [7, 30];

/** Seconds the keys of somebody new stay in the picture once they can move. For the killer, until he is let go. */
const TELL = 8;
/** What calls from there. Whom he only senses has no sign: a heart beats there (sense.ts). */
/** How long a mark stays, in seconds, if not six. */
const STAYS: Partial<Record<PingWhy, number>> = {
  // One line a kind for the pocket.
  redstar: 20,
};
const CALLS: Record<Exclude<PingWhy, 'reveal' | 'cough'>, string> = {
  // The same: its picture.
  redstar: 'flare',
  boat: 'boat', yell: 'totem', boo: 'ghost', shot: 'musket', air: 'balloon', radio: 'radio', flare: 'flame', blast: 'spark', horn: 'horn' };
/** Things a new player learns by doing. Each hint goes away for good once it is done. */
/** For so many seconds a sign shows where a part fell. */
const SHOWN = 7;
/** As story.ts says it. */
const CAUGHT = 'A traitor was caught';
const LESSONS = ['look', 'move', 'run', 'jump', 'wall', 'map', 'throw', 'heavy', 'load', 'aim', 'lamp', 'moon'] as const;
type Lesson = (typeof LESSONS)[number];

/** Their eyes are a moment behind his. */
const SURE = 0.5;

export class Hud {
  private openness = 0;
  /** How far the place you hide in has opened (quiet.ts). */
  opens(much: number): void {
    const now = Math.round(much * 50) / 50;
    if (now !== this.openness) $('hud').style.setProperty('--open', String(this.openness = now));
  }

  /** Where a point in the world is on screen, in CSS pixels. Set by whoever has the camera. */
  see?: (x: number, y: number, z: number) => { x: number; y: number; behind: boolean };

  /** How this match is told on the results screen. */
  ending?: Ending;

  private island?: HTMLCanvasElement;
  private painter?: ReturnType<typeof paintIsland>;
  private pings: { n: number; x: number; z: number; until: number; why: PingWhy }[] = [];
  private marks = new Map<string, HTMLElement>();
  /** Where the totem spat him out, since when, and when he can be back here at the earliest. */
  private spat?: Vec2 & { y: number; since: number; until: number };
  private cache = new Map<string, string>();
  private touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private learned = new Set<string>();
  private open = false;
  private tipUntil = 0;
  private lines = new Lines();
  private drawnAt = 0;
  /** Shown only now, though it was said before: the totem says it now. */
  spoken?: Tip;
  /** A hint waits for a chase to end, but not for ever. */
  private tipLast = 0;
  private ghostFrom = 0;
  /** The whole time the boat waits, and how much of it the ring shows: it runs to a new time instead of jumping. */
  private wait = 0;
  private left = 1;
  private taught = false;
  /** Seen in the boat, and what somebody has just taken out of it. */
  private aboard = new Set<number>();
  private robbed?: { item: number; by: number };
  private hunts = false;
  private newsUntil = 0;
  private heardAt = 0;
  /** Seconds that what the red moon changes is still to be shown, until when that is worth it, and the signs once they stand there. */
  private omenLeft = 0;
  private omenUntil = 0;
  private omen = '';
  private playFrom = 0;
  private hurt = 0;
  private hidFrom = 0;
  private worn = new Map<number, number>();
  private wornAt = 0;
  private woundedUntil = 0;
  private hintFrom = 0;
  private hintRest = 0;
  private goalUntil = 0;
  private crewUntil = 0;
  private bagUntil = 0;
  private trickUntil = 0;
  /** What F did last for the dead, shown until it works again. */
  private haunt = 'ghost';
  private rest: number = TRICKS.boo;
  private waited = 0;
  private jokeFrom = 0;
  private guiding = false;
  private guideUntil = 0;
  private sought?: Item;
  private parts = new Fallen();
  private taken = new Taken();
  /** A theft or a caught traitor I could not be told of, because he was after me. */
  private owed = '';
  /** The boat was leaving, and until when it says that it is not any more. */
  private sailed = false;
  private stoppedUntil = 0;
  private hinted?: Lesson;
  /** Never yet walked or looked round: what a phone shows on both halves of the screen (touch.ts). */
  first = { look: false, move: false };
  /** And what it shows at one button (touch.ts). */
  teaches = '';
  /** In hiding, with little breath left. */
  private gasp = false;
  /** Somebody wants to walk, whether they get anywhere or not (input.ts). */
  pushes = false;
  /** Where the camera looks, before aiming over the shoulder corrects for distance. */
  mapYaw?: number;
  /** For how long somebody has walked against something. */
  private stuck = 0;
  /** Seconds since the last picture. */
  private lately = 0;
  private novice = false;
  private firstUntil = 0;
  private turnedBy = 0;
  private aimed?: number;
  private from = 0;
  private near = 0;
  private beat = 0;
  private struck = 0;
  /** Where the dot was last (dot.ts). */
  private high = 0;
  /** A throw or a shot would hit him now (render/aiming.ts). */
  sure = false;
  private threw = -9;
  private bag = 0;
  private hisLimp = 0;
  private winded = 0;
  private slowUntil = 0;
  private frame = 0;
  private walked = 0;
  private lastHp: number[] = [];
  private lay = 0;
  private friends = '';
  private last?: Vec2;
  private told?: Place;
  private wasRed = false;
  private killer = 'fisherman';
  private name = '';
  private found = new Found();
  /** News not shown yet, how many noises there were, and when I last fell or got up. */
  private heard = '';
  private rung = 0;
  private was: Player['status'] = 'up';
  /** Who I am for the first time, and whether my trick has been ready yet. */
  private fresh?: Who;
  private telling = false;
  private callUntil = 0;
  /** His button calls him to lie down (sim/nook.ts). */
  calls = false;
  /** Since when he stands hidden among the plants, on the match's clock. */
  private lurkFrom = -1;
  private turned = -9;

  constructor() {
    $('hud').innerHTML = LAYOUT;
    fetchIcons();
    try {
      this.learned = new Set(JSON.parse(localStorage.getItem('learned') ?? '[]') as string[]);
    } catch { /* A broken note only means the hints show again. */ }
    // Who walked before looking was a lesson knows both.
    if (this.learned.has('move')) this.learned.add('look');
    if (this.learned.has('map')) this.learned.add('lamp');
    // On a phone, tap the small map for the big one, and tap again to close it.
    // A look around that only begins there is no tap.
    let tap = { x: 0, y: 0, when: -1e9 };
    $('chart').addEventListener('pointerdown', (e) => (tap = { x: e.clientX, y: e.clientY, when: e.timeStamp }));
    addEventListener('pointerdown', () => (this.open = false), true);
    $('chart').addEventListener('pointerup', (e) => {
      if (this.touch && e.timeStamp - tap.when < 400 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 12) this.open = true;
    });
  }

  /** `plain`: the tutorial, or somebody who only looks on. */
  begin(me: Player, killer: string, plain = false, room = 0): void {
    const who = whoIs(me.role, killer);
    this.fresh = !plain && firstTime(who) ? who : undefined;
    this.telling = false;
    this.novice = !this.learned.has('move');
    this.firstUntil = this.stuck = 0;
    this.aimed = undefined;
    this.callUntil = 0;
    this.lurkFrom = -1;
    this.set('mine', this.fresh && !this.touch ? matchKeys(this.fresh) : '');
    this.set('as', '');
    $('card').dataset.art = me.role === 'killer' ? killer : me.role;
    this.island = this.painter = undefined;
    this.frame = 0;
    this.killer = killer;
    this.name = me.name;
    this.pings = [];
    this.tipLast = this.ghostFrom = this.wait = 0;
    this.left = 1;
    this.taught = this.hunts = false;
    this.aboard.clear();
    this.robbed = undefined;
    this.bagUntil = this.trickUntil = this.jokeFrom = 0;
    this.goalUntil = this.crewUntil = this.hintRest = this.woundedUntil = 0;
    this.lines.begin();
    this.drawnAt = 0;
    this.spoken = undefined;
    this.tipUntil = this.newsUntil = this.omenLeft = this.omenUntil = this.playFrom = 0;
    this.omen = '';
    this.hurt = this.near = this.struck = this.winded = this.walked = this.slowUntil = 0;
    this.lastHp = [];
    this.guideUntil = 0;
    this.guiding = !plain && me.role === 'survivor' && toLearn() > 0;
    this.sought = undefined;
    this.parts.begin();
    this.taken.begin();
    this.owed = '';
    this.sailed = false;
    this.stoppedUntil = 0;
    this.lay = 0;
    this.friends = '';
    this.last = this.told = undefined;
    this.wasRed = this.open = false;
    this.marks.forEach((m) => m.remove());
    this.marks.clear();
    this.spat = undefined;
    $('tip').hidden = true;
    this.set('news', '');
    this.heard = '';
    this.was = 'up';
    this.turned = -9;
    this.hinted = undefined;
    this.hintFrom = 0;
    this.cache.delete('carrying');
    $('hud').dataset.role = me.role;
    // These only the last part itself takes away again: whoever is somebody else now would keep them for the whole match.
    $('hud').classList.remove('whisper', 'calling');
    $('trick').className = '';
    this.ending = undefined;
    const words = [
      titleOf(who),
      cardFor(me.role === 'killer' ? (killer as KillerLook) : me.role, room),
    ];
    const [title, text] = $('card').children as unknown as [HTMLElement, HTMLElement];
    title.textContent = words[0];
    title.className = me.role;
    text.textContent = this.touch ? words[1].replace('Press F', 'Tap the prompt') : words[1];
  }

  /** True for a line that waits its turn: it is said when it is shown (`spoken`). */
  event(e: GameEvent, time: number): boolean {
    if (e.type === 'tip') {
      if (this.lines.held(e, time, this.playFrom > 0 || !!$('hud').dataset.night, !!$('tip').hidden)) return true;
      this.say(e, time);
    } else if (e.type === 'end') this.ending = e;
    else if (e.type === 'news') {
      // What a picture says already needs no words: the red moon, the countdown, the ticks on the parts, the faces of friends.
      if (/blood moon|boat (leaves|is)|fitted|is down$|is a ghost$/i.test(e.text)) return false;
      this.heard = e.text;
      this.heardAt = time;
    } else if (e.type === 'ping') {
      // The same noise from the same place is one mark that lasts longer.
      this.pings = this.pings.filter((q) => q.why !== e.why || (e.why !== 'boat' && dist(q, e) > 15));
      this.pings.push({ n: ++this.rung, x: e.x, z: e.z, why: e.why, until: time + (STAYS[e.why] ?? 6) });
    }
    return false;
  }

  /** The totem talks. What it talks about is drawn next to the words and lights up on the map. */
  private say({ text, about, place: name, mood, by, aside }: Tip, time: number, waited = false): void {
    const place = PLACES.find((p) => p.name === name);
    // Words that point at nothing are small talk: never while the killer is close, and now and then at most.
    const justDied = this.was === 'ghost' && time - this.turned < 8 && deathJoke(text);
    // News held back while I was down would cover the whole joke.
    if (justDied) this.newsUntil = 0;
    if (!justDied && !place && !about && !by && !$('hud').dataset.night && !saysTonight(text) && !helpsGhost(text) && !(waited && isOpening(text))) {
      if (this.was !== 'up' || this.near > 0.02 || time < this.jokeFrom || (time < this.tipUntil && !$('tip').hidden)) return;
      this.jokeFrom = time + 30;
    }
    if (waited) this.jokeFrom = time + 30;
    // The place stands in the sentence as its sign on the map, once.
    const words = place ? safe(text).replace(safe(place.name), `<b>${placeIcon(place)}${safe(place.name)}</b>`) : safe(text);
    const tip = $('tip');
    const angry = mood === 3 || about === 'yell' ? 'angry ' : '';
    tip.innerHTML = `${by ? '' : `<i>${icon(`${angry}totem`)}${aside ? icon(`${angry}shifty totem`) : ''}</i>`}<p>${words}</p>`;
    tip.dataset.by = by ?? 'totem';
    tip.dataset.mood = String(mood ?? 1);
    tip.classList.toggle('yell', about === 'yell');
    tip.classList.toggle('aside', !!aside);
    tip.hidden = false;
    this.told = place;
    // The riddle of a duel is all they have to go by: it stands longer.
    this.tipUntil = time + 2.4 + text.length * 0.06 + (document.body.classList.contains('dueling') && isOpening(text) ? 4 : 0);
    this.tipLast = time + 20;
  }

  /** True when it really changed. */
  private set(id: string, html: string): boolean {
    if (this.cache.get(id) === html) return false;
    this.cache.set(id, html);
    $(id).innerHTML = html;
    return true;
  }

  private done(lesson: Lesson): void {
    if (this.learned.has(lesson)) return;
    this.learned.add(lesson);
    localStorage.setItem('learned', JSON.stringify([...this.learned]));
  }

  /** A few milliseconds of the map in every frame, fewer once the card is gone and people run about. */
  private paint(): void {
    this.painter ??= paintIsland();
    for (const from = performance.now(); performance.now() - from < ($('card').hidden ? 3 : 5);) {
      const step = this.painter.next();
      if (step.value === 'wait') return;
      if (!step.done) continue;
      this.island = step.value;
      return;
    }
  }

  /** `faces`: with the killer as a friend while he looks like one. The cross would stay shut on him alone. */
  update(world: World, me: number, time: number, dt: number, wide: boolean, ready: boolean, faces = world): void {
    const p = world.players[me];
    const hud = $('hud');
    const showing = world.phase !== 'reveal' && ready;
    hide($('card'), showing);
    this.frame++;
    const painting = !this.island && this.frame > 4;
    if (painting) this.paint();
    if (!showing) return;
    this.playFrom ||= time;
    if (this.fresh) met(this.fresh);
    // Nobody reads what only they can do before they can walk.
    const first = !this.learned.has('look') || !this.learned.has('move');
    if (first) this.firstUntil = time;
    hud.classList.toggle('starting', first && !world.lesson);
    // A new survivor sees each key on the thing it is for, with its word (render/interact.ts), and not all of them at once.
    this.telling = !this.touch && !!this.fresh && !first && !(this.novice && p.role === 'survivor') && p.status === 'up' && world.phase === 'play' && (time - Math.max(this.playFrom, this.firstUntil) < TELL || (p.role === 'killer' && world.killerWait > 0));
    hud.classList.toggle('telling', this.telling);
    // The row has gone before the next key comes in its place.
    if (this.telling) this.hintRest = Math.max(this.hintRest, time + 2);
    // First only the goal, large, in the middle. The totem and the rest wait their turn.
    const since = time - this.playFrom;
    const opening = p.role !== 'killer' && p.status === 'up' && p.hp === 3 && p.carry < 0 && p.hiding < 0 && !world.bloodMoon && world.sailing <= 0 && this.near < 0.1 && !world.players.some((q) => q.status === 'down') && since < (world.duel ? 1.5 : 4);
    hud.classList.toggle('opening', opening);
    // In your first match the boat's sign stays beside its parts.
    hud.classList.toggle('newcomer', !!this.fresh && p.role !== 'killer');
    // Chased, only what saves you is on screen. Words wait until it is over.
    const killer = p.role === 'killer' ? undefined : world.players.find((q) => q.role === 'killer');
    // Nor may they ever sit in front of him.
    const faced = !!killer && p.status === 'up' && dist(killer, p) < 24 && Math.abs(angleBetween(p.aim, Math.atan2(killer.x - p.x, killer.z - p.z))) < 0.9;
    // Nor over the hunt, when I am him.
    const hunting = p.role === 'killer' && world.players.some((q) => q !== p && q.status === 'up' && q.hiding < 0 && dist(q, p) < 20);
    const chased = faced || hunting || this.near > (hud.classList.contains('chased') ? 0.03 : 0.1);
    hud.classList.toggle('chased', chased);
    // What everybody has to know has the top to itself, and somebody new learns one key at a time.
    const busy = !!this.cache.get('state') || !!this.cache.get('hint');
    // Not `busy`: that name draws loading dots.
    hud.classList.toggle('engaged', busy);
    hud.classList.toggle('teaching', !!this.cache.get('hint'));
    if (busy && this.newsUntil > time) this.newsUntil += dt;
    // By the clock on the wall: on a slow page `dt` is cut short, and the line would be gone too soon.
    const passed = Math.min(1, Math.max(0, time - (this.drawnAt || time)));
    this.drawnAt = time;
    const read = !$('tip').hidden;
    if (opening || chased || busy) {
      if (read && time < this.tipLast) this.tipUntil += passed;
    }
    // One thing to read at a time: the totem waits for the news.
    else if (this.newsUntil > time && read) this.tipUntil += passed;
    hud.classList.toggle('told', this.newsUntil > time);
    if (opening) this.goalUntil = this.hintRest = time + 6;
    // What changed in the corner while I ran is still to be seen afterwards.
    if (chased && this.goalUntil > time) this.goalUntil += passed;
    if (chased && this.crewUntil > time) this.crewUntil += passed;
    if (time > this.tipUntil) {
      hide($('tip'), true);
      this.told = undefined;
    }
    let quiet = false;
    // One breath between two lines. Whoever lies there or is hunted has other worries: it waits.
    if (time > this.tipUntil + 0.5 && p.status === 'up' && !chased && !busy && !opening && this.newsUntil <= time) {
      this.spoken = this.lines.next(time, world.phase !== 'play' || world.sailing > 0 || world.bloodMoon);
      if (this.spoken) this.say(this.spoken, time, true);
      else if (p.hiding < 0 && this.lines.idle) {
        this.explain(world, p, time);
        quiet = time > this.tipUntil;
      }
    }
    for (const i of world.items) {
      if (!isPart(i)) continue;
      if (i.holder === IN_BOAT) this.aboard.add(i.id);
      else if (this.aboard.delete(i.id) && i.holder >= 0) this.robbed = { item: i.id, by: i.holder };
    }
    if (time > this.newsUntil || world.sailing > 0) this.set('news', '');
    if (p.status !== this.was) this.turned = time;
    this.was = p.status;
    if (this.owed && !chased) {
      if (!this.heard && this.newsUntil <= time && (this.owed === CAUGHT || world.items.some((i) => isPart(i) && i.holder !== IN_BOAT && this.owed.includes(i.kind)))) this.heard = this.owed;
      if (this.newsUntil <= time) this.owed = '';
    }
    // But who is back from the dead is worth knowing after the hunt too: a shout brings somebody back only while he hunts.
    const risen = world.players.find((q) => this.heard === `${q.name} is back`);
    const keep = chased && time - this.heardAt < 30 && (risen ? risen !== p && risen.status === 'up' : this.heard === 'The dead are back');
    if (this.heard && !keep) {
      // The corner still shows a theft. Of a caught traitor nothing else is left to see.
      if (chased && (this.heard === CAUGHT || (/out of the boat$/.test(this.heard) && this.owed !== CAUGHT))) this.owed = this.heard;
      // I know that I am back, or awake. Old news is no news: it does not wait for the end of a chase.
      const mine = (this.heard.startsWith(`${this.name} `) && time - this.turned < 1) || (/awake/i.test(this.heard) && (p.role === 'killer' || p.status === 'ghost'));
      // Once the boat runs there is only the boat.
      if (!mine && !chased && world.sailing <= 0) {
        // The parts have their picture in the corner, which grows for this.
        const about = risen ? face(risen.look) : newsIcon(this.heard, this.killer);
        this.set('news', `${about ? pic(about) : ''}<span>${safe(this.heard)}</span>`);
        this.newsUntil = time + 4;
      }
      this.heard = '';
    }
    mark(hud, 'state', p.status === 'up' && p.hiding >= 0 ? 'hiding' : p.status);

    this.danger(world, p, dt);
    this.parts.update(world, p, time);
    this.taken.update(world, p);
    this.prizes(world, p, time);
    this.goals(world, p, time);
    this.crew(world, p, time);
    this.body(world, p, time, dt);
    this.set('prompt', prompt(world, p));
    const helped = this.aim(world, p, dt, faces);
    this.state(world, p, time, dt, helped, faces);
    // Both hands on a friend: only the ring, and who else is down.
    const does = mainOffer(world, p);
    $('hud').classList.toggle('helping', does?.does === 'heart' && (does.share ?? 0) > 0);
    this.lately = dt;
    this.hints(world, p, world.items[p.carry]?.kind === 'battery', time, wide || this.open);
    this.sought = this.guiding && !chased && !first && !this.telling && !atWorks(p) && !world.players.some((q) => q.status === 'down')
      ? firstPart(world, p, this.sought?.id) : undefined;
    this.placeMarks(world, p, time);

    const big = wide || this.open;
    // Leave the first boat directions a few seconds to themselves, including the frame they appear.
    if (quiet && !big && time > this.guideUntil && world.phase === 'play' && !world.lesson && !hud.dataset.night
      && !world.duel && !world.bloodMoon && !world.sailing && !knows('totem-hunger') && time - this.playFrom > (p.food ? 8 : 26)) {
      this.say((this.spoken = { type: 'tip', to: p.id, text: "Feed me a coconut. I lie less when I'm full.", about: 'totem' }), time);
      did('totem-hunger', true);
    }
    hide($('atlas'), !big);
    hide($('atlas').previousElementSibling as HTMLElement, !big);
    hud.classList.toggle('mapped', big);
    if (this.island && !painting && this.frame % 2) {
      const pins = [...this.parts.fell.keys()];
      if (big && this.sought && !this.parts.fell.has(this.sought.id)) pins.push(this.sought.id);
      drawMap($(big ? 'atlas' : 'map'), this.island, world, p, time, big, this.pings, this.told, this.calm.matches, pins, this.taken.secret, this.found.signs(), this.mapYaw);
    }
  }

  /** What a place has that no other has: said the first time you ever see one, and never while there is something else to read or to run from. */
  private prizes(world: World, p: Player, time: number): void {
    const kind = this.found.update(world, p);
    if (!kind || world.phase !== 'play' || world.lesson || p.status !== 'up' || this.near > 0.02 || !$('tip').hidden || this.newsUntil > time) return;
    // Where the line would not be seen, it is not used up either.
    if (['opening', 'chased', 'engaged', 'mapped'].some((c) => $('hud').classList.contains(c))) return;
    this.found.told(kind);
    this.say({ type: 'tip', to: p.id, text: WORDS[kind], about: 'hunter' }, time);
    $('tip').querySelector('i')!.innerHTML = icon(kind);
  }

  /** Only what moves with the picture: the signs over places and people. */
  follow(world: World, me: number, time: number): void {
    if (this.marks.size && $('card').hidden) this.placeMarks(world, world.players[me], time);
  }

  // --- Danger ---------------------------------------------------------------------

  private danger(world: World, p: Player, dt: number): void {
    const killer = world.players.find((q) => q.role === 'killer');
    const hp = this.lastHp[p.id] ?? p.hp;
    if (p.hp < hp) {
      this.hurt = 1;
      // Clockwise from straight ahead. Yaw grows to the left.
      this.from = killer ? -angleBetween(p.aim, Math.atan2(killer.x - p.x, killer.z - p.z)) : 0;
    }
    // The killer is knocked over: the same arc shows where it came from.
    if (p.role === 'killer' && p.limp > 0.4 && this.lay <= 0 && Math.hypot(p.vx, p.vz) > 0.5) {
      this.hurt = 1;
      this.from = -angleBetween(p.aim, Math.atan2(-p.vx, -p.vz));
    }
    this.lay = p.limp;
    this.struck = Math.max(0, this.struck - dt * 2.5);
    if (p.role === 'killer' && world.players.some((q) => q.hp < (this.lastHp[q.id] ?? q.hp))) this.struck = 1;
    // What I threw a moment ago, and there he goes.
    if (p.food < this.bag) this.threw = world.time;
    this.bag = p.food;
    const limp = killer && p.role !== 'killer' ? killer.limp : 0;
    if (limp > 0 && this.hisLimp <= 0 && world.time - this.threw < 1.8) this.struck = 1;
    this.hisLimp = limp;
    this.lastHp = world.players.map((q) => q.hp);
    this.hurt = Math.max(0, this.hurt - dt * 0.75);
    fade($('hurt'), this.hurt * 1.4);
    fade($('from'), this.hurt * 2);
    $('hud').classList.toggle('hurting', this.hurt > 0);
    if (this.hurt > 0) $('from').style.transform = `rotate(${this.from}rad)`;

    const close = killer && killer !== p && p.status === 'up' && world.killerWait <= 0 ? clamp(1 - (dist(killer, p) - 4) / 16, 0, 1) : 0;
    this.near += (close - this.near) * Math.min(1, dt * 4);
    this.beat += dt * (1 + this.near * 1.2);
    // Two thumps and a rest, like a heart.
    const t = this.beat % 1;
    const thump = this.calm.matches ? 0.5 : Math.max(Math.exp(-(((t - 0.1) / 0.07) ** 2)), 0.7 * Math.exp(-(((t - 0.36) / 0.08) ** 2)));
    fade($('hunted'), this.near < 0.02 ? 0 : this.near * (0.55 + 0.45 * thump));
  }

  // --- What to find, and who is still around --------------------------------------------

  private goals(world: World, p: Player, time: number): void {
    const parts = world.items.filter(isPart);
    const ready = parts.every((i) => i.holder === IN_BOAT);
    const slot = (i: Item) => {
      const holder = p.role === 'killer' ? undefined : world.players[i.holder];
      const state = i.holder === IN_BOAT ? 'fitted' : holder ? 'carried' : p.role !== 'killer' && this.parts.handled.has(i.id) && i.lost <= 0 ? 'dropped' : 'missing';
      const badge = i.holder === IN_BOAT ? `<b>${icon('tick')}</b>` : this.taken.secret.has(i.id) ? '<b class="who unknown">?</b>' : holder ? `<b class="who">${holder === p ? pic('take') : icon(face(holder.look))}</b>` : state === 'dropped' ? `<b class="lies">${pic('drop')}</b>` : '';
      return `<div class="slot ${state}" role="img" aria-label="${safe(i.kind)}: ${state}">${icon(state === 'missing' ? `no ${i.kind}` : i.kind)}${badge}</div>`;
    };
    if (this.set('goal', parts.map(slot).join('')) && (p.role !== 'killer' || time - this.playFrom > 1)) this.goalUntil = Math.max(this.goalUntil, time + 7);
    // Only when something changes or the boat is close by. The big map has them too. In your first match they stay: they are all you know.
    const matters = !ready && ((!!this.fresh && p.role !== 'killer') || dist(p, BOAT) < BOAT_REACH * 2);
    $('goal').classList.toggle('quiet', p.status !== 'up' || (!matters && time > this.goalUntil));
    $('goal').classList.toggle('gone', world.sailing > 0);
    $('goal').classList.toggle('many', parts.length > 3);
    // The second way out: so many parts, then the radio, and one or two fit in. Nothing the corner and the radio's own sign do not say.
    const { out } = world;
    // How many each of the two takes: only tonight is there a difference.
    const crew = world.players.filter((q) => q.role !== 'killer').length;
    this.set('seats', out ? SEAT.repeat(crew) : '');
    $('seats').classList.toggle('two', crew > 4);
    // The balloon has its own row.
    this.set('night-row', out && nightOf(world) === 'balloon' ? '' : tonightStrip(world));
    const route = out && !out.left ? radioRoute(seatsFor(world.players.length), out.on ? undefined : wakesAt(world.items), !!out.broken, !!out.comes) : '';
    if (this.set('air', route) && out && p.role !== 'killer') this.goalUntil = Math.max(this.goalUntil, time + 7);
    // Both ways out come and go together, so one sees that there are two.
    const by = waysOut(world).some((w) => w.id === 'air' && dist(p, w.at) < PLAIN);
    $('air').classList.toggle('quiet', p.status !== 'up' || world.sailing > 0 || (!by && $('goal').classList.contains('quiet')));
  }

  /** Where a friend's little portrait is: their face grows out of it. */
  portrait(id: number): DOMRect | undefined {
    return $('crew').querySelector(`[data-id="${id}"]`)?.getBoundingClientRect();
  }

  private crew(world: World, p: Player, time: number): void {
    const others = world.players.filter((q) => q !== p && q.role !== 'killer');
    // Friends show when something happens to one of them, and while the big map is open.
    // Who is down hangs over them already, with the time they have left.
    $('crew').classList.toggle('quiet', time > this.crewUntil || world.sailing > 0);
    this.set('crew', others.map((q) => {
      const left = Math.round((q.bleed / BLEED_TIME) * 20) * 5;
      const inside = q.status === 'ghost' ? pic('ghost') : icon(face(q.look));
      const badge = q.status === 'down' ? `<b>${icon('plus')}</b>` : q.status === 'escaped' ? `<b class="ok">${icon('tick')}</b>` : '';
      return `<div class="face ${q.status}" data-id="${q.id}" role="img" aria-label="${safe(q.name)}: ${q.status}" style="--left:${q.status === 'down' ? left : 100}%">${inside}${badge}</div>`;
    }).join(''));
    const now = others.map((q) => (q.status === 'down' && q.heldBy < 0 ? 'up' : q.status)).join();
    if (now !== this.friends && this.friends) this.crewUntil = time + 6;
    this.friends = now;
  }

  /** My voice comes out of the other walkie-talkie. */
  onAir = false;
  /** The one thing in the pocket, and its key until you know it. */
  private pocket(world: World, p: Player): void {
    // On the ground one can still call.
    const item = p.status === 'up' || (p.status === 'down' && this.onAir) ? pocketOf(world, p) : undefined;
    const air = item?.kind === 'walkie' && this.onAir;
    // It has left the pocket and runs, or it is switched on: so that is what the key is for.
    // Whoever has the other walkie-talkie.
    const friend = item?.kind === 'walkie' ? world.players[farEnd(world, p.id)?.who ?? -1] : undefined;
    const was = world.items[this.kept];
    if (was && isGadget(was) && ((p.using > 0 && !this.used) || (p.gadget !== this.kept && was.stuck > 0))) did(`pocket ${was.kind}`);
    if (item && p.gadget !== this.kept) this.pickedUntil = world.time + 4;
    this.kept = p.gadget;
    this.used = p.using > 0;
    const teach = item && !this.touch && (world.time < this.pickedUntil || !knows(`pocket ${item.kind}`));
    const hint = teach ? capFor('KeyR') + `<span>${pocketHint[item.kind as GadgetKind]}</span>` : '';
    this.set('pocket', item ? icon(air ? 'walkie on' : item.kind) + hint + (friend ? `<b>${icon(face(friend.look))}</b>` : '') : '');
    $('pocket').classList.toggle('on', p.using > 0 && (item?.kind !== 'walkie' || air));
  }
  private pickedUntil = 0;
  private kept = -1;
  private used = false;

  private body(world: World, p: Player, time: number, dt: number): void {
    const alive = p.status === 'up';
    // Full and well: nothing to say.
    if (p.hp < 3) this.woundedUntil = time + 3;
    // The dead win theirs back one fright at a time, and see all along how many are missing.
    const dead = p.status === 'ghost' && world.phase === 'play';
    $('hearts').classList.toggle('dead', dead);
    const shield = alive && p.shield && p.safe > 0;
    $('hearts').classList.toggle('well', !dead && !shield && time > this.woundedUntil);
    hide($('hearts'), p.role === 'killer' || !(alive || dead));
    const hearts = Array.from({ length: dead ? scaresFor(world.players.length) : 3 }, (_, i) => `<i class="${dead ? (i === p.hp - 1 ? 'won' : '') : i === 0 && p.hp === 1 ? 'last' : ''}">${icon(i < p.hp ? 'heart' : 'no heart')}</i>`).join('');
    let path = hearts;
    if (dead) {
      const killer = frightens(world, p);
      const friend = killer && guardedFriend(world, killer);
      const ready = killer && friend && p.trick <= 0 && killer.limp <= 0;
      const badge = ready ? icon('tick') : killer && !friend ? icon('missing') : '';
      const who = friend && friend.hiding < 0 ? icon(face(friend.look)) : pic('people');
      const key = this.touch ? '' : capFor('KeyF');
      path = `<span class="scare ${ready ? 'ready' : killer && !friend ? 'alone' : ''}">${key}${pic('ghost')}${icon(face(this.killer))}<b>${who}${badge}</b></span><em>${pic('next')}</em>${hearts}<em>${pic('next')}</em><i>${icon(face(p.look))}</i>`;
    } else if (shield) path = `<i class="shield" style="--left:${Math.ceil(p.safe / SHIELD_TIME * 20) * 5}%">${icon('shield')}</i>${hearts}`;
    this.set('hearts', path);
    // Food shows when it changed, and when it can win a heart back.
    const gun = p.role === 'killer' ? undefined : gunOf(world, p);
    // It fills up while you load.
    const rammed = Math.floor(clamp((p.ram - 0.4) / RAM, 0, 1) * 6);
    const filled = rammed ? `<circle cx="24" cy="24" r="${rammed * 2.4}" fill="#aab4bb" stroke="none"/>` : '';
    // The key hangs on it until you have thrown it at him twice. In a chase it is what may save you, so it stays.
    const key = p.food > 0 && p.role === 'survivor' && !this.touch && !knows('lob') ? capFor('KeyF') : '';
    const saves = p.food > 0 && p.role !== 'killer' && this.near > 0.03;
    $('bag').classList.toggle('saves', saves);
    if (this.set('bag', alive ? icon('coconut').repeat(clamp(p.food, 0, 9)) + key + (gun ? (gun.loaded ? icon('ball') : icon('no ball').replace('</svg>', `${filled}</svg>`)) : '') + pic('powder').repeat(clamp(p.powder, 0, 9)) : '')) this.bagUntil = time + 6;
    $('bag').classList.toggle('rest', !saves && p.hp === 3 && (time > this.bagUntil || (p.carry >= 0 && !gun)));
    this.pocket(world, p);
    // Breath: spent by running, and by staying in a cupboard for too long.
    if (p.hiding < 0) this.hidFrom = time;
    // Up a tree it is the bough that gives out.
    if (time < this.wornAt || time > this.wornAt + 9) this.worn.clear();
    else wear(this.worn, world.players, time - this.wornAt);
    this.wornAt = time;
    const breath = perchOf(p.hiding) ? 1 - (this.worn.get(p.hiding) ?? 0) / HOLDS : p.hiding >= 0 ? clamp(1 - (time - this.hidFrom) / BREATH, 0, 1) : p.stamina / 100;
    this.winded = breath < 0.99 ? 1 : Math.max(0, this.winded - dt);
    const bar = $('stamina');
    bar.classList.toggle('used', alive && this.winded > 0);
    bar.classList.toggle('tired', p.tired || breath < 0.25);
    bar.classList.toggle('spent', p.tired && p.hiding < 0);
    bar.classList.toggle('bough', !!perchOf(p.hiding));
    (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${breath})`;
    // Why it goes no faster: what is in my arms, or no breath left.
    const drags = p.carry >= 0 ? world.items[p.carry].kind : '';
    const slowed = alive && p.role !== 'killer' && p.hiding < 0 && p.speed > 3 && (!!drags || p.tired);
    if (slowed) this.slowUntil = time + 1;
    const cough = alive && p.hiding >= 0 && breath < 0.25;
    $('slow').classList.toggle('on', cough || (alive && p.role !== 'killer' && time < this.slowUntil));
    this.gasp = cough;
    if (cough) this.set('slow', pic('noise'));
    else if (slowed) this.set('slow', icon(p.tired ? 'breath' : drags));
    $('slow').classList.toggle('out', p.tired);

    // What F does for you, filling up until it works again.
    // A ghost has only this one, so it is big and in the middle until they know it.
    if (p.role === 'killer') return this.gimmick(world, p, alive, time);
    const trick = p.status === 'ghost' ? 'boo' : !alive ? '' : p.role === 'traitor' && !p.caught ? 'whisper' : '';
    const lesson = trick === 'boo' ? 'ghost' : 'lie';
    // The dead wait longer after some deeds than after others, so the ring runs over the wait they really have.
    if (p.trick > this.waited + 0.5) this.rest = p.trick;
    this.waited = p.trick;
    const full = trick ? Math.round((1 - clamp(p.trick / (trick === 'boo' ? this.rest : TRICKS[trick]), 0, 1)) * 25) * 4 : 0;
    const cry = trick === 'whisper' && !victim(world, p);
    if (trick === 'boo' && full === 100) this.haunt = ownOffer(world, p)?.does ?? 'ghost';
    this.set('trick', trick && `<div class="${full < 100 ? 'wait' : ''}" style="--full:${full}%"><span>${pic(trick === 'boo' ? this.haunt : cry ? 'scream' : face(this.killer))}</span></div>${this.touch || knows(lesson) ? '' : capFor('KeyF')}`);
    if (full < 100) this.trickUntil = time + 2;
    // It fills up again, or it would work on somebody right now. One key at a time: what hangs on somebody comes first.
    const own = full === 100 ? ownOffer(world, p) : undefined;
    const near = trick === 'boo' ? full === 100 && !knows('ghost') : own && (own.on.kind !== 'self' || own.dark || world.players.some((q) => q !== p && q.status === 'up' && q.hiding < 0 && dist(q, p) < 25));
    $('trick').classList.toggle('dead', trick === 'boo' && !knows('ghost'));
    $('trick').classList.toggle('lit', !!near);
    this.teachLie(world, own, time);
    $('trick').classList.toggle('rest', (!near && time > this.trickUntil) || signs());
  }

  private claws = new Claws();
  /** He lay there when he woke (doze.ts): he is shown the key for it, until he is up. */
  private dozed = false;
  /** The killer's own trick stays in its corner: filling, ready, or at work, and then what he passes for and what ends it. */
  private gimmick(world: World, p: Player, alive: boolean, time: number): void {
    const look = world.killerLook;
    const worn = masked(p);
    const lies = posing(p) ? THINGS[p.guise! - POSED] : '';
    const share = worn ? (p.trick - FACE_WAIT + FACE_TIME) / FACE_TIME : Math.min(1 - p.trick / trickWait(world), 1 - world.killerWait / KILLER_WAIT);
    const full = Math.round(clamp(share, 0, 1) * 25) * 4;
    const ready = !worn && !lies && p.trick <= 0 && !unarmed(world, p);
    const picture = worn ? icon(face(p.guise!)) : pic(lies || { fisherman: 'hook', clown: 'mask', hermit: 'snare', junkman: 'battery' }[look]);
    this.set('trick', alive ? `<div class="${ready ? '' : 'wait'}" style="--full:${full}%"><span>${picture}</span></div>${look === 'junkman' && ready && watched(world, p) ? `<em>${pic('eye')}</em>` : ''}${worn ? '' : capFor('KeyF')}` : '');
    const box = $('trick');
    box.classList.remove('dead', 'rest');
    box.classList.toggle('worn', worn || !!lies);
    box.classList.toggle('slips', worn && share < 1 - FACE_SLIPS / FACE_TIME);
    box.classList.toggle('lit', ready && (look === 'junkman' ? !watched(world, p) : !!ownOffer(world, p)));
    // His hands are full.
    box.classList.toggle('cant', !worn && (p.carry >= 0 || p.grip >= 0));
    if (ready && this.fresh && !this.callUntil) this.callUntil = time + 2.5;
    $('hud').classList.toggle('calling', this.calls || time < this.callUntil);

    // Whoever watched him go in still knows for a while. It says so every time, seen or not: that somebody is near is not for a sign to tell.
    if (p.guise !== UNSEEN) this.lurkFrom = -1;
    else if (this.lurkFrom < 0) this.lurkFrom = world.time;
    const settled = world.time - this.lurkFrom >= WATCHED + SURE;
    const key = (k: Deed) => (this.touch ? '' : capFor(k));
    const twin = worn ? twinOf(world.players, p) : undefined;
    // The corner, or on a phone the button, has the face already.
    const as = worn ? `<div>You look like ${safe(twin?.name ?? 'them')}${this.touch ? '' : `<small>${key('KeyF')}${key('Click')}Take it off</small>`}</div>`
      : p.guise === UNSEEN ? `<i>${pic('plants')}</i><div>${settled ? 'Only your eyes show<small>while you stand still' : 'Stand still<small>Anyone who saw you still knows'}</small></div>`
      // What he is. Somebody within a leap who comes no closer: the key for it, and nothing else.
      : lies ? (this.claws.out(world, p) && world.lesson?.step !== 'lure' ? `<i>${pic('swipe')}</i><div>Burst out<small>${key('Click')}</small></div>` : '')
      // No word: his eyes shine on the water, and whoever watched him go under knows for long. On a phone it would lie under the ear.
      : p.guise === SUNK && !this.touch ? `<i>${pic('sea')}</i>` : '';
    this.dozed = !!lies && (this.dozed || world.killerWait > 0);
    const burst = `<i>${pic('swipe')}</i><div>Burst out<small>${key('Click')}</small></div>`;
    this.set('as', !alive || (lies && world.killerWait > 0) ? '' : as || (this.dozed ? burst : ''));
  }

  /** What the traitor's one power is good for: said once, the first time it would work. Only ever on their own screen. */
  private teachLie(world: World, own: Offer | undefined, time: number): void {
    const now = !!own?.dark && own.on.kind === 'person' && !knows('lie');
    $('hud').classList.toggle('whisper', now);
    if (!now || this.taught || !this.lines.idle || time < this.tipUntil || time < this.newsUntil) return;
    this.taught = true;
    this.say({ type: 'tip', to: 0, text: `Tell the killer where ${world.players[own!.on.id].name} is. Your hands turn green.`, about: 'snake' }, time);
  }

  /** What nobody could guess, said once, when it first matters. Only what everybody can see. */
  private explain(world: World, p: Player, time: number): void {
    if (world.phase !== 'play' || world.lesson || $('hud').dataset.night) return;
    const tell = (text: string, about: Tip['about']) => this.say((this.spoken = { type: 'tip', to: p.id, text, about }), time);
    if (p.role === 'killer') return;
    // Whoever has it now, and no longer once it lies somewhere or a friend has it back.
    const part = this.robbed && world.items[this.robbed.item];
    if (part && part.holder === this.robbed!.by && part.holder !== p.id && p.role === 'survivor' && !world.players[part.holder].caught && !knows('theft')) {
      did('theft', true);
      return tell(`A friend did that. Hit whoever has the ${part.kind}.`, 'snake');
    }
    if (this.fresh && !this.hunts && world.killerWait <= 0) {
      this.hunts = true;
      // The tutorial says it too.
      if (!localStorage.getItem('taught')) return tell(this.touch ? 'Stay dark and quiet.' : 'He hunts by light and noise. Be neither.', 'hunter');
    }
    const green = !knows('green') && world.players.some((q) => q !== p && q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && q.mark > 1
      && dist(p, q) < 9 && Math.abs(angleBetween(p.aim, Math.atan2(q.x - p.x, q.z - p.z))) < 0.6 && clearLine(p, q));
    if (!green) return;
    did('green', true);
    tell('Green hands? Did they carry me or make a deal?', 'snake');
  }

  // --- The middle of the screen -----------------------------------------------------------

  private aim(world: World, p: Player, dt: number, faces: World): number {
    const cross = $('cross');
    if (this.high !== DOT.high) document.documentElement.style.setProperty('--dot', `${50 - 100 * (this.high = DOT.high)}%`);
    const free = p.status === 'up' && p.hiding < 0 && p.limp <= 0 && world.phase === 'play';
    // Someone is helping me up. What I hold down myself fills on the thing (render/interact.ts).
    // Two may lie side by side: it fills for the one whose turn it is.
    const forMe = (o?: Offer) => o?.does === 'heart' && o.on.kind === 'person' && o.on.id === p.id;
    const helper = p.status === 'down' ? world.players.find((q) => q !== p && q.status === 'up' && q.role !== 'killer' && q.hold > 0 && reach(p, q) < REACH && forMe(mainOffer(world, q))) : undefined;
    const share = p.status === 'down' ? (p.aid || helper?.hold || 0) / REVIVE : 0;
    cross.classList.toggle('hold', share > 0);
    // After a miss the extra wait is visible even with nobody under the cross.
    const rest = free && p.role === 'killer' && p.windup <= 0 && p.cooldown > 0 ? p.cooldown : 0;
    cross.classList.toggle('recover', rest > 0);
    $('turn').style.strokeDashoffset = String(rest ? clamp(rest / (NEXT_BLOW - STRIKE + MISS), 0, 1) : 1 - clamp(share, 0, 1));
    const middle = helper && share > 0 ? icon(face(helper.look)) : '';
    if (this.cache.get('middle') !== middle) {
      this.cache.set('middle', middle);
      cross.lastElementChild!.innerHTML = middle;
    }
    const target = free && (this.sure || inFront(faces, p));
    const aims = p.grip === AIMS ? (gunOf(world, p)?.loaded ? 'sight' : 'empty') : '';
    const near = free && !!$('prompt').firstElementChild;
    mark(cross, 'aim', this.struck > 0 ? 'struck' : target ? (p.role === 'killer' ? 'claw' : 'hit') : aims || (p.grip >= 0 ? 'held' : near ? 'near' : ''));
    cross.classList.toggle('off', !free && share <= 0);
    cross.style.setProperty('--wait', p.role === 'killer' && p.cooldown > 0 ? '0.35' : '1');
    void dt;
    return helper?.hold ?? 0;
  }

  /** One line at the top for the few moments that change what everybody should do. */
  private state(world: World, p: Player, time: number, dt: number, helped: number, faces: World): void {
    if (world.bloodMoon && !this.wasRed) {
      this.omenLeft = this.learned.has('moon') ? 5 : 8;
      this.omenUntil = time + 60;
    }
    this.wasRed = world.bloodMoon;
    const signs = (): string => omens(world, p).map((o) => `<li>${o.sign === 'parts' ? `<i>${o.parts!.map(icon).join('')}</i>` : `<i>${o.sign === 'harder' ? `<b>−2</b>${icon('heart')}` : icon('swift')}</i>`}<span>${o.words}</span></li>`).join('');
    this.set('omens', signs() && `${icon('moon')}<ul>${signs()}</ul>`);
    // Whoever hides, lies there or has him before them reads nothing: it waits for a quiet moment.
    const reads = this.omenLeft > 0 && time < this.omenUntil && p.status === 'up' && p.hiding < 0 && !(p.under > 0) && world.sailing <= 0 && !$('hud').classList.contains('chased') && !$('hud').classList.contains('mapped');
    if (reads) {
      this.omen ||= `${icon('moon')}<ul>${signs()}</ul>`;
      if ((this.omenLeft -= dt) <= 0) this.done('moon');
    }
    hide($('redmoon'), !world.bloodMoon || reads);
    const ring = (inside: string, share: number, kind = '') => `<div class="ring ${kind}" style="--full:${Math.round(clamp(share, 0, 1) * 100)}%"><span>${inside}</span></div>`;
    let html = '';
    let kind = '';
    if (this.sailed && world.sailing <= 0 && world.phase === 'play' && !world.lesson) {
      this.stoppedUntil = time + 6;
      this.wait = 0;
      this.left = 1;
    }
    this.sailed = world.sailing > 0;
    if (p.status !== 'ghost') this.ghostFrom = time;
    if (world.phase !== 'play') html = '';
    else if (p.role === 'killer' && world.killerWait > 0) {
      kind = 'wait';
      html = `Hunt in <strong>${Math.ceil(world.killerWait)}</strong>`;
    } else if (world.sailing > 0) {
      // The boat waits: its ring runs out, and beside it sits who is aboard. Whoever is not is grey.
      this.wait = Math.max(this.wait, world.sailing);
      this.left += (world.sailing / this.wait - this.left) * (1 - Math.exp(-3 * dt));
      const go = mainOffer(world, p);
      kind = `sail${world.sailing < 10 ? ' soon' : ''}${go?.behind && (go.share ?? 0) > 0 ? ' leaving' : ''}`;
      // Beside a number whoever flew has a seat as well: they count.
      const n = neededIn(world.players.length);
      const crew = p.role === 'killer' ? [] : world.players.filter((q) => q.role !== 'killer' && q.status !== 'ghost' && (n || !q.seat)).sort((a, b) => Number(b === p) - Number(a === p));
      const seat = (q: Player) => `<i class="${q.status === 'escaped' || dist(q, BOAT) < ABOARD ? 'in' : ''}" role="img" aria-label="${safe(q.name)}">${icon(face(q.look))}</i>`;
      html = mapSign('boat') + (waits(world.sailing) ? '' : ring(`${Math.ceil(world.sailing)}s`, this.left)) + (crew.length ? `<div class="seats">${crew.map(seat).join('')}</div>` : '');
      // Never how many are still missing: whoever counts for nothing would be found out.
      if (n) html += `<b class="yet" aria-label="${n} must escape">${SEAT}×${n}</b>`;
    } else if (helped > 0) {
      // Even at zero, a friend keeps you alive while they pull.
      kind = 'wait';
      html = `Up in <strong>${Math.max(1, Math.ceil(REVIVE - helped))}</strong>`;
    } else if (p.status === 'down') {
      kind = 'down';
      html = ring(pic('heart'), p.bleed / BLEED_TIME, 'red');
      if (time - this.turned < 7 && p.heldBy < 0 && p.limp <= 0 && p.stun <= 0 && !mainOffer(world, p)) {
        // The signs omit the clown. Count the face beside me exactly like any other friend.
        const friends = faces.players.filter((q) => (q.role !== 'killer' || masked(q)) && q.status === 'up' && q.hiding < 0);
        if (friends.length && friends.every((q) => reach(p, q) > REACH)) html += 'Crawl to a friend';
      }
    } else if (p.status === 'ghost' && !world.bloodMoon && time - this.ghostFrom < 2 && !signs()) {
      kind = 'ghost';
      // The dead come back when the moon turns red.
      html = `<div class="back"><i>${icon(face(p.look))}</i><b>${icon('moon')}</b></div>`;
    } else if (time < this.stoppedUntil) {
      // Its ring would only be gone, as if it had left.
      kind = 'stopped';
      html = icon('noseat');
    } else if (reads) {
      kind = 'moon';
      html = this.omen;
    }
    if ($('state').className !== kind) $('state').className = kind;
    this.set('state', html);
  }

  // --- Hints ---------------------------------------------------------------------------------

  private hints(world: World, p: Player, heavy: boolean, time: number, map: boolean): void {
    if (this.last) {
      const d = dist(this.last, p);
      // Nobody walks that far between two pictures: thrown, or put somewhere else.
      if (d > 0.005 && d < 3) this.walked += d;
    }
    this.last = { x: p.x, z: p.z };
    if (this.aimed !== undefined && p.status === 'up') this.turnedBy += Math.min(0.5, Math.abs(angleBetween(p.aim, this.aimed)));
    this.aimed = p.aim;
    // One short swipe is enough: a quarter of a right angle.
    if (this.turnedBy > 0.42) this.done('look');
    if (this.walked > 5) this.done('move');
    if (p.stamina < 92) this.done('run');
    if (map) this.done('map');
    if (!p.lantern && p.role !== 'killer') this.done('lamp');
    // Something low stands in the way: that is when jumping is worth knowing.
    const against = this.pushes && p.status === 'up' && p.hiding < 0 && p.snared <= 0 && p.speed < 0.5;
    this.stuck = against ? this.stuck + this.lately : 0;
    if (this.hinted === 'jump' && p.vy > 2) this.done('jump');
    if (p.pose === Pose.kick) this.done('wall');
    // What the button throws. The musket it fires.
    const things = p.carry >= 0 && (p.role === 'killer' || !gunOf(world, p));
    // Thrown, not put down or fitted: only then it is known.
    const had = this.cache.get('carrying');
    if (!things && had && (world.items[Number(had)]?.hot ?? 0) > 0.5) this.done('throw');
    this.cache.set('carrying', things ? String(p.carry) : '');

    const need = (l: Lesson) => !this.learned.has(l);
    let html = '';
    this.teaches = '';
    // First of all, and until it is done: no clock takes it away.
    const start = p.status === 'up' && p.hiding < 0 && world.phase === 'play' && !world.lesson && !map;
    this.first = { look: start && need('look'), move: start && need('move') };
    if (need('look') || need('move')) {
      this.hinted = undefined;
      this.hintRest = time + 4;
      if (!this.touch) html = `${this.first.move ? `${walkKeys()}<b>Walk</b>` : ''}${this.first.look ? `${lookSign}<b>Look</b>` : ''}`;
    } else if (p.status === 'up' && p.hiding < 0 && time - this.playFrom > 4 && !this.telling) {
      // The battery is slow going alone and light for two.
      if (heavy && this.hinted === 'heavy' && (p.load ?? 1) >= 1) this.done('heavy');
      const gun = p.role === 'killer' ? undefined : gunOf(world, p);
      if (gun?.loaded && this.hinted === 'load') this.done('load');
      if (p.grip === AIMS) this.done('aim');
      const next = gun && !gun.loaded && p.powder > 0 && need('load') ? 'load' : gun?.loaded && !this.touch && need('aim') ? 'aim' : heavy && (p.load ?? 1) < 1 && need('heavy') ? 'heavy' : things && !(this.guiding && isPart(world.items[p.carry])) && need('throw') ? 'throw'
        : (p.role === 'killer' ? (['run', 'map'] as const) : (['run', 'map', 'lamp'] as const)).find(need);
      // One thing at a time: a hint waits for the prompt and the totem, and for a while after the last hint.
      // And as long as somebody reads the photos or the drums: it would lie right over them.
      const sign = !!$('prompt').firstElementChild || signs() || atWorks(p);
      const busy = sign || (time < this.tipUntil && next !== this.hinted) || !!this.cache.get('state');
      // Not a moment later: whoever stands before it wants over it now. It stays while they try.
      const which = need('jump') && !sign && (this.stuck > 0.6 || (this.hinted === 'jump' && this.pushes)) ? 'jump'
        : need('wall') && !need('jump') && !sign && ((this.stuck > 0.6 && tooHigh(p)) || (this.hinted === 'wall' && this.pushes)) ? 'wall' : time > this.hintRest && !busy ? next : undefined;
      if (which !== this.hinted) {
        this.hintFrom = time;
        if (this.hinted && this.learned.has(this.hinted)) this.hintRest = time + 9;
      }
      this.hinted = which;
      // Seen for long enough is learned well enough.
      if (which && time - this.hintFrom > 10) this.done(which);
      this.teaches = which ?? '';
      if (which && !this.touch) {
        html = {
          run: `${capFor('ShiftLeft')}${pic('run')}<b>Run</b>`,
          jump: `${capFor('Space')}<b>Jump</b>`,
          wall: `${capFor('Space')}${capFor('Space')}<b>Off the wall</b>`,
          map: `${capFor('Tab')}${icon('map')}<b>Map</b>`,
          throw: `${capFor('Click')}${pic('toss')}<b>Throw</b>`,
          heavy: `${pic('people')}<b>Together</b>`,
          load: `${pic('musket')}<b>Stand still</b>`,
          aim: `${capsFor('Grab')}${pic('musket')}<b>Aim</b>`,
          lamp: `${capFor('KeyL')}${pic('lantern')}<b>Light</b>`,
        }[which];
      }
      $('chart').classList.toggle('nudge', this.touch && which === 'map');
    }
    // The thumbs have no bar for the breath.
    if (this.gasp) this.teaches = 'cough';
    this.set('hint', html);
  }

  // --- Things worth walking to ------------------------------------------------------------------

  private placeMarks(world: World, p: Player, time: number): void {
    this.pings = this.pings.filter((q) => q.until > time);
    const list: Mark[] = [];
    const held = world.items[p.carry];
    const parts = world.items.filter(isPart);
    const fixed = parts.every((i) => i.holder === IN_BOAT);
    // When the others have the remaining parts, meet them at the boat. Never point at a carrier.
    const meet = this.guiding && !fixed && !world.duel && p.hiding < 0 && !p.seat && !this.taken.secret.size
      && parts.every((i) => i.holder === IN_BOAT || i.holder >= 0);
    if (world.phase === 'play' && this.see) {
      // Only over a visible runner. The shield must never point out somebody hiding.
      if (p.role === 'killer') for (const q of world.players) {
        if (!q.shield || q.safe <= 0 || q.status !== 'up' || q.hiding >= 0 || dist(p, q) > 12 || !clearLine(p, q)) continue;
        const y = q.y + 2.3;
        const at = this.see(q.x, y, q.z);
        if (!at.behind && at.x > 0 && at.x < innerWidth && at.y > 0 && at.y < innerHeight)
          list.push({ id: `shield${q.id}`, x: q.x, y, z: q.z, kind: 'shield', left: q.safe / SHIELD_TIME, html: icon('shield') });
      }
      // What matters most comes first: it gets the middle, and the room.
      if (p.role !== 'killer') {
        for (const q of world.players) if (q !== p && q.role !== 'killer' && q.status === 'down' && q.heldBy < 0 && p.status === 'up' && reach(p, q) > REACH) list.push({ id: `down${q.id}`, ...round(p, { x: q.x, y: q.y + 1.3, z: q.z }), kind: 'down', left: q.bleed / BLEED_TIME, html: `${icon(face(q.look))}<b>${act('plus')}</b>` });
        // The countdown above has the boat's picture. This one only says: there.
        // Up to the pier first, not straight through the sea. And nobody tells the traitor to bring back what he took.
        const way = p.pose !== Pose.swim && ((p.y > 0.9 && dist(p, BOAT) < 27) || dist(p, BOAT) < 5) ? BOAT : PIER;
        if (p.status === 'up' && ((held && isPart(held) && p.role !== 'traitor') || fixed || meet) && (world.sailing > 0 ? dist(p, BOAT) >= ABOARD : fixed ? !atHelm(p) : dist(p, BOAT) > BOAT_REACH)) list.push({ id: 'boat', ...round(p, { x: way.x, y: 2.6 + dist(p, way) * 0.07, z: way.z }), kind: 'boat', html: mapSign('boat'), ...(world.sailing > 0 ? { left: waits(world.sailing) ? 1 : this.left } : {}) });
        // The dead are shown whom he is near: there they can do something.
        const prey = p.status === 'ghost' ? hunted(world) : undefined;
        if (prey && ownOffer(world, p)?.does !== 'ghost') list.push({ id: `prey${prey.id}`, x: prey.x, y: prey.y + 2.2, z: prey.z, kind: 'prey', html: `${icon(face(prey.look))}<b>${icon(face(this.killer))}</b>` });
        // Down or dead: who is close. Whoever kneels beside me is in the ring already.
        // A ghost who can scare somebody looks at him.
        if (p.status === 'down' || (p.status === 'ghost' && !ownOffer(world, p))) {
          const friends = world.players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && reach(p, q) > REACH).sort((a, b) => dist(a, p) - dist(b, p));
          for (const q of friends.slice(0, prey ? 0 : 1)) list.push({ id: `friend${q.id}`, x: q.x, y: q.y + 2.2, z: q.z, kind: 'friend', html: icon(face(q.look)) });
        }
        // A friend's flare says: come here. Under it there is nothing left to say.
        for (const q of this.pings) if (q.why === 'redstar' && dist(q, p) > 14) list.push({ id: `star${q.n}`, x: q.x, y: landHeight(q.x, q.z) + 3, z: q.z, kind: 'noise', html: icon('flare') });
        // The totem has spat him out: there he is now.
        const k = world.players.find((q) => q.role === 'killer');
        const t = world.items.find((i) => i.kind === 'totem');
        if (k && t && k.under >= MOVED && t.holder === ON_GROUND && dist(k, t) < 2.2 && !(this.spat && time < this.spat.until)) this.spat = { x: k.x, y: k.y + 2.6, z: k.z, since: time, until: time + STANDS - k.under + dist(k, p) / RUNS };
        if (this.spat && time < this.spat.until && dist(this.spat, p) > 16) list.push({ id: 'spat', ...this.spat, kind: 'gone', left: (this.spat.until - time) / (this.spat.until - this.spat.since), html: icon(`face-${world.killerLook}`) });
        // The same picture as in the missing slot. At arm's length the action on the part takes over.
        const target = this.sought;
        if (target && reach(p, target) > REACH) list.push({ id: `seek${target.id}`, ...round(p, { x: target.x, y: target.y + 1.5, z: target.z }), kind: 'part', html: pic(target.kind) });
        // Just fallen, close by: here it is. In reach the thing has a sign of its own.
        if (p.status === 'up' && p.hiding < 0) for (const [id, when] of this.parts.fell) {
          const i = world.items[id];
          if (!target && time - when < SHOWN && dist(i, p) < NEAR && reach(p, i) > REACH) list.push({ id: `part${id}`, x: i.x, y: i.y + 1.5, z: i.z, kind: 'part', html: pic(i.kind) });
        }
      } else for (const q of this.pings.toReversed()) {
        if (q.why !== 'reveal' && q.why !== 'cough') { if (q.why !== 'boat' || world.sailing <= 0) list.push({ id: `noise${q.n}`, x: q.x, y: landHeight(q.x, q.z) + 2, z: q.z, kind: 'noise', html: pic(CALLS[q.why]) }); }
        else if (q.why === 'cough' || q === this.pings.findLast((o) => o.why === 'reveal')) list.push({ id: `heart${q.n}`, x: q.x, y: landHeight(q.x, q.z) + 1.1, z: q.z, kind: 'heart', html: '', left: Math.min(1, q.until - time) });
      }
    }
    // Over the locked house the map's own sign, for both sides alike, and only where one looks at it.
    if (world.vaults && world.phase === 'play' && this.see && p.status === 'up') for (const [i, l] of lockSigns(world).entries()) {
      const far = dist(p, l.at);
      if (!l.must || far < HOUSE_NEAR || far > HOUSE_FAR) continue;
      const mark = { x: l.at.x, y: landHeight(l.at.x, l.at.z) + 3.4, z: l.at.z };
      const { x, y, behind } = this.see(mark.x, mark.y, mark.z);
      if (!behind && x > innerWidth * 0.12 && x < innerWidth * 0.88 && y > innerHeight * 0.12 && y < innerHeight * 0.8) list.push({ id: `lock${i}`, ...mark, kind: 'lock', html: mapSign(l.name) });
    }
    // From afar, over each way out one looks at, its sign from the map. Last in the list: everything else goes first.
    // Not over the pictures and plates of a locked house: there it would look like a part of the riddle.
    if (!this.sought && !(this.guiding && list.some((m) => m.kind === 'boat' || m.kind === 'down')) && world.phase === 'play' && world.sailing <= 0 && this.see && p.status === 'up' && p.hiding < 0 && p.role !== 'killer' && !touchFor(world, p) && !atWorks(p)) for (const w of waysOut(world)) {
      if (dist(p, w.at) < PLAIN || (w.id === 'boat' && list.some((m) => m.id === 'boat'))) continue;
      const { x, y, behind } = this.see(w.at.x, w.y, w.at.z);
      if (!behind && x > innerWidth * 0.24 && x < innerWidth * 0.76 && y > innerHeight * 0.12 && y < innerHeight * 0.75) list.push({ id: `way-${w.id}`, x: w.at.x, y: w.y, z: w.at.z, kind: 'lock', html: mapSign(w.sign) });
    }
    const taken: Vec2[] = up.on ? [{ x: up.x - innerWidth / 2, z: up.y - innerHeight / 2 }] : [];
    const gap = this.touch ? 66 : 80;
    const box = $('marks');
    for (const [id, el] of this.marks) {
      if (list.some((m) => m.id === id)) continue;
      el.remove();
      this.marks.delete(id);
    }
    // One mark near the middle, beside the sign of what you can do now: the first of these.
    let middle = $('cross').classList.contains('hold');
    const chased = $('hud').classList.contains('chased');
    for (const m of list) {
      let el = this.marks.get(m.id);
      if (!el) {
        el = document.createElement('div');
        el.className = `mark ${m.kind}`;
        el.innerHTML = `<i>${icon('arrow')}</i><div>${m.html}</div><small></small>`;
        box.append(el);
        this.marks.set(m.id, el);
      }
      const { x, y, behind } = this.see!(m.x, m.y, m.z);
      if (m.kind === 'heart') {
        // No sign, so it takes no room from one, and lies under them all.
        const at = beating(x, y, behind, innerWidth, innerHeight, dist(m, p));
        el.classList.toggle('off', !at.aside && chased);
        el.classList.toggle('aside', at.aside);
        el.style.transform = `translate(${at.x}px, ${at.y}px)`;
        el.style.setProperty('--wide', `${at.wide}px`);
        el.style.setProperty('--left', `${m.left}`);
        continue;
      }
      const [w, h] = [innerWidth / 2, innerHeight / 2];
      const aim = dotY() - h;
      let [dx, dy] = [x - w, y - h];
      if (behind) [dx, dy] = [-dx, Math.abs(dy) + h * 0.3];
      // Off to the side it waits on an oval that keeps clear of the corners, and of the row of keys while a new player reads it.
      const [rx, ry] = [w * (w > h && !this.touch ? 0.86 : w > h ? 0.62 : 0.8), h * (this.telling ? 0.3 : w > h ? 0.64 : 0.46)];
      const out = Math.hypot(dx / rx, dy / ry);
      const edge = behind || out > 1;
      if (edge) [dx, dy] = [dx / out, dy / out];
      // Room for the words beneath a first-night sign, even on a narrow phone.
      if (this.guiding && (m.kind === 'part' || m.kind === 'boat')) dx = clamp(dx, 48 - w, w - 48);
      // Above the thumb, and never on top of each other.
      if (this.touch) {
        dy = Math.min(dy, h * 0.3);
        // Its metres stay clear of the big button.
        const thumb = w > h ? 245 : 190;
        if (dx > w - thumb && dy > h - 230) dx = w - thumb;
        // The bottom left is the stick's.
        if (dx < 190 - w) dy = Math.min(dy, h - 230);
      }
      // A friend this close is seen without a sign.
      if ((m.kind === 'friend' || m.kind === 'prey') && !edge && dist(m, p) < 16) {
        el.classList.add('off');
        continue;
      }
      const inside = !edge && Math.abs(dx) < w * 0.56 && Math.abs(dy) < h * 0.62;
      const off = m.kind !== 'shield' && inside && (middle || chased);
      el.classList.toggle('off', off);
      if (off) continue;
      // Never on what you aim at.
      if (Math.abs(dx) < 70 && Math.abs(dy - aim) < 100) dy = aim - 100;
      middle ||= inside;
      for (let i = 0; i < 6 && taken.some((o) => Math.abs(o.x - dx) < gap && Math.abs(o.z - dy) < gap); i++) dy -= gap * 0.5;
      dy = offWords(w + dx, h + dy, 24, innerHeight) - h;
      dx = offFace(w + dx, h + dy, 34, innerWidth, innerHeight) - w;
      taken.push({ x: dx, z: dy });
      el.classList.toggle('edge', edge);
      el.classList.toggle('low', dy > Math.abs(dx) * 0.8);
      el.style.transform = `translate(${Math.round(w + dx)}px, ${Math.round(h + dy)}px)`;
      (el.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(dx, -dy)}rad)`;
      // How far matters when there is somewhere to run to.
      // The countdown runs round the boat itself, for whoever still has to get there.
      if (m.kind === 'boat') {
        el.classList.toggle('timed', m.left !== undefined);
        el.classList.toggle('soon', world.sailing > 0 && world.sailing < 10);
        const n = lastSeconds(world.sailing);
        if ((el.dataset.n ?? '') !== n) {
          el.dataset.n = n;
          el.children[1].innerHTML = n || m.html;
        }
      }
      if (m.left !== undefined) el.style.setProperty('--left', `${Math.round(m.left * 50) * 2}%`);
      // Out of the ravine the way round can be much longer than it looks, so no number there.
      const text = m.id.startsWith('seek') ? 'Boat part'
        : this.guiding && m.kind === 'boat' && world.sailing <= 0 ? fixed ? 'Start' : held && isPart(held) ? 'Fit part' : 'To boat'
        : !m.round && (m.kind === 'boat' || m.kind === 'down' || (m.kind === 'gone' && time - this.spat!.since < 5)) ? `${Math.round(dist(m, p))} m` : '';
      if (text === 'Boat part' || text === 'Fit part' || text === 'To boat') this.guideUntil = time + 3;
      if (el.lastElementChild!.textContent !== text) el.lastElementChild!.textContent = text;
    }
  }
}

/** Out of the ravine a sign shows the slope first. */
function round(p: Player, to: Vec2 & { y: number }): Vec2 & { y: number; round?: boolean } {
  const way = wayOut(p, to);
  return way ? { x: way.x, y: landHeight(way.x, way.z) + 1.3, z: way.z, round: true } : to;
}

/** A key hangs on something right now (render/interact.ts). */
const signs = () => !!document.querySelector('#signs .cue:not([hidden])');

// --- Words ---------------------------------------------------------------------------------------------

function newsIcon(text: string, killer: string): string {
  const part = PART_KINDS.find((k) => text.includes(k));
  return part ? '' : (/awake/i.test(text) ? face(killer) : /ghost/i.test(text) ? 'ghost' : /^The dead/.test(text) ? 'moon' : /caught/i.test(text) ? 'snake' : /down/i.test(text) ? 'lost' : 'boat');
}

/** One key and one symbol. The words are for screen readers. */
const sign = (picture: string, text: string, badge = '', kind = '') => `<i class="${kind}" role="img" aria-label="${text}">${icon(picture)}${badge && `<em>${icon(badge)}</em>`}</i>`;
const key = (k: string, picture: string, text: string, hold = false, badge = '') => `<b class="${hold ? 'hold' : ''}">${k}</b>${sign(picture, text, badge)}`;

/** The one thing worth doing right now, as sim/offer.ts knows it. */
function prompt(world: World, p: Player): string {
  const own = ownOffer(world, p);
  const o = mainOffer(world, p) ?? (own?.does === 'steal' ? own : undefined);
  if (!o) return '';
  if (o.key === 'hit') return sign('fuel can', o.text, 'lock', 'lack');
  // The thing itself, with what is done to it in the corner.
  const [picture, badge] = o.does === 'take' ? [o.uses!, 'take'] : o.does === 'steal' ? [o.uses!, 'snake'] : [o.does, o.uses ?? (o.does === 'heart' ? 'plus' : '')];
  return key(o.key, picture, o.text, o.hold, badge);
}
