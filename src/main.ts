import './kept';
import { swallowing } from './sim/meal';
import './carry';
import { garland } from './garland';
import { stay } from './stay';
import { asSeen } from './sim/gimmick';
import { Doze } from './doze';
import { MOVED } from './sim/bored';
import { Sound } from './audio';
import { Quiet } from './quiet';
import { $, Hud } from './hud';
import { Emoting } from './emotes';
import { Controls } from './input';
import { Lobby, cleanCode, codeReady, fillWithBots, newCode, whyOf, type Member } from './net/lobby';
import { GuestSession, HostSession, type Session } from './net/session';
import { Reactions } from './react';
import { Portrait } from './render/portrait';
import { lookKey } from './render/person';
import { Hunter } from './render/hunter';
import { Interact } from './render/interact';
import { Aiming } from './render/aiming';
import { pocketOf } from './sim/gadgets';
import { gunOf } from './sim/musket';
import { heard } from './render/motion';
import { Stage } from './render/stage';
import { PLAIN, SOFT, ULTRA, quality } from './render/quality';
import { tools } from './render/tools';
import { View } from './render/view';
import { breathe, gently, rest, share, within } from './render/warm';
import { surveying } from './sim/path';
import { Loading } from './loading';
import { ready } from './start/ready';
import { Behind } from './start/behind';
import { Opening } from './opening/film';
import { mended } from './mended';
import { Manual } from './manual';
import { DuelScreens } from './duel';
import { LOOKS, SEATS, callOf, fillBots, fillRoom, fillWhom, hangNames, hangSigns, showResults, watchSelf } from './screens';
import type { Tip } from './lines';
import { lookOut } from './sim/arrive';
import { wakesUp } from './sim/balloon';
import { Game, MAX_PLAYERS, REVEAL_TIME, TICK, idleInput, type GameEvent, type Role } from './sim/game';
import { BOAT, BRIDGES, CANNONS, DECOR, FALLS, HIDING_SPOTS, LOCKED, LOCKS, PIER, PLACES, ROADS, ROOFS, SPARE, SPOTS, STREAMS, dist, landHeight, prepareIsland } from './sim/island';
import { Deck, card, inDeck, matchNight } from './deck';
import { askedLock, begun, booming, escaping, hanging, nextIsland, nightOver, toBang, toLearn, wanted } from './nights';
import { engine, physicsReady } from './sim/physics';
import { startTicker } from 'three-speedrun';
import { Pace } from './pace';
import type { ChapterCard } from './sim/school/chapter';
import { fillSchool } from './school';
import { Tutorial } from './tutorial';
import { Naming } from './naming';
import { HouseBoard } from './house';
import { islandFor, keptRules, seatsFor } from './rules';
import { padMenu } from './padmenu';
import { follow, hush, settings, silent } from './settings';
import { SettingsBoard } from './settings-board';
import { Bargain } from './render/weight';
import { otherLook } from './twins';
import { icon, shake, slots } from './ui';
import { nth, plain } from './safe';
import { Games, NO_ANSWER } from './games';
import { showRoom } from './net/open';
import { Voice } from './voice';
import { Away } from './away';
import { getRelaySockets } from 'trystero';
import { Diary } from './diary';
import { note, noted } from './note';
import { whereIs, type Where } from './where';
import { Door } from './reel/door';
import type { ShowTime } from './show/show';
import { showTonight } from './tonight';
import { Comeback } from './comeback';
import { Whole } from './whole';
import { WhatsNew } from './whatsnew';
import { sure } from './sure';
import { codeIn, mindBack, watchPhone } from './phone';
import { busy, goTo, otherPage, rememberPage, roomPage } from './net/newpage';
import { heldRoom, holdRoom } from './held';
import { claimKey, forgetRoom, isHost, longAgo, keepMatch, keepRoom, keptMatch, knowsRoom, remember } from './net/keep';
// Last, so what it says counts.
import './upright.css';

const params = new URLSearchParams(location.search);
if (params.has('resume')) {
  params.delete('resume');
  const clean = new URL(location.href);
  clean.searchParams.delete('resume');
  history.replaceState(history.state, '', clean);
}
// Before the first shader is made. Without it the game is drawn as on high.
if (ULTRA) await import('./render/ultra').then((m) => m.default(tools)).catch((error) => note('ultra', { error: String(error) }));
// On a phone, let the page present the menu between module evaluation,
// creating the GL context and constructing the live set.
const touchStart = navigator.maxTouchPoints > 0;
if (touchStart) await breathe();
let view: View;
try {
  view = new View($<HTMLCanvasElement>('view'));
} catch (error) {
  $('home').querySelectorAll('input, button').forEach((e) => ((e as HTMLButtonElement).disabled = true));
  $('note').textContent = 'This browser has 3D graphics (WebGL) turned off. Turn on hardware acceleration or try another browser.';
  throw error;
}
if (touchStart) await breathe();
const hud = new Hud();
const quiet = new Quiet();
hud.see = (x, y, z) => view.spot(x, y, z);
/** The camp behind the menu is up, or it takes too long. */
let settled = () => {};
Sound.after = new Promise<void>((done) => (settled = done));
const sound = new Sound();
/** What there is to see while the island is built. */
const waiting = new Loading();
/** The live sets behind the menu, the room and the results. */
if (touchStart) await breathe();
const stage = new Stage(view);

/** The best moments, after a match. */
const reel = new Door(view, sound, $('again'));
/** The end of a match, one thing at a time. */
let ending: ShowTime | undefined;
const duelScreens = new DuelScreens((look) => waiting.alone(look));
const theShow = () => import('./show/show');
// Long before it is needed, like the reel: after a release the server may not have the files of this page any more.
setTimeout(() => void theShow().catch(() => undefined), 8000);
function curtain(): void {
  ending?.end();
  ending = emotes.crowd = undefined;
  reel.close();
}

garland.enter('');
let session: Session | undefined;
let lobby: Lobby | undefined;
let playing = false;
let finished = false;
/** The island is still being built. */
let loading = false;
const opening = new Opening(view);
/** What the totem has to say waits until the film is over. */
let unsaid: GameEvent[] = [];
let practiceRole: Role = 'survivor';
let clock = performance.now();
const pace = new Pace();
/** Voice chat. It looks after itself, buttons included. */
const voice = new Voice({
  around: () => ({ lobby, session, loading, playing: playing && !finished, calling: !!session && !document.hidden && controls.pocketed && controls.held('KeyR') && !controls.wheel?.open }),
  dip: (to) => sound.dip(to),
  see: (x, y, z) => view.spot(x, y, z),
  talkers: view.talkers,
  levels: view.levels,
});

reel.voices = (from, to) => voice.keep.spoken(from, to);
reel.agrees = (seat) => voice.agrees(seat);
// Somebody took their yes back: every film with a voice in it goes.
voice.keep.follow(() => reel.reel?.forgetVoices());

const aiming = new Aiming();
const interact = new Interact(view, matchMedia('(hover: none) and (pointer: coarse)').matches, (what) => sound.sign(what));
const hunter = new Hunter(view, matchMedia('(hover: none) and (pointer: coarse)').matches);
/** Faces that pop up at big moments. */
const reactions = new Reactions();
const portrait = new Portrait(view.tools, $('hud'));
sound.ears((i, run) => hunter.trod(i, run));
const controls = new Controls(view.element, (locked) => {
  $('pause').hidden = locked || !playing || finished || ready.open;
  $('callin').hidden = !lobby || !!session?.world.duel;
  offerEnd();
  if (locked) sound.wake();
});
controls.lead = view.eye.lead;
controls.forced = params.has('test') && !controls.touch;
if (controls.touch) {
  document.body.classList.add('fingers');
}

/** The way to a screen without the browser's bars. */
const whole = new Whole(controls.touch);
/** What changed since last time. */
const whatsNew = new WhatsNew();

const emotes = new Emoting(controls, view.element, stage, () => ({ session, lobby, playing: playing && !finished && !loading, look: stage.worn(lobby?.me ?? 0) ?? look }));

