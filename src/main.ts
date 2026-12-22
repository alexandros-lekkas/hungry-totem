import './style.css';
import { Sound } from './audio';
import { $, Hud, KEY_HELP } from './hud';
import { Controls } from './input';
import { Lobby, cleanCode, fillWithBots, newCode, type Member } from './net/lobby';
import { HostSession, type Session } from './net/session';
import { View } from './render/view';
import { TICK, idleInput, type Role } from './sim/game';
import { OBSTACLES, PLACES, dist } from './sim/island';
import { startTicker } from './ticker';

const params = new URLSearchParams(location.search);
let view: View;
try {
  view = new View($<HTMLCanvasElement>('view'));
} catch (error) {
  $('home').querySelectorAll('input, button').forEach((e) => ((e as HTMLButtonElement).disabled = true));
  $('note').textContent = 'This browser has 3D graphics (WebGL) turned off. Turn on hardware acceleration or try another browser.';
  throw error;
}
const hud = new Hud();
const sound = new Sound();

let session: Session;
let lobby: Lobby | undefined;
/** False on the menu, where bots play in the background. */
let playing = false;
let finished = false;
/** The menu always shows the same island, one where nothing blocks the view of the totem. */
const MENU_MAP = 1;
let practiceRole: Role = 'survivor';
let clock = performance.now();
let owed = 0;
let shownTick = performance.now();

const controls = new Controls(view.element, (locked) => {
  $('pause').hidden = locked || !playing || finished;
  if (locked) sound.wake();
});
controls.forced = params.has('test') && !controls.touch;
if (controls.touch) {
  $('touch').hidden = false;
  $('keys').hidden = true;
  document.body.classList.add('fingers');
  document.querySelectorAll<HTMLElement>('[data-key]').forEach((b) => controls.button(b, () => b.dataset.key!));
  // The prompt names a key. Pressing the prompt presses that key.
  controls.button($('prompt'), () => {
    const letter = $('prompt').querySelector('b')?.textContent;
    return letter ? `Key${letter}` : '';
  });
  $('pausebutton').onclick = () => controls.unlock();
}

// --- Matches ----------------------------------------------------------------------------

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];

function show(screen: 'home' | 'solo' | 'lobby'): void {
  for (const id of ['home', 'solo', 'lobby']) $(id).hidden = id !== screen;
}

function showMenu(screen: 'home' | 'solo' | 'lobby' = 'home', note = ''): void {
  playing = false;
  finished = false;
  controls.unlock();
  session = new HostSession(fillWithBots([], 5), new Map(), -1, seed(), () => undefined, MENU_MAP);
  view.begin(session.world, -1);
  $('note').textContent = note;
  for (const id of ['hud', 'pause', 'end', 'card']) $(id).hidden = true;
  $('menu').hidden = false;
  show(screen);
}

function play(next: Session): void {
  session = next;
  session.frame(1);
  session.takeEvents();
  playing = true;
  finished = false;
  const mine = session.world.players[session.me];
  controls.yaw = mine.yaw;
  view.begin(session.world, session.me);
  hud.begin(mine);
  $('menu').hidden = true;
  $('end').hidden = true;
  $('hud').hidden = false;
  $('pause').hidden = controls.active;
  void controls.lock();
}

function practice(role: Role): void {
  practiceRole = role;
  const me = { ...member(), bot: false, wants: role };
  play(new HostSession(fillWithBots([me], 5), new Map(), 0, seed(), () => undefined));
}

function finish(): void {
  finished = true;
  controls.unlock();
  hud.results(session.world, session.me);
  $('pause').hidden = true;
  $('end').hidden = false;
  $('again').hidden = !!lobby && !lobby.hosting;
  sound.play($('end').querySelector('h2')!.className === 'survivor' ? 'win' : 'lose');
}

// --- The clock ---------------------------------------------------------------------------

startTicker(1000 / 120, () => {
  const now = performance.now();
  owed = Math.min(owed + (now - clock) / 1000, 0.25);
  clock = now;
  while (owed >= TICK) {
    owed -= TICK;
    session.tick(playing && !finished ? controls.read() : idleInput(controls.yaw));
    shownTick = now;
  }
});