/** How to play, only for whoever asks for it: no match and no room begins with it. */
const tutorial = new Tutorial(view, controls.touch, (key) => { controls.press(key); setTimeout(() => controls.lift(key), 80); });
/** What the totem asks of you, and what you owe it. */
const bargain = new Bargain(controls.touch, (key) => { controls.press(key); setTimeout(() => controls.lift(key), 80); });
/** Opens a chapter. It ends by the door, back where the chapters are. */
async function learn(card: ChapterCard, pick?: string, from?: string): Promise<void> {
  if (!(await raiseFor(card.map, card.size)) || lobby) return;
  const round = new HostSession(card.seats({ ...member(), bot: false }, pick), new Map(), 0, seed(), () => undefined, card.map, undefined, undefined, card.size);
  void play(alone(round).teach(card, () => { if (session === round) showMenu('school'); }, pick, from));
}
/** The match somebody plays by themselves. The one before it gives its memory back, once nothing is in the middle of using it. */
let solitary: HostSession | undefined;
function alone(round?: HostSession): HostSession {
  const old = solitary;
  solitary = round;
  if (old) setTimeout(() => old.end());
  return round!;
}

// --- Matches ----------------------------------------------------------------------------

const seed = () => (params.has('test') && params.has('seed') ? Number(params.get('seed')) : crypto.getRandomValues(new Uint32Array(1))[0]);
/** Pictures are easier to compare on the same island every time: ?test&map=7&seed=1 */
const map = () => (params.has('test') && params.has('map') ? Number(params.get('map')) : undefined);
/** A practice with more computer players, for pictures of a full match: ?test&players=8 */
const crowd = () => (params.has('test') && params.has('players') ? Math.min(8, Number(params.get('players')) || 5) : 5);

const studio = { still: false };
busy.now = () => playing && !loading;
busy.soon = () => playing || raising;

/** The story of each match, for the log. */
const diary = new Diary();
/** The host's own world, not the one drawn: that stands still in a hidden tab. */
const observe = () => session && diary.look(session instanceof HostSession ? session.game.world : session.world, session.me, session instanceof HostSession);
noted.leaving = () => diary.leave('closed');
/** A match is on in the room, and I am not in it. */
let without = false;
/** What stands on the screen, for the log. */
function where(): Where {
  const w = session?.world, menu = (['home', 'games', 'join', 'solo', 'lobby'] as const).find((id) => !$(id).hidden) ?? 'home';
  return whereIs({
    loading: loading || raising, reading: ready.open && !ready.pressed, playing, finished, settings: settingsBoard.isOpen || house.isOpen, news: whatsNew.isOpen, pause: !$('pause').hidden, awaited: !!lobby?.awaited,
    show: !!document.querySelector('#show:not([hidden])'), lesson: w?.lesson?.step, mine: w?.players[session!.me], menu, invited: !!guestOf,
    room: lobby && { people: lobby.who.length, found: lobby.hosting || lobby.who.length > 0, started: without },
  });
}

type Screen = 'home' | 'games' | 'join' | 'solo' | 'school' | 'lobby';
let hero = '';
/** Who stands on the card: your own body, or the killer you play. */
function pose(key: string): void {
  if (key !== hero) stage.hero((hero = key));
  stage.show('card');
}

function show(screen: Screen, why = ''): void {
  if (screen === 'games') games.open(why);
  else games.close();
  for (const id of ['home', 'games', 'join', 'solo', 'school', 'lobby']) $(id).hidden = id !== screen;
  if (screen === 'school') fillSchool($('chapters'), learn);
  $('self').hidden = screen !== 'home' && screen !== 'lobby';
  askName();
  if (screen === 'solo') pose(String(look));
  else stage.show(screen === 'lobby' ? 'lobby' : 'menu');
  if (screen !== 'lobby') stage.setFriends([member()]);
}

/** Whoever left a room has told the others and handed the match on. */
let gone: Promise<unknown> = Promise.resolve();
/** Ultra was chosen or given up in the match: it comes and goes with the page. */
async function swap(): Promise<void> {
  await gone;
  if (quality.swap && !lobby && !playing && !raising && !$('home').hidden) location.reload();
}

function showMenu(screen: Screen = 'home', note = ''): void {
  // Once done, How to play goes back beside Practice (index.html).
  if (Tutorial.seen) {
    $('alone').prepend($('learn'));
  }
  whole.menu(cleanCode(location.hash).length === 5);
  diary.leave('menu');
  playing = false;
  finished = false;
  loading = false;
  // Nor does the match begin whose island is still being built.
  if (raising) asked++;
  raising = false;
  controls.unlock();
  controls.lay();
  curtain();
  session = undefined;
  alone();
  $('note').textContent = note.replace('Wi-Fi', 'Wi‑Fi');
  waiting.forget();
  ready.close();
  duelScreens.leave();
  for (const id of ['hud', 'pause', 'end', 'card']) $(id).hidden = true;
  opening.end();
  $('menu').hidden = false;
  show(screen, note);
  // A word about what went wrong is read first.
  if (quality.swap && screen === 'home' && !note) void swap();
}

async function play(next: Session): Promise<void> {
  const goesOn = playing && !loading && !!session && mended(session, next, finished);
  session = next;
  next.tape = reel.tape;
  next.frame(1);
  if (next instanceof HostSession) ready.hand(next);
  if (goesOn) { ending?.follow(next); return; }
  controls.lay();
  curtain();
  // What was being typed counts, and no key goes into the match.
  nameBox.blur();
  naming.close();
  // The host starts whenever they like, also while somebody here is at their settings.
  settingsBoard.close(true);
  emotes.close(0);
  whole.back();
  next.takeEvents();
  begun(next.world);
  view.trails = toLearn() > 0;
  playing = true;
  finished = false;
  opening.end();
  unsaid = [];
  const mine = next.world.players[next.me];
  controls.yaw = mine.aim;
  controls.pitch = 0.05 - (mine.role === 'killer' ? 0 : wakesUp(next.world.out, mine));
  wasGhost = false;
  const watching = !!(next as { watching?: boolean }).watching;
  hud.begin(mine, next.world.killerLook, watching || !!next.world.lesson, next.world.players.length);
  reactions.begin();
  interact.begin();
  hunter.begin(next.world, next.me);
  waiting.begin(mine.role, next.world.killerLook, watching, !!next.world.lesson, next.world.players.length);
  const reads = ready.begin(next as HostSession | GuestSession, params.has('test') && !params.has('pages'));
  // Yourself on the card, running. The same for a survivor and a traitor.
  if (reads && mine.role !== 'killer') waiting.alone(mine.look, true);
  duelScreens.card(next.world, next.me);
  $('card').hidden = false;
  showTonight($('card'), next.world);
  // Loading gets the whole computer.
  stage.show();
  $('menu').hidden = true;
  $('end').hidden = true;
  $('hud').hidden = false;
  $('pause').hidden = controls.active || reads;
  offerEnd();
  // Whoever reads needs the pointer for the button.
  if (reads) controls.unlock();
  else void controls.lock();
  // Let the loading picture appear before the heavy work starts.
  loading = true;
  const shown = performance.now();
  // Behind another window no picture ever comes, and the island is built all the same.
  await within(200, new Promise((done) => requestAnimationFrame(() => setTimeout(done, 30))));
  await view.begin(next.world, next.me, (share) => waiting.step(share)).catch((error) => {
    if (session === next) showMenu('home', 'The match could not start. Reload the page.');
    throw error;
  });
  if (session !== next) return;
  await portrait.begin(next.world.players.filter((p) => p.role !== 'killer').map((p) => lookKey(p, next.world.killerLook))).catch(() => undefined);
  if (session !== next) return;
  // The island goes to the graphics card behind the picture, not in your first step.
  waiting.step(0.96);
  // The camp behind the menu stops for a match. Its sounds must not wait until it would have been up.
  settled();
  await breathe();
  if (session !== next) return;
  view.render(next.world, next.me, controls, 0.016, 0);
  const films = !next.world.lesson && !next.world.duel && !watching && (next.world.phase === 'reveal' || next.world.killerWait > 14) && params.has('film');
  if (films) opening.plan(view.land.green);
  // What happened behind the picture is over, but the totem's words are still to be read.
  for (const e of next.takeEvents()) if (e.type === 'tip') hud.event(e, performance.now() / 1000);
  if (next === solitary) {
    // Nobody sees the match yet: the time to find out how much this machine can draw. A second at most, and only before the first one.
    quality.unseen = true;
    for (let was = performance.now(), end = was + 1500; quality.unsure && session === next && performance.now() < end;) {
      await new Promise((done) => requestAnimationFrame(done));
      const now = performance.now();
      view.render(next.world, next.me, controls, Math.min(0.1, (now - was) / 1000), 0);
      was = now;
    }
    next.takeEvents();
    // The key that said "go on" is not also a blow.
    controls.read();
    if (session !== next) return;
  }
  // Alone you chose who you are, and there is nobody to wait for.
  const night = next === solitary ? solitary.game.world : undefined;
  if (night?.phase === 'reveal') night.time = Math.max(night.time, REVEAL_TIME);
  diary.begin(next.world, next.me, { match: (next as HostSession).match, people: next.world.players.filter((p) => !p.bot).length, host: next instanceof HostSession });
  loading = false;
  // The card with who you are stands as long as it always did, and only then comes the film.
  // A guest who was long in loading still takes the match for just begun: first the news, or the film would come up and go at once.
  const [known, since] = [next.world.time, performance.now()];
  const late = !(next instanceof HostSession) && since - shown > 7000;
  const film = () => {
    if (!films || session !== next || finished) return;
    if (late && next.world.time === known && performance.now() - since < 1000) return void setTimeout(film, 50);
    if (next.world.phase === 'reveal' || next.world.killerWait > 14) opening.begin();
  };
  const rest = shown + REVEAL_TIME * 1000 - performance.now();
  if (rest > 0) setTimeout(film, rest);
  else film();
  note('step', { what: 'in the match', ms: performance.now() });
}

/** The island already standing behind the menu, for the first practice. */
let spare: number | undefined;
/** The deck of whoever plays alone. A room has its own. */
const deck = new Deck(localStorage.getItem('deck'), () => inDeck(crowd()));
const anyMap = () => {
  const { house } = card(deck.tonight(toLearn() > 0));
  const asked = map();
  return asked === undefined ? nextIsland(undefined, house ?? 'none') : house || escaping() ? askedLock(asked, wanted() ?? house) : asked;
};
/** How often a match has been asked for. */
let asked = 0;
/** An island for that match is being built. */
let raising = false;
/** Builds an island a few milliseconds at a time, so that the page never stands still. The match that follows finds it ready. */
async function raiseIsland(isle: number, size: number): Promise<void> {
  let from = performance.now();
  return prepareIsland(isle, size, async () => {
    // Behind the loading picture only a rope burns, and the island may take longer turns.
    if (performance.now() - from < (raising ? 30 : share())) return;
    await rest();
    from = performance.now();
  });
}
/** The same for a match somebody waits for. False when they changed their mind. The last match ends first: it needs its own island. */
async function raiseFor(isle: number, size: number, running = true): Promise<boolean> {
  const turn = ++asked;
  raising = true;
  standing = '';
  session = undefined;
  controls.lay();
  // Browsers allow this only right after a click.
  void controls.lock();
  await raiseIsland(isle, size);
  // Whoever runs a match needs the physics engine. Guests do not wait for it.
  if (running) await engine();
  if (turn === asked) raising = false;
  return turn === asked && !session;
}

// The first step of the physics compiles it, a tenth of a second or two. A worker takes it first, and Chrome shares the result.
void physicsReady.then(async () => {
  // Only whoever runs a match needs it, so a match that loads goes first.
  while (loading) await new Promise((done) => setTimeout(done, 3000));
  const worker = new Worker(new URL('./sim/rehearse.worker.ts', import.meta.url), { type: 'module', name: 'rehearse' });
  worker.onmessage = worker.onerror = () => worker.terminate();
}).catch(() => undefined);
gently(() => stage.covers && !session && !raising && !loading);
// The menu's own picture first, however long a slow computer takes. Two at once and both stand still.
const setReady = Promise.race([stage.ready, new Promise<void>((done) => setTimeout(done, 20000))]);
void setReady.then(() => settled());
// Four people at the fire weigh as much as the engine, and they are seen first.
void setReady.then(async () => {
  // A guest does not need it to begin, so a match that loads has the line to itself. Whoever runs one asks for it at once.
  while (raising || loading) await new Promise((done) => setTimeout(done, 1000));
  return engine();
});
/** Get the graphics card going on a match nobody plays, while people are still in the menu. */
async function warmUp(): Promise<void> {
  // The set behind the menu first: it uses the same shaders.
  await setReady;
  waiting.ahead(look);
  if (session || asked) return;
  // Somebody who came by a link has the island of that room already.
  if (standing) return;
  await standBy((spare = anyMap()), islandFor({}, 5));
}
/** The island that stands or is being built behind the menu or the room. */
let standing = '';
async function standBy(isle: number, size: number): Promise<void> {
  const key = `${isle}/${size}`;
  if (session || raising || standing === key) return;
  standing = key;
  // One after the other: the ground of one island is never drawn on the next.
  const before = building;
  let done = () => {};
  building = new Promise<void>((ok) => (done = ok));
  await before;
  try { await stand(isle, size, () => !session && !raising && standing === key); } finally { done(); }
}
let building: Promise<unknown> = setReady;
async function stand(isle: number, size: number, wanted: () => boolean): Promise<void> {
  if (!wanted()) return;
  const me = { ...member(), bot: false };
  await raiseIsland(isle, size);
  if (!wanted()) return;
  await view.ahead();
  if (!wanted()) return;
  // The computer players' map of it is remembered, so the match does not make it again.
  for (const _ of surveying()) await rest();
  if (!wanted()) return;
  // Only its island is looked at, nothing in it ever moves.
  const still = new Game(fillWithBots([me], 5), seed(), isle, undefined, size, undefined, true);
  await rest();
  // Nobody waits for this one.
  if (wanted()) await view.begin(still.world, 0, undefined, 300000);
}

async function practice(role: Role): Promise<void> {
  practiceRole = role;
  const me = { ...member(), bot: false, wants: role };
  const tonight = deck.tonight(toLearn() > 0);
  // Since the spare one was built the night may have changed.
  const isle = spare !== undefined && spare >= LOCKED === !!card(tonight).house ? spare : anyMap();
  spare = undefined;
  waiting.begin(role);
  if (!(await raiseFor(isle, islandFor({}, crowd()))) || lobby) return;
  deck.took(tonight);
  localStorage.setItem('deck', deck.saved);
  const round = new HostSession(fillWithBots([me], crowd()), new Map(), 0, seed(), () => undefined, isle, undefined, undefined, islandFor({}, crowd()), undefined, matchNight(tonight, crowd()));
  round.kegs(booming([toBang()])).nooses(hanging(booming([toBang()])));
  // The first rounds alone are easier.
  const rounds = Number(localStorage.getItem('practised') ?? 0);
  round.soften([0.9, 0.65, 0.4][rounds] ?? 0.2);
  localStorage.setItem('practised', String(rounds + 1));
  void play(alone(round));
}

const askEnd = sure($<HTMLButtonElement>('calloff'), () => {
  if (session instanceof HostSession) session.callOff();
  $('pause').hidden = true;
});
/** Whoever runs a room's match can go straight to its ending, for everybody in it. Alone, Leave does as much. */
function offerEnd(): void {
  const may = !!lobby && session instanceof HostSession && session.mayCallOff;
  askEnd.calm();
  $('calloff').hidden = !may;
  $('calloff').textContent = lobby && may && (session as HostSession).crowd ? 'End for all' : 'End match';
}

/** Somebody more may come, as long as there is room for them. */
function offerSeat(): void {
  $('more').hidden = lobby ? lobby.shut || session?.world.duel?.runs.length === 1 || lobby.who.length >= MAX_PLAYERS : navigator.onLine === false;
}