let last = performance.now();
function draw(now: number): void {
  requestAnimationFrame(draw);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  const time = now / 1000;
  session.frame(Math.min(1, Math.max(0, (now - shownTick) / 1000 + owed) / TICK));
  const { world, me } = session;
  const mine = world.players[me];

  for (const e of session.takeEvents()) {
    if (!playing) continue;
    hud.event(e, time);
    if (e.type === 'tip') {
      view.speak();
      sound.play('tip');
    }
    if (e.type === 'sound') {
      sound.play(e.name, e, mine);
      if (e.name === 'yell') view.speak();
      if (e.name === 'hit' && dist(e, mine) < 6) view.bump(0.7);
    }
  }
  if (playing) {
    hud.update(world, me, time, dt);
    const killer = world.players.find((p) => p.role === 'killer');
    const near = killer && killer !== mine && mine.status === 'up' && world.killerWait <= 0 ? 1 - dist(killer, mine) / 22 : 0;
    sound.tick(dt, mine.status === 'up' ? mine.speed : 0, near);
    if (world.phase === 'over' && !finished) finish();
  } else if (world.phase === 'over') showMenu(currentScreen(), $('note').textContent ?? '');
  view.render(world, me, controls, dt, time, !playing);
}

const currentScreen = () => (['home', 'solo', 'lobby'] as const).find((id) => !$(id).hidden) ?? 'home';

// --- Menus ----------------------------------------------------------------------------------

const nameBox = $<HTMLInputElement>('name');
nameBox.value = localStorage.getItem('name') ?? '';
const look = Number(localStorage.getItem('look') ?? Math.floor(Math.random() * 8));
localStorage.setItem('look', String(look));

function member(): Member {
  const name = nameBox.value.trim();
  localStorage.setItem('name', name);
  return { name: name || 'Tourist', look };
}

function openRoom(code: string, hosting: boolean): void {
  lobby?.close();
  $('code').textContent = code;
  $('members').replaceChildren();
  $('start').hidden = !hosting;
  $('wait').textContent = hosting ? '' : 'Finding your friend...';
  history.replaceState(null, '', `#${code}`);
  show('lobby');
  lobby = new Lobby(code, hosting, member(), {
    members(list, running) {
      $('members').replaceChildren(...list.map((m) => Object.assign(document.createElement('li'), { textContent: m.name })));
      if (!hosting) $('wait').textContent = running ? 'A match is on. You join the next one.' : 'Waiting for the host to start';
      if (!hosting && !running && finished) showMenu('lobby');
    },
    start: play,
    closed(reason) {
      lobby = undefined;
      history.replaceState(null, '', location.pathname + location.search);
      showMenu('home', reason);
    },
  });
}

function leaveRoom(): void {
  lobby?.close();
  lobby = undefined;
  history.replaceState(null, '', location.pathname + location.search);
  showMenu();
}

$('host').onclick = () => openRoom(newCode(), true);
$('join').onsubmit = (e) => {
  e.preventDefault();
  const code = cleanCode($<HTMLInputElement>('joincode').value);
  if (code.length === 5) openRoom(code, false);
  else $('note').textContent = 'Room codes have five letters';
};
$('practice').onclick = () => show('solo');
document.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((b) => (b.onclick = () => practice(b.dataset.role as Role)));
document.querySelector<HTMLButtonElement>('[data-back]')!.onclick = () => show('home');
$('leave').onclick = leaveRoom;
$('quit').onclick = leaveRoom;
$('home2').onclick = leaveRoom;
$('start').onclick = () => lobby?.start(5);
$('copy').onclick = async () => {
  await navigator.clipboard.writeText(`${location.origin}/#${lobby?.code}`);
  $('copy').textContent = 'Copied';
  setTimeout(() => ($('copy').textContent = 'Copy invite link'), 1500);
};
$('resume').onclick = () => void controls.lock();
$('again').onclick = () => {
  if (!lobby) practice(practiceRole);
  else {
    lobby.finish();
    showMenu('lobby');
  }
};
$('sound').onclick = () => {
  sound.mute(!sound.muted);
  $('sound').textContent = sound.muted ? 'Sound off' : 'Sound on';
};
$('keys').innerHTML = KEY_HELP.map(([k, text]) => `<b>${k}</b><span>${text}</span>`).join('');
addEventListener('beforeunload', () => lobby?.close());

const invited = cleanCode(location.hash);
showMenu();
if (invited.length === 5) {
  $<HTMLInputElement>('joincode').value = invited;
  if (nameBox.value) openRoom(invited, false);
  else nameBox.focus();
}
if (params.has('test')) Object.assign(window, { game: () => ({ session, lobby, controls, view, places: PLACES, obstacles: OBSTACLES }) });
requestAnimationFrame(draw);
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