function finish(): void {
  if (!session) return;
  finished = true;
  observe();
  whole.played();
  void stay();
  nightOver();
  controls.unlock();
  controls.lay();
  $('pause').hidden = true;
  $('end').hidden = false;
  stage.results(session.world, session.me);
  stage.show('end');
  const { duel: fight } = session.world;
  const chime = () => sound.play(won === undefined ? 'off' : won ? 'win' : 'lose');
  const won = fight ? duelScreens.over(session.world, session.me, chime) : showResults(session.world, session.me, stage.spots(), hud.ending);
  $('again').hidden = !!lobby && (!lobby.hosting || session.world.duel?.runs.length === 1);
  $('hold2').hidden = !$('again').hidden || fight?.runs.length === 1;
  offerSeat();
  // After both rounds of a duel it waits for the crown.
  if (fight?.runs.length !== 2) chime();
  // Called off: nobody won, so there is nothing to tell. Nor does anybody wait for a show between two rounds.
  if (won === undefined || fight) return void reel.offer();
  // Without it the ending is what it was.
  const on = session;
  view.finale.held = true;
  void theShow().then(({ ShowTime }) => {
    if (session === on && finished) ending = emotes.crowd = new ShowTime(view, sound, reel, on);
  }).catch((e) => { console.error(e); if (session === on && finished) { view.finale.release(); void reel.offer(); } });
}

// --- The clock ---------------------------------------------------------------------------

let wall = Date.now();
addEventListener('online', () => lobby?.online());
const away = new Away((x, y, z) => view.spot(x, y, z));
/** When the last picture was drawn, on the picture's own clock. */
let drawnAt = 0;
ready.go = () => void controls.lock();
ready.turned = () => {
  const { role, look } = session!.world.players[session!.me];
  waiting.turn(role, session!.world.killerLook);
  if (role !== 'killer') waiting.alone(look, true);
};
// Whoever had not finished is in the match all the same.
ready.over = () => { controls.read(); if (!controls.active) void controls.lock(); };

/**
 * Pictures set the pace: each first brings the match up to its own moment, so everybody glides. Read off the clock whenever the code
 * gets round to it, bodies would tremble by centimetres. The ticker takes over when no pictures come: a hidden tab, or loading.
 * It keeps a little behind, so the next picture never finds the match ahead of it.
 */
startTicker(1000 / 120, () => {
  const now = performance.now();
  // The computer slept, or the phone was locked.
  if (Date.now() - wall > 12000 && !loading) lobby?.wake();
  wall = Date.now();
  const needed = loading || now - drawnAt > 50;
  if (needed) run(now - 25);
  return needed;
});

/** Alone nobody is kept waiting, so a pause is one: a call or a locked phone must not cost the match. Half a second still runs: hands put down what they hold, legs stop. */
let still = 0;
const doze = new Doze();
function run(now: number): void {
  if (now <= clock) return;
  const alone = !lobby && playing && !finished && !loading && !$('pause').hidden;
  const begun = performance.now();
  const passed = (now - clock) / 1000;
  pace.pass(passed, !loading && !!(session as HostSession | undefined)?.crowd);
  clock = now;
  if (studio.still || (alone && still > 30)) pace.forget();
  // Behind the loading picture the match may fall behind, but the page may not stand still.
  while (!(loading && performance.now() - begun > 8) && pace.step()) {
    const keys = playing && !finished && opening.hold(controls.read());
    // What is pressed at the loading picture moves nobody.
    const input = keys && !loading && !ready.open ? keys : idleInput(controls.yaw);
    input.here = ready.here(playing && !loading, !document.hidden);
    if (session && playing && !finished) {
      if (!loading) diary.uses(input);
      interact.press(input, session.world, session.me);
    }
    if (finished && ending?.takeWant()) input.act = true;
    if (session && playing && !finished) doze.step(session.world, session.me, input);
    // While somebody is awaited nobody moves. A host sees to that itself.
    if (lobby?.hosting || !lobby?.awaited) session?.tick(input);
    still = alone ? still + 1 : 0;
    // The engine may start while the pause is open.
    if (!$('calloff').hidden && !(session as HostSession | undefined)?.mayCallOff) offerEnd();
  }
  if (playing && !finished && !loading) {
    diary.waits = !!lobby?.awaited;
    if ($('hud').classList.contains('mapped')) diary.uses({ map: true });
    observe();
  }
}

let last = performance.now();
/** Seconds since the menu was last drawn. */
let idle = 0;
let wasGhost = false;
/** Whose turn it is on a weak machine, and seconds since each had one. */
let turn = false;
const since = { signs: 0, ears: 0 };
let wasUnder = 0;
/** The totem opens its mouth. */
function utter(tip: Tip): void {
  if (!tip.by) view.speak(tip.aside);
  sound.hear(tip);
}
const behind = new Behind();
function draw(now: number): void {
  requestAnimationFrame(draw);
  const from = performance.now();
  quality.turn(now);
  // The match goes on at every turn of the screen. The picture may come at every second one, evenly.
  if (session && !loading && !finished) {
    run(now);
    drawnAt = now;
    if (quality.skips(now)) return;
  }
  picture(now);
  if (session && !loading) quality.worked = (performance.now() - from) / 1000;
}
function picture(now: number): void {
  // Some browsers round their clock: two pictures may bear the same time.
  const dt = Math.min(Math.max((now - last) / 1000, 0.0005), 0.1);
  last = now;
  if (!loading) run(now);
  drawnAt = now;
  controls.fingers?.among(!!lobby);
  const time = now / 1000;
  view.tuning = settingsBoard.isOpen;
  // A chapter of How to play is a lesson, played alone.
  view.hunted = !!session && !session.world.lesson;
  emotes.dress();
  away.update(lobby, playing && !finished && !loading ? session : undefined, time);
  if (!session || loading) {
    tutorial.update(undefined, time);
    // The menu moves as smoothly as the screen can. Loading pictures move slowly: 30 a second, and loading gets the rest.
    idle += dt;
    if (idle < (!document.hasFocus() ? 0.06 : session ? 0.03 : 0)) return;
    if (session && ready.open) ready.update(session.world, session.me, !!lobby?.awaited);
    else if (session) waiting.people(session.world.players, session.me);
    else if ($('card').hidden) stage.render(idle, time);
    idle = 0;
    signs();
    return;
  }
  if (reel.step(now)) return;
  // The card with your role still covers it: the time to find out how much this machine can draw.
  quality.unseen = !$('card').hidden;
  session.frame(Math.min(1, Math.max(0, pace.owed + Math.min(0, now - clock) / 1000) / TICK), now);
  if (ending?.step(now)) return;
  const { me } = session, world = doze.see(session.world, me);
  const seen = asSeen(world, me);
  const mine = world.players[me];
  // Back from the dead, somewhere else: look at open ground, not at whatever the ghost was looking at.
  if (wasGhost && mine.status === 'up') {
    controls.yaw = lookOut(mine);
    controls.pitch = 0.05;
  }
  wasGhost = mine.status === 'ghost';
  // The ground lets him out somewhere else, in the black: he looks at open ground towards whoever is nearest.
  if (mine.under >= MOVED && wasUnder < MOVED) {
    const prey = world.players.filter((p) => p !== mine && p.status === 'up').sort((a, b) => dist(a, mine) - dist(b, mine))[0];
    controls.yaw = lookOut(mine, prey);
    controls.pitch = 0;
  }
  // He looks into the mouth that takes him.
  if (mine.under > 0 && wasUnder <= 0 && swallowing(world) === mine) {
    const stone = world.items.find((i) => i.kind === 'totem')!;
    controls.yaw = Math.atan2(stone.x - mine.x, stone.z - mine.z);
    controls.pitch = 0;
  }
  wasUnder = mine.under;

  tutorial.update(session, time);
  if (tutorial.watch) {
    const off = Math.atan2(tutorial.watch.x - mine.x, tutorial.watch.z - mine.z) - controls.yaw;
    controls.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-4 * dt));
  }
  opening.step(time, world, me);
  const news = [...unsaid, ...session.takeEvents(), ...tutorial.takeEvents()];
  unsaid = opening.on ? news.filter((e) => e.type === 'tip') : [];
  for (const e of news) {
    if (unsaid.includes(e)) continue;
    const waits = hud.event(e, time);
    interact.event(e, world, me);
    reactions.event(e, world, me);
    hunter.event(e, world);
    // On a slow line the epilogue may come after the results are up.
    if (e.type === 'end' && finished && !world.duel) showResults(world, me, stage.spots(), e);
    view.effects.event(e, world);
    if (e.type === 'tip') { if (!waits) utter(e); }
    else sound.hear(e);
    heard(e);
    if (e.type === 'sound') {
      if (e.name === 'yell') view.speak();
      if (e.name === 'cannon') {
        view.fired(e);
        const d = dist(e, mine);
        if (d < 26) view.bump(1.8 * (1 - d / 26));
        view.creatures.scare(e.x, e.z);
      }
      if (e.name === 'flock') view.flight.rise(e, view.camera.position, time);
      if (e.name === 'groan') view.dust.rise(e, view.camera.position, time);
      if (e.name === 'laugh') view.limber(world, me);
      if ((e.name === 'hit' || e.name === 'punch') && dist(e, mine) < 6) view.bump(0.7);
    }
    if (e.type === 'blast') {
      // You feel it in your knees long before you see who lit it.
      const d = dist(e, mine);
      if (d < 32) view.bump(2.2 * (1 - d / 32) ** 1.5);
      view.creatures.scare(e.x, e.z);
    }
    if (e.type === 'shot') {
      if (e.hit === me) view.bump(1);
      // Birds go up over the place, so everybody can see where it was.
      view.creatures.scare(e.x, e.z);
    }
  }
  if (ready.open) ready.update(world, me, !!lobby?.awaited);
  else if (world.phase === 'reveal') waiting.people(world.players, me);
  if (playing) {
    // Would it hit? The signs, the dot and the thumb's button ask. He is further than a guest sees him.
    const eye = controls.first ? { yaw: 0, pitch: 0 } : controls.lead;
    const aim = aiming.update(seen.signs, me, controls.yaw + eye.yaw, controls.pitch + eye.pitch, session instanceof GuestSession ? Math.min(0.4, (session.trip + session.delay) / 1000) : 0);
    hud.sure = aim.sure;
    controls.armed = !finished && !!world.players[me] && world.players[me].role !== 'killer' && !!gunOf(world, world.players[me]);
    hud.onAir = voice.calls;
    if (controls.fingers) controls.fingers.onAir = hud.onAir;
    controls.pocketed = !finished && !!pocketOf(world, world.players[me] ?? { gadget: -1 });
    controls.slow = finished ? 1 : view.eye.slow;
    hud.pushes = controls.pushes;
    hud.mapYaw = controls.yaw;
    interact.lead = aim.spot;
    hud.opens(sound.airy = quiet.update(seen.signs, me));
    // Weak machines: signs and ears take turns, each every other picture.
    const turns = PLAIN && !finished && view.ready;
    turn = !turn;
    since.signs += dt;
    since.ears += dt;
    if (!turns || turn) {
      hud.calls = view.calls;
      hud.update(seen.signs, me, time, since.signs, controls.held('Tab') || controls.held('KeyM'), view.ready && !opening.on, seen.ears);
      if (hud.spoken) utter(hud.spoken);
      hud.spoken = undefined;
      since.signs = 0;
    } else hud.follow(seen.signs, me, time);
    interact.update(seen.signs, me, dt, time);
    hunter.update(world, me, dt, time, !sound.live);
    duelScreens.frame(world);
    sound.listening = hunter.hears;
    bargain.update(world, me);
    // Not with the map or the pause open, nor in the first moments.
    const face = settings.faces ? reactions.update(seen.signs, me, time, dt, !$('pause').hidden || !$('card').hidden || $('hud').matches('.mapped, .opening')) : undefined;
    const whose = face && world.players[face.who];
    portrait.update(face, whose ? lookKey({ role: 'survivor', look: whose.look }, world.killerLook) : '', face?.who === me, dt, time, face && face.who !== me ? hud.portrait(face.who) : undefined);
    controls.fingers?.update(world, me, session instanceof GuestSession ? session.trip : 0, aim.sure);
    controls.fingers?.show(hud.first);
    controls.fingers?.teach(hud.teaches);
    if (!turns || !turn) {
      sound.tick(since.ears, seen.ears, me);
      sound.leaves(view.finale.on ? view.finale.gone : -9);
      sound.wild(view.creatures.animals, view.touchables.people);
      since.ears = 0;
    }
    // The first night has no results.
    if (world.phase === 'over' && !finished && !world.lesson) finish();
  }
  emotes.update();
  if (playing && !finished && $('card').hidden) stage.show();
  // The settings lie over the card, and what is chosen there is measured again.
  const rests = behind.still(ready.open && !settingsBoard.isOpen, quality.known, dt);
  if (!stage.covers && !rests) view.render(seen.eyes, me, controls, dt, time, world);
  const ground = view.ground();
  if (ground && playing && !finished) sound.stone(ground);
  stage.render(dt, time);
  if (finished) signs();
}

/** When the names of the ending were last to be seen. For a moment after that they still fade. */
let named = -1e4;
/** Names hang over the people on the set, wherever the camera drifts. */
function signs(): void {
  if (!stage.covers && stage.showing !== 'menu' && stage.showing !== 'lobby') return;
  if (finished) {
    if (document.body.dataset.finale === 'roles') named = last;
    if (last - named < 700) hangNames([...$('results').children] as HTMLElement[], stage.spots());
  } else if (!$('lobby').hidden && !stage.covers) {
    // The photograph or the home screen still stands. After a match it is the boat, where nobody is at your place.
    if ((document.body.dataset.stage ?? 'menu') !== 'menu') return;
    hangSigns([$('self')], stage.spots());
    naming.seen();
  } else if (!$('lobby').hidden) {
    hangSigns(([...$('members').children] as HTMLElement[]).map((row) => (row.classList.contains('mine') ? $('self') : row)), stage.spots());
    naming.seen();
  } else if (!$('home').hidden) hangSigns([$('self')], stage.spots().slice(0, 1));
}

// --- Menus ----------------------------------------------------------------------------------

// Older versions stored earned pins separately from the character.
for (const key of ['deeds', 'things', 'wears']) localStorage.removeItem(key);
const nameBox = $<HTMLInputElement>('name');
nameBox.value = localStorage.getItem('name') ?? '';
/** Whoever you were given the first time, you stay. */
let look = nth(localStorage.getItem('look') ?? Math.floor(Math.random() * LOOKS), LOOKS);
localStorage.setItem('look', String(look));
let posing = 0;
function wear(next: number): void {
  look = (next + LOOKS) % LOOKS;
  localStorage.setItem('look', String(look));
  // The photograph behind the scene shows you as well. Only the last one you stop at is fetched.
  clearTimeout(posing);
  posing = window.setTimeout(() => (window as { pose?: (look: number) => void }).pose?.(look), 2500);
  if (!lobby) return stage.setFriends([member()]);
  lobby.change(member());
  gather();
}
/** Everybody round the fire. */
function gather(list: Member[] = lobby?.who.length ? lobby.who : [member()]): void {
  fillRoom(list, lobby?.me ?? 0, lobby?.faces);
  stage.setFriends(list);
  stage.remember(list.filter((_, i) => i !== (lobby?.me ?? 0)).map((m) => m.name));
}
document.querySelectorAll<HTMLButtonElement>('[data-look]').forEach((b) => {
  const step = Number(b.dataset.look);
  b.innerHTML = icon(step < 0 ? 'left' : 'right');
  b.onclick = () => {
    // From here on it is your own choice.
    localStorage.removeItem('dealt');
    wear(look + step);
  };
});

/** You came with a look that was dealt to you, and somebody here has the same one: you get another. Chosen ones are never touched. */
let apart = 0;
function unlike(list: Member[], me: number, waited = false): void {
  clearTimeout(apart);
  if (!localStorage.getItem('dealt')) return;
  const looks = list.map((m) => m.look);
  const other = otherLook(looks, me, LOOKS, waited);
  if (other !== undefined) wear(other);
  // Whoever came after me gets the first word. They stay as they are? Then they chose it.
  else if (!waited && looks.some((l, i) => i !== me && l === looks[me])) apart = window.setTimeout(() => lobby && !playing && !raising && unlike(lobby.who, lobby.me, true), 1500);
}

/** Whom the others wait for: the host is the first in the list. */
function waitFor(list: Member[]): string {
  return `You’re in when ${callOf(list[0])} starts`;
}

function member(): Member {
  const name = plain(nameBox.value, 14);
  localStorage.setItem('name', name);
  return { name: name || 'Tourist', look, ...(toLearn() ? { fresh: toLearn() } : {}), ...(toBang() ? { quiet: toBang() } : {}) };
}

/** The sign over your head. Friends see the name a moment after the last letter, or when you are done. */
let telling = 0;
function call(): void {
  clearTimeout(telling);
  lobby?.change(member());
}
nameBox.addEventListener('input', () => {
  localStorage.setItem('name', nameBox.value.trim());
  askName();
  clearTimeout(telling);
  telling = window.setTimeout(call, 250);
});
nameBox.addEventListener('blur', call);
const naming = new Naming($('self'), nameBox);
/** Among friends the sign asks for a name until there is one. Nothing waits for it. */
function askName(): void {
  $('self').classList.toggle('asks', !nameBox.value.trim() && (!!guestOf || !!lobby));
}

slots($('tiles'));
const codeTiles = slots($('code'));
/** The camp answers what the host chose, and shows the computer players who will come. */
const camp = () => {
  const rules = lobby?.rules ?? {}, people = lobby?.who.length ?? 1;
  const bots = seatsFor(rules, people, SEATS) - people;
  // Whoever sits at the fire needs no head on the post.
  fillBots(stage.setRules(rules, bots, people) ? 0 : bots);
};
const house = new HouseBoard(() => lobby, SEATS, camp);
/** What the host changed, and what comes of it. */
const hosted = () => { house.show(); camp(); };
let entering = 0;
/** One tap on a game, and it goes through the same door as a code. */
const games = new Games((code, host) => void openRoom(code, false, { host }));
/** On the way into somebody's room, and nobody has answered yet. `picked`: from the list, or a code typed in. */
let seeking: { code: string; picked?: { host?: string } } | undefined;
let patience = 0;
function noAnswer(): string {
  if (navigator.onLine === false) return 'You’re offline. Reconnect and try again.';
  if (seeking?.picked?.host) return 'No answer. Try another game.';
  return seeking?.picked ? 'No answer yet. Check the code with your friend.' : 'No answer yet. Ask your friend to keep the room open.';
}
function seek(next?: typeof seeking): void {
  clearTimeout(patience);
  seeking = next;
  $('lobby').classList.toggle('seeks', !!next);
  $('retry').hidden = true;
  $('leave').textContent = !next ? 'Leave' : next.picked && !next.picked.host ? 'Edit code' : 'Back';
  if (!next) return;
  const offline = navigator.onLine === false;
  $('wait').textContent = offline ? noAnswer() : next.picked ? `Joining ${next.picked.host || next.code}` : 'Finding your friend';
  $('wait').classList.toggle('busy', !offline);
  if (offline) {
    $('retry').hidden = false;
    return;
  }
  patience = window.setTimeout(() => {
    $('wait').textContent = noAnswer();
    $('wait').classList.remove('busy');
    $('retry').hidden = false;
  }, NO_ANSWER);
}
/** Strangers find this room in the list. Whoever takes a room over that they did not find there keeps it to those with the code. */
let listed = false;
let shown = '';
function tellList(): void {
  const mine = !!lobby?.hosting;
  $('listed').hidden = !mine;
  $('listed').ariaChecked = String(listed);
  $('listed').querySelector('span')!.textContent = listed ? 'Public' : 'Code only';
  const { name, look } = member();
  const room = mine && listed && !lobby!.shut ? { code: lobby!.code, host: name, look, people: Math.max(1, lobby!.who.length), most: MAX_PLAYERS, playing: raising || loading || (playing && !finished) } : undefined;
  if (mine) sessionStorage.setItem('listed', listed ? lobby!.code : '');
  const says = room ? JSON.stringify(room) : '';
  if (says === shown) return;
  shown = says;
  showRoom(room);
}
$('listed').onclick = () => {
  listed = !listed;
  localStorage.setItem('listed', listed ? 'yes' : 'no');
  tellList();
};
// A new name, a match that begins or ends: whatever changes is there a second later.
setInterval(tellList, 1000);
const comeback = new Comeback($('rejoin'), $('host'), member, (code) => void openRoom(code, false));
async function openRoom(code: string, made: boolean, picked?: { host?: string }): Promise<void> {
  const turn = ++entering;
  comeback.stop();
  const key = await claimKey(code);
  if (turn !== entering) return;
  // Whoever made the room and closed the tab makes it again, with the match that was on.
  const hosting = made || isHost(code, key);
  const old = hosting ? keptMatch(code, key) : undefined;
  // A match that was on goes on at once.
  if (old) await engine();
  if (turn !== entering) return;
  lobby?.close();
  garland.enter(code);
  codeTiles.show(code);
  lobby = undefined;
  gather();
  $('start').hidden = !hosting;
  $('duel').hidden = true;
  fillWhom();
  hosted();
  $('wait').textContent = '';
  $('wait').classList.remove('busy');
  seek(hosting ? undefined : { code, picked });
  history.replaceState(history.state, '', `#${code}`);
  // Practice was asked for and has not begun: its loading picture would stay over the room.
  if (raising) showMenu('lobby');
  else show('lobby');
  const called = performance.now();
  let met = hosting;
  const reached = (failed: boolean, why?: string) => {
    seek();
    if (met && failed) note('step', { what: `room closed, ${why}` });
    if (!met) note('join', { ms: Math.round(performance.now() - called), relays: Object.values(getRelaySockets()).filter((s) => s.readyState === 1).length, failed, why });
    met = true;
  };
  // Away for long, a friend may be running it by now. Then I am a guest in it.
  lobby = new Lobby(code, hosting && !(old && longAgo(code, key)), member(), {
    moved(mine) {
      if (mine) seek();
      if (!mine) forgetRoom(code, key);
      $('start').hidden = !mine;
      showDuel();
      if (mine) $('wait').textContent = '';
      hosted();
      if (finished) $('again').hidden = !($('hold2').hidden = mine);
    },
    members(list, running, called = false) {
      reached(false);
      without = running && !called;
      offerSeat();
      gather(list);
      if (lobby && !running && !playing) unlike(list, lobby.me);
      showDuel();
      hosted();
      const hosting = !lobby || lobby.hosting;
      // Whoever is being taken into the match sees only that something moves.
      $('wait').classList.toggle('busy', !hosting && called);
      if (!hosting) $('wait').textContent = running && !called ? 'You are in as soon as a place is free.' : '';
      fillWhom(hosting || running || called ? undefined : list[0]);
      $('hold2').textContent = waitFor(list);
      if (!hosting && !running && (session || !$('card').hidden)) showMenu('lobby');
    },
    ahead: (isle, size) => void standBy(isle, size),
    raise(world, me) {
      waiting.begin(world.players[me].role, world.killerLook, false, !!world.lesson, world.players.length);
      duelScreens.card(world, me);
      return raiseFor(world.map, world.size, false);
    },
    start(next) {
      remember(code);
      rememberPage(code);
      void play(next);
    },
    keep(pack) {
      keepRoom(code, key);
      keepMatch(code, key, pack);
    },
    other(playing, again, build) {
      if (!lobby) return;
      seek();
      void renew(lobby, playing ? build : undefined);
      if (lobby.hosting || !(playing || again)) return;
      $('wait').classList.remove('busy');
      $('wait').textContent = playing ? 'Your friend is playing a different version.' : 'Your friend has an older page. Ask them to reload it.';
    },
    emote(who, seat, emote) {
      const key = stage.emote(stage.showing === 'end' ? seat : who, emote);
      const at = session?.world.players[seat];
      const look = key ?? (at && (at.role === 'killer' ? session!.world.killerLook : String(((at.look % 8) + 8) % 8)));
      // From where they stand in the picture. You yourself are heard in the middle.
      const spots = stage.spots(), spot = seat === session?.me || who === lobby?.me ? undefined : stage.showing === 'end' ? spots.find((s) => s.id === seat) : spots[who];
      if (look) sound.call(who, look, emote, spot ? (spot.x / innerWidth) * 2 - 1 : 0);
      ending?.cheer(seat, emote);
    },
    cut(off) {
      if (!lobby) return;
      if (seeking && !off) return seek(seeking);
      $('wait').textContent = off ? 'Trying to connect. Check your internet.' : lobby.hosting ? '' : 'Finding your friend';
      $('wait').classList.toggle('busy', off || !lobby.hosting);
    },
    slow() {
      $('wait').textContent = noAnswer();
      $('wait').classList.remove('busy');
    },
    stuck(yes) {
      const mine = !lobby || lobby.hosting;
      if (yes) $('wait').textContent = `${mine ? 'A friend cannot get in' : 'Still trying'}. Try the same Wi-\u2060Fi.`;
      else if (mine) $('wait').textContent = '';
    },
    waiting() {
      // The results stay up until they have been read, and in a match everybody stands still.
      if ((session || !$('card').hidden) && !finished && !lobby?.awaited) showMenu('lobby');
      $('wait').textContent = 'Waiting for your friend to come back';
      $('wait').classList.add('busy');
    },
    off(who) {
      showMenu('lobby');
      $('wait').textContent = who && `${who} left`;
      $('wait').classList.remove('busy');
    },
    closed(reason) {
      const chose = !!seeking?.picked;
      reached(true, whyOf(reason));
      lobby = undefined;
      tellList();
      history.replaceState(history.state, '', location.pathname + location.search);
      if (finished) {
        $('hold2').hidden = true;
        offerSeat();
      } else showMenu(chose ? 'games' : 'home', reason);
    },
  }, undefined, key, old);
  // A room of one's own begins with what its host chose last time.
  if (made) lobby.choose(keptRules());
  listed = made ? localStorage.getItem('listed') !== 'no' : lobby.hosting ? sessionStorage.getItem('listed') === code : !!picked?.host;
  tellList();
  // From here the big button opens a room of one's own again, so it says so.
  guestOf = '';
  $('host').textContent = 'Play';
  askName();
  // Who you are is asked right here. With a keyboard one can type at once.
  // Whoever holds a key down to talk would write it into the name.
  naming.open(!controls.touch && !(voice.on && settings.push));
  // Practice takes another one from here on.
  if (lobby.hosting) lobby.prepare(SEATS, spare);
  spare = undefined;
}

/** Two versions of the game met in a room. Whoever has the old page gets the new one, a host only when no match is on. */
let renewing: Lobby | undefined;
async function renew(room: Lobby, build?: string): Promise<void> {
  if (renewing === room) return;
  renewing = room;
  if (!room.hosting && build) {
    const back = await roomPage(room.code, build);
    if (back && room === lobby && !room.hosting && !session) return location.replace(back);
  }
  const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
  // Right after a release the server may hand out the old page for a little longer.
  for (let n = 0; n < 12 && room === lobby; n++) {
    const script = await otherPage();
    while (script && room === lobby && room.hosting && (session || raising)) await pause(500);
    if (room !== lobby || (!room.hosting && (session || room.who.length))) break;
    if (script && room === lobby) return goTo(script);
    await pause(5000);
  }
  if (renewing === room) renewing = undefined;
}

function leaveRoom(): void {
  const turn = ++entering;
  garland.enter('');
  // A match that is on can be gone back to. Without one the room closes with its host.
  const on = !!lobby && playing && !finished;
  const left = lobby;
  // A friend goes on hosting. With nobody there, the match waits for me here.
  gone = (left ? left.handOver() : Promise.resolve(true)).then(async (taken) => {
    if (!taken) left!.close('', on);
    // Let the last word go and the old line close before listening in the same room.
    if (left) await new Promise((done) => setTimeout(done, 400));
    if (turn === entering && !lobby) void comeback.listen();
  });
  // Practice says nothing about the match with friends.
  if (left && !on) remember(undefined);
  lobby = undefined;
  seek();
  tellList();
  history.replaceState(history.state, '', location.pathname + location.search);
  showMenu();
}

/** Someone sent a link: the one big button joins them. */
let guestOf = '';
$('host').onclick = async () => {
  if (guestOf) return openRoom(guestOf, false);
  show('games');
};
$('make').onclick = async () => {
  const turn = entering;
  // Worked out in the background since the page came.
  await codeReady;
  // They went back, or into another room.
  if (turn !== entering || $('games').hidden) return;
  return openRoom(newCode(), true);
};
const joinCode = $<HTMLInputElement>('joincode');
function enterCode(): void {
  show('join');
  joinCode.focus();
  joinCode.select();
}
$('joiner').onclick = enterCode;
// The whole link pasted where the code belongs.
joinCode.addEventListener('paste', (e) => {
  const code = codeIn(e.clipboardData?.getData('text') ?? '');
  if (code.length !== 5) return;
  e.preventDefault();
  joinCode.value = code;
  joinCode.dispatchEvent(new Event('input', { bubbles: true }));
});
$('join').onsubmit = (e) => {
  e.preventDefault();
  const code = cleanCode(joinCode.value);
  if (code.length === 5) return openRoom(code, false, {});
  $('tiles').classList.add('wrong');
  shake($('tiles'));
  joinCode.setAttribute('aria-invalid', 'true');
  joinCode.focus();
};
joinCode.addEventListener('input', () => {
  const wrong = /[^a-z]/i.test(joinCode.value);
  $('tiles').classList.toggle('wrong', wrong);
  $('join').querySelector('label')!.textContent = wrong ? 'Use five letters' : 'Room code';
  if (wrong) joinCode.setAttribute('aria-invalid', 'true');
  else joinCode.removeAttribute('aria-invalid');
  $('join').querySelector<HTMLButtonElement>('.main')!.disabled = !joinCode.validity.valid;
});
nameBox.onkeydown = (e) => {
  // The Enter that brought you in is still held down.
  if (e.repeat && e.key === 'Enter') return;
  // In the room Enter must not run on into Start.
  if (e.key === 'Enter') controls.touch || lobby ? nameBox.blur() : $('host').focus();
  if (e.key === 'Escape') nameBox.blur();
};
$('practice').onclick = () => show('solo');
document.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((b) => {
  const role = b.dataset.role as Role;
  b.onclick = () => practice(role);
  // The one you point at steps up to the fire.
  b.onpointerenter = b.onfocus = () => pose(role === 'killer' ? 'fisherman' : String(look));
});
/** One screen back. What was asked for there and is still being built does not open any more. A loading picture stays until its match is there. */
const back = () => (raising && $('card').hidden ? showMenu() : show(!$('join').hidden ? 'games' : !$('school').hidden && $('chapters').classList.contains('whos') ? 'school' : 'home'));
document.querySelectorAll<HTMLButtonElement>('[data-back]').forEach((b) => (b.onclick = back));
$('leave').onclick = () => {
  const picked = seeking?.picked;
  leaveRoom();
  if (picked?.host) show('games');
  else if (picked) enterCode();
};
$('retry').onclick = async () => {
  const again = seeking;
  if (!again) return;
  seek(again);
  lobby?.close();
  const turn = ++entering;
  // The last try needs a moment to leave the line.
  await new Promise((done) => setTimeout(done, 600));
  if (turn === entering) void openRoom(again.code, false, again.picked);
};
$('quit').onclick = leaveRoom;
$('home2').onclick = leaveRoom;
$('start').onclick = async () => {
  const room = lobby;
  if (room && await raiseFor(...room.ahead(SEATS)) && room === lobby) room.start(SEATS);
};
/** Offered to whoever hosts exactly one friend. `false` here takes the button away again. */
const duels = true;
function showDuel(): void {
  $('duel').hidden = !duels || !lobby?.mayDuel;
  if (duels && lobby) waiting.runner(look);
}
/** From the results of a match back to the room. */
function toRoom(room: Lobby): void {
  room.finish();
  showMenu('lobby');
  // The room has told everybody the next island, but this page still had the last match then.
  void standBy(...room.ahead(SEATS));
}
async function duel(): Promise<void> {
  const room = lobby;
  if (!room?.mayDuel || !(await raiseFor(...room.arena)) || room !== lobby) return;
  // They may have gone while the island was built.
  if (room.mayDuel) room.challenge();
  else if (room.hosting) toRoom(room);
  else showMenu('lobby');
}
$('duel').onclick = () => void duel();
$('learn').onclick = () => show('school');
/** Phones have their own way to send a link. Elsewhere it is copied. */
async function invite(code = lobby?.code): Promise<void> {
  const url = `${location.origin}/#${code}`;
  try {
    // What was sent shows in the share sheet itself.
    if (controls.touch && navigator.share) return await navigator.share({ url });
    await navigator.clipboard.writeText(url);
  } catch {
    // They closed the share sheet, or the browser keeps the clipboard to itself. Then the code has to do.
    if (controls.touch && 'share' in navigator) return;
    shake($('code'));
    inviteSays('invite', 'Send the code', code);
    clearTimeout(said);
    said = window.setTimeout(inviteSays, 2200);
    return;
  }
  inviteSays('done', 'Copied');
  clearTimeout(said);
  said = window.setTimeout(inviteSays, 2200);
}
let said = 0;
/** `letters`: what is left to tell a friend. In a match the code stands nowhere else. */
function inviteSays(sign: Parameters<typeof icon>[0] = 'invite', words = 'Invite', letters = ''): void {
  $('callin').innerHTML = letters || icon(sign);
  $('callin').classList.toggle('round', !letters);
  $('callin').classList.toggle('done', sign === 'done');
  $('more').innerHTML = letters || `${icon(sign)}<span>${words}</span>`;
  $('more').ariaLabel = letters || words;
  $('invite').innerHTML = `${icon(sign)}${words}`;
  $('invite').classList.toggle('done', sign === 'done');
}
inviteSays();
$('invite').onclick = $('callin').onclick = () => void invite();
/** On the last page. After a match alone there is no room yet: the link goes out first, because browsers allow that only right at the press, and then its room opens. */
$('more').onclick = async () => {
  if (lobby) return invite();
  await codeReady;
  if (lobby || !finished) return;
  const code = newCode();
  void invite(code);
  showMenu('lobby');
  return openRoom(code, true);
};
$('resume').onclick = () => void controls.lock();
/** All the controls of this device (manual.ts). */
const manual = new Manual(controls.touch);
$('which').onclick = () => void manual.open(session?.world.players[session.me]?.role === 'killer');
$('again').onclick = () => {
  if (!lobby) practice(practiceRole);
  else if (lobby.duel && lobby.mayDuel) void duel();
  else toRoom(lobby);
};
controls.onMenu = (pad, now) => { if (!emotes.pad(pad)) padMenu(pad, now); };
const settingsBoard = new SettingsBoard(controls.touch, whole);
$('gear').innerHTML = icon('gear');
$('gear').onclick = $('tune').onclick = () => settingsBoard.open();
$('sound').innerHTML = $('hush').innerHTML = icon('sound');
$('sound').onclick = $('hush').onclick = () => hush(!silent());
follow(() => {
  sound.levels(settings.sounds, settings.music);
  for (const id of ['sound', 'hush']) $(id).setAttribute('aria-pressed', String(!silent()));
});
// Beside the way out it needs no board of its own.
document.querySelector('#lobby .voice')?.classList.add('round');
watchSelf();
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('menu').hidden && $('home').hidden && $('lobby').hidden) back();
});
// A host who reloads opens the same room again.
addEventListener('pagehide', () => {
  showRoom(undefined);
  lobby?.close('', true);
});
// Phones keep a page they left as it was, and show it again with every line cut.
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

if (controls.touch) {
  watchPhone();
  // Going back stops a match, closes what is open, and leaves only from the menu itself.
  mindBack(() => {
    if (emotes.open) emotes.close(0);
    else if (whole.back()) return true;
    else if (manual.isOpen) manual.close();
    else if (settingsBoard.isOpen) settingsBoard.back();
    else if (house.isOpen) house.back();
    else if (whatsNew.isOpen) whatsNew.close();
    else if (playing && !finished) controls.unlock();
    else if (!$('menu').hidden && $('home').hidden && $('lobby').hidden) back();
    else return playing || !!lobby;
    return true;
  });
}
// An installed app that is open already gets a friend's link as a new end of its address.
addEventListener('hashchange', () => {
  const code = cleanCode(location.hash);
  if (code.length !== 5 || code === lobby?.code) return;
  // Friends in a match are not left by a tap. A chapter and Practice wait for nobody.
  if (lobby && playing && !finished) return history.replaceState(history.state, '', `#${lobby.code}`);
  if (goesIn(code)) {
    if ($('menu').hidden) showMenu('lobby');
    void openRoom(code, false);
  } else {
    if (lobby) leaveRoom();
    askFirst(code);
    showMenu();
  }
});

/** A link goes straight in. But with voice left on, the microphone would open for whoever sent it, so a room I was never in takes one press first. */
const goesIn = (code: string) => knowsRoom(code) || (!!nameBox.value && !voice.on);
function askFirst(code: string): void {
  guestOf = code;
  $('host').textContent = 'Join';
}
if (controls.touch) holdRoom(() => lobby?.code);
const invited = cleanCode(location.hash) || (controls.touch ? heldRoom() : '');
// From here the buttons work. Until then the script in index.html answers.
document.body.dataset.up = 'yes';
// Without a graphics card nothing here can help. The browser's own switch can: said once.
const drawnBy = view.element.dataset.card ?? '';
const slowNote = SOFT.test(drawnBy) && !params.has('test') && !localStorage.getItem('soft') ? 'Slow? Turn on graphics acceleration in your browser settings.' : '';
if (slowNote) localStorage.setItem('soft', '1');
showMenu('home', slowNote);
if (invited.length === 5) {
  if (goesIn(invited)) void openRoom(invited, false);
  else {
    askFirst(invited);
    askName();
    if (!controls.touch) nameBox.focus();
  }
} else void comeback.listen();
// What was pressed before all this was here (index.html). Not when the link has already taken them into the room.
if (!lobby && !entering) document.getElementById(document.body.dataset.pressed ?? '')?.click();
// For scripts, and for public/playlog.js to say what was going on.
Object.assign(window, { game: () => ({ opening, ready, where: where(), ears: sound.health, doing: loading ? 'loading' : !playing ? 'menu' : finished ? 'results' : 'match', portrait, reactions, studio, idleInput, session, lobby, controls, view, stage, voice, reel, ending, places: PLACES, screens: duelScreens, decor: DECOR, hides: HIDING_SPOTS, locks: LOCKS, cannons: () => CANNONS, boat: BOAT, pier: PIER, land: landHeight, isle: { ROOFS, SPARE, BRIDGES, FALLS, STREAMS, ROADS, SPOTS } }) });
requestAnimationFrame(draw);
setTimeout(() => void warmUp().finally(() => stage.settle()), 200);
// The copy for playing offline is the whole game: it waits until the menu and its people have come, and never gets in the way of a match that loads.
function keepCopy(): void {
  if (loading || raising || (session && !playing)) return void setTimeout(keepCopy, 4000);
  // Of the photographs it keeps the one this page shows.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const shown = $<HTMLImageElement>('photo').currentSrc;
    if (shown) navigator.serviceWorker.controller?.postMessage({ photo: new URL(shown).pathname });
  });
  void navigator.serviceWorker.register('/sw.js');
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) setTimeout(keepCopy, 9000);
