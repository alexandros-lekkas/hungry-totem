/** Everything drawn on top of the 3D view. Pictures first, words only where a picture cannot say it. */
import './hud.css';
import { face, fetchIcons, icon } from './hud-icons';
import { drawMap, paintIsland, placeIcon } from './hud-map';
import {
  ABOARD, BLEED_TIME, BOAT_REACH, BREATH, IN_BOAT, KILLER_WAIT, PART_KINDS, REACH, TRICKS, isPart,
  type GameEvent, type Item, type KillerLook, type Player, type World,
} from './sim/game';
import { CARD, type Ending } from './story';
import { BOAT, PLACES, clamp, dist, landHeight, type Place, type Vec2 } from './sim/island';
import { angleBetween, reach } from './sim/move';
import { REVIVE, mainOffer, ownOffer } from './sim/offer';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const LAYOUT = `
  <div id="veil"></div><div id="hunted"></div><div id="hurt"></div>
  <svg id="from" viewBox="-100 -100 200 200" aria-hidden="true"><path d="M-37 -83A91 91 0 0 1 37 -83L25 -76L16 -81L7 -73L0 -80L-7 -73L-16 -81L-25 -76Z"/></svg>
  <div id="marks"></div>
  <div id="cross"><i></i><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28"/><circle id="turn" cx="32" cy="32" r="28" pathLength="1"/></svg><span></span></div>
  <div id="corner"><div id="goal"></div><div id="crew"></div></div>
  <div id="chart"><canvas id="map"></canvas><div id="here"></div><div id="redmoon" hidden>${icon('moon')}</div></div>
  <div id="top"><div id="state" role="status"></div><div id="news" role="status"></div><div id="tip" role="status" hidden></div></div>
  <div id="foot"><div id="prompt"></div><div id="hint"></div></div>
  <div id="status"><div id="trick"></div><div id="hearts"></div><div id="bag"></div><div id="stamina"><i></i></div></div>
  <canvas id="atlas" hidden></canvas>`;

interface Mark extends Vec2 {
  id: string;
  y: number;
  html: string;
  kind: string;
}

/** Things a new player learns by doing. Each hint goes away for good once it is done. */
const LESSONS = ['move', 'run', 'map', 'throw', 'food', 'heavy'] as const;
type Lesson = (typeof LESSONS)[number];

export class Hud {
  /** Where a point in the world is on screen, in CSS pixels. Set by whoever has the camera. */
  see?: (x: number, y: number, z: number) => { x: number; y: number; behind: boolean };

  /** How this match is told on the results screen. */
  ending?: Ending;

  private island?: HTMLCanvasElement;
  private painter?: ReturnType<typeof paintIsland>;
  private pings: { n: number; x: number; z: number; until: number; why: string }[] = [];
  private marks = new Map<string, HTMLElement>();
  private cache = new Map<string, string>();
  private touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private learned = new Set<string>();
  private open = false;
  private tipUntil = 0;
  private newsUntil = 0;
  private bannerUntil = 0;
  private hereUntil = 0;
  private playFrom = 0;
  private hurt = 0;
  private hidFrom = 0;
  private woundedUntil = 0;
  private hintFrom = 0;
  private hintRest = 0;
  private goalUntil = 0;
  private crewUntil = 0;
  private bagUntil = 0;
  private trickUntil = 0;
  private jokeFrom = 0;
  private hinted?: Lesson;
  private from = 0;
  private near = 0;
  private beat = 0;
  private struck = 0;
  private winded = 0;
  private frame = 0;
  private walked = 0;
  private lastHp: number[] = [];
  private last?: Vec2;
  private here?: Place;
  private told?: Place;
  private wasRed = false;
  private killer = 'fisherman';
  private name = '';
  /** News not shown yet, how many noises there were, and when I last fell or got up. */
  private heard = '';
  private rung = 0;
  private was: Player['status'] = 'up';
  private turned = -9;

  constructor() {
    $('hud').innerHTML = LAYOUT;
    fetchIcons();
    try {
      this.learned = new Set(JSON.parse(localStorage.getItem('learned') ?? '[]') as string[]);
    } catch { /* A broken note only means the hints show again. */ }
    // On a phone, tap the small map for the big one, and tap again to close it.
    for (const id of ['chart', 'atlas']) $(id).addEventListener('pointerdown', () => { if (this.touch) this.open = id === 'chart'; });
  }

  begin(me: Player, killer: string): void {
    $('card').dataset.art = me.role === 'killer' ? killer : me.role;
    this.island = this.painter = undefined;
    this.frame = 0;
    this.killer = killer;
    this.name = me.name;
    this.pings = [];
    this.bagUntil = this.trickUntil = this.jokeFrom = 0;
    this.goalUntil = this.crewUntil = this.hintRest = this.woundedUntil = 0;
    this.tipUntil = this.newsUntil = this.bannerUntil = this.hereUntil = this.playFrom = 0;
    this.hurt = this.near = this.struck = this.winded = this.walked = 0;
    this.lastHp = [];
    this.last = this.here = this.told = undefined;
    this.wasRed = this.open = false;
    this.marks.forEach((m) => m.remove());
    this.marks.clear();
    $('tip').hidden = true;
    this.set('news', '');
    this.heard = '';
    this.was = 'up';
    this.turned = -9;
    this.hinted = undefined;
    this.hintFrom = 0;
    this.cache.delete('carrying');
    this.cache.delete('eating');
    $('hud').dataset.role = me.role;
    this.ending = undefined;
    const words = [
      { survivor: 'Survivor', killer: 'Killer', traitor: 'Traitor' }[me.role],
      CARD[me.role === 'killer' ? (killer as KillerLook) : me.role],
    ];
    const [title, text] = $('card').children as unknown as [HTMLElement, HTMLElement];
    title.textContent = words[0];
    title.className = me.role;
    text.textContent = this.touch ? words[1].replace('Press F', 'Tap the prompt') : words[1];
  }

  event(e: GameEvent, time: number): void {
    if (e.type === 'tip') this.say(e, time);
    else if (e.type === 'end') this.ending = e;
    else if (e.type === 'news') {
      // The blood moon has a banner of its own.
      // The countdown of the boat has one too.
      if (/blood moon|boat leaves/i.test(e.text)) return;
      this.heard = e.text;
    } else if (e.type === 'ping') this.pings.push({ n: ++this.rung, x: e.x, z: e.z, why: e.why, until: time + 6 });
  }

  /** The totem talks. What it talks about is drawn next to the words and lights up on the map. */
  private say({ text, about, place: name, mood, by }: Extract<GameEvent, { type: 'tip' }>, time: number): void {
    const place = PLACES.find((p) => p.name === name);
    // Words that point at nothing are small talk: never while the killer is close, and now and then at most.
    if (!place && !about && !by && !$('hud').dataset.night) {
      if (this.was !== 'up' || this.near > 0.02 || time < this.jokeFrom || (time < this.tipUntil && !$('tip').hidden)) return;
      this.jokeFrom = time + 30;
    }
    const words = place ? safe(text).replace(safe(place.name), `<b>${safe(place.name)}</b>`) : safe(text);
    const signs = [about && about !== 'yell' && icon(about === 'hunter' ? face(this.killer) : about), place && icon('next'), place && placeIcon(place)].filter(Boolean).join('');
    const tip = $('tip');
    tip.innerHTML = `${by ? '' : `<i>${icon(mood === 3 || about === 'yell' ? 'angry totem' : 'totem')}</i>`}<p>${words}${signs && `<span>${signs}</span>`}</p>`;
    tip.dataset.by = by ?? 'totem';
    tip.dataset.mood = String(mood ?? 1);
    tip.classList.toggle('yell', about === 'yell');
    tip.hidden = false;
    this.told = place;
    this.tipUntil = time + 2.4 + text.length * 0.06;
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

  /** A few milliseconds of the map in every frame, most of them while the card covers the screen. */
  private paint(): void {
    this.painter ??= paintIsland();
    for (const from = performance.now(); performance.now() - from < 5;) {
      const step = this.painter.next();
      if (!step.done) continue;
      this.island = step.value;
      return;
    }
  }

  update(world: World, me: number, time: number, dt: number, wide: boolean, ready: boolean): void {
    const p = world.players[me];
    const hud = $('hud');
    const showing = world.phase !== 'reveal' && ready;
    $('card').hidden = showing;
    this.frame++;
    if (!this.island && this.frame > 4) this.paint();
    if (!showing) return;
    this.playFrom ||= time;
    // First only the goal, large, in the middle. The totem and the rest wait their turn.
    const since = time - this.playFrom;
    const opening = p.role !== 'killer' && p.status === 'up' && p.hp === 3 && p.carry < 0 && p.hiding < 0 && !world.bloodMoon && world.sailing <= 0 && this.near < 0.1 && !$('prompt').firstElementChild && !world.players.some((q) => q.status === 'down') && (since < 3 || (this.walked < 2.5 && since < 7));
    hud.classList.toggle('opening', opening);
    // Chased, only what saves you is on screen. Words wait until it is over.
    const killer = p.role === 'killer' ? undefined : world.players.find((q) => q.role === 'killer');
    // Nor may they ever sit in front of him.
    const faced = !!killer && p.status === 'up' && dist(killer, p) < 24 && Math.abs(angleBetween(p.aim, Math.atan2(killer.x - p.x, killer.z - p.z))) < 0.9;
    // Nor over the hunt, when I am him.
    const hunting = p.role === 'killer' && world.players.some((q) => q !== p && q.status === 'up' && q.hiding < 0 && dist(q, p) < 20);
    const chased = faced || hunting || this.near > (hud.classList.contains('chased') ? 0.03 : 0.1);
    hud.classList.toggle('chased', chased);
    if (opening || chased) {
      if (this.tipUntil) this.tipUntil += dt;
      if (this.newsUntil) this.newsUntil += dt;
    }
    // One thing to read at a time: the totem waits for the news.
    else if (this.newsUntil > time && this.tipUntil) this.tipUntil += dt;
    hud.classList.toggle('told', this.newsUntil > time);
    if (opening) this.goalUntil = this.hintRest = time + 6;
    if (time > this.tipUntil) {
      $('tip').hidden = true;
      this.told = undefined;
    }
    if (time > this.newsUntil) this.set('news', '');
    if (p.status !== this.was) this.turned = time;
    this.was = p.status;
    if (this.heard) {
      // My own fall has a picture of its own. A friend may have my name, so it must be the same moment.
      // And the killer knows that he is awake.
      const mine = (/down$|ghost$/.test(this.heard) && this.heard.startsWith(`${this.name} `) && time - this.turned < 1) || (p.role === 'killer' && /awake/i.test(this.heard));
      if (!mine) {
        this.set('news', `${icon(newsIcon(this.heard, this.killer))}<span>${safe(this.heard)}</span>`);
        this.newsUntil = time + 4.5;
      }
      this.heard = '';
    }
    hud.dataset.state = p.status === 'up' && p.hiding >= 0 ? 'hiding' : p.status;

    this.danger(world, p, dt);
    this.goals(world, p, time);
    this.crew(world, p, time);
    this.body(world, p, time, dt);
    this.set('prompt', prompt(world, p));
    this.aim(world, p, dt);
    this.state(world, p, time);
    this.hints(p, world.items[p.carry]?.kind === 'battery', time, wide || this.open);
    this.place(p, time);
    this.placeMarks(world, p, time);

    const big = wide || this.open;
    $('atlas').hidden = !big;
    hud.classList.toggle('mapped', big);
    if (this.island && this.frame % 2) drawMap($(big ? 'atlas' : 'map'), this.island, world, p, time, big, this.pings, this.told, this.calm.matches);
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
    this.struck = Math.max(0, this.struck - dt * 2.5);
    if (p.role === 'killer' && world.players.some((q) => q.hp < (this.lastHp[q.id] ?? q.hp))) this.struck = 1;
    this.lastHp = world.players.map((q) => q.hp);
    this.hurt = Math.max(0, this.hurt - dt * 0.75);
    $('hurt').style.opacity = String(Math.min(1, this.hurt * 1.4));
    $('from').style.opacity = String(Math.min(1, this.hurt * 2));
    $('hud').classList.toggle('hurting', this.hurt > 0);
    $('from').style.transform = `rotate(${this.from}rad)`;

    const close = killer && killer !== p && p.status === 'up' && world.killerWait <= 0 ? clamp(1 - (dist(killer, p) - 4) / 16, 0, 1) : 0;
    this.near += (close - this.near) * Math.min(1, dt * 4);
    this.beat += dt * (1 + this.near * 1.2);
    // Two thumps and a rest, like a heart.
    const t = this.beat % 1;
    const thump = this.calm.matches ? 0.5 : Math.max(Math.exp(-(((t - 0.1) / 0.07) ** 2)), 0.7 * Math.exp(-(((t - 0.36) / 0.08) ** 2)));
    $('hunted').style.opacity = String(this.near < 0.02 ? 0 : this.near * (0.55 + 0.45 * thump));
  }

  // --- What to find, and who is still around --------------------------------------------

  private goals(world: World, p: Player, time: number): void {
    const parts = world.items.filter(isPart);
    const ready = parts.every((i) => i.holder === IN_BOAT);
    const slot = (i: Item) => {
      const holder = p.role === 'killer' ? undefined : world.players[i.holder];
      const state = i.holder === IN_BOAT ? 'fitted' : holder ? 'carried' : 'missing';
      const badge = i.holder === IN_BOAT ? `<b>${icon('tick')}</b>` : holder ? `<b class="who">${holder === p ? icon('take') : icon(face(holder.look))}</b>` : '';
      return `<div class="slot ${state}" role="img" aria-label="${i.kind}: ${state}">${icon(state === 'missing' ? `no ${i.kind}` : i.kind)}${badge}</div>`;
    };
    const boat = `<em>${icon('next')}</em><div class="slot boat ${ready ? 'ready' : ''}" role="img" aria-label="boat" style="--full:${Math.round(world.engine * 100)}%">${icon('boat')}</div>`;
    if (this.set('goal', parts.map(slot).join('') + boat)) this.goalUntil = Math.max(this.goalUntil, time + 7);
    const held = world.items[p.carry];
    // Small and dim until it matters: something changed, a part in hand, or the boat close by.
    const matters = ready || (held && isPart(held)) || dist(p, BOAT) < BOAT_REACH * 2;
    $('goal').classList.toggle('quiet', !matters && time > this.goalUntil);
    $('goal').classList.toggle('full', ready);
    $('goal').classList.toggle('many', parts.length > 3);
  }

  private crew(world: World, p: Player, time: number): void {
    const others = world.players.filter((q) => q !== p && q.role !== 'killer');
    // Friends show when something happens to one of them, and while the big map is open.
    $('crew').classList.toggle('quiet', time > this.crewUntil && p.status === 'up' && !others.some((q) => q.status === 'down'));
    const changed = this.set('crew', others.map((q) => {
      const left = Math.round((q.bleed / BLEED_TIME) * 20) * 5;
      const inside = q.status === 'ghost' ? icon('ghost') : icon(face(q.look));
      const badge = q.status === 'down' ? `<b>${icon('plus')}</b>` : q.status === 'escaped' ? `<b class="ok">${icon('tick')}</b>` : '';
      return `<div class="face ${q.status}" role="img" aria-label="${safe(q.name)}: ${q.status}" style="--left:${q.status === 'down' ? left : 100}%">${inside}${badge}</div>`;
    }).join(''));
    if (changed && time - this.playFrom > 3) this.crewUntil = time + 6;
  }

  private body(world: World, p: Player, time: number, dt: number): void {
    const alive = p.status === 'up';
    // Full and well: nothing to say.
    if (p.hp < 3) this.woundedUntil = time + 3;
    $('hearts').classList.toggle('well', time > this.woundedUntil);
    $('hearts').hidden = p.role === 'killer' || !alive;
    this.set('hearts', [0, 1, 2].map((i) => `<i class="${i === 0 && p.hp === 1 ? 'last' : ''}">${icon(i < p.hp ? 'heart' : 'no heart')}</i>`).join(''));
    // Food shows when it changed, and when it can win a heart back.
    if (this.set('bag', alive ? icon('coconut').repeat(p.food) : '')) this.bagUntil = time + 6;
    $('bag').classList.toggle('rest', time > this.bagUntil && p.hp === 3);
    // Breath: spent by running, and by staying in a cupboard for too long.
    if (p.hiding < 0) this.hidFrom = time;
    const breath = p.hiding >= 0 ? clamp(1 - (time - this.hidFrom) / BREATH, 0, 1) : p.stamina / 100;
    this.winded = breath < 0.99 ? 1 : Math.max(0, this.winded - dt);
    const bar = $('stamina');
    bar.classList.toggle('used', alive && this.winded > 0);
    bar.classList.toggle('tired', p.tired || breath < 0.25);
    (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${breath})`;

    // What F does for you, filling up until it works again.
    const trick = p.status === 'ghost' ? 'boo' : !alive ? '' : p.role === 'killer' ? world.killerLook : p.role === 'traitor' && !p.caught ? 'whisper' : '';
    const full = trick ? Math.round((1 - clamp(p.trick / TRICKS[trick], 0, 1)) * 25) * 4 : 0;
    this.set('trick', trick && `<div class="${full < 100 ? 'wait' : ''}" style="--full:${full}%"><span>${icon({ fisherman: 'hook', clown: 'gift', hermit: 'snare', whisper: 'whisper', boo: 'ghost' }[trick])}</span></div>${this.touch ? '' : '<kbd>F</kbd>'}`);
    if (full < 100 || this.playFrom > time - 8) this.trickUntil = time + 5;
    $('trick').classList.toggle('rest', time > this.trickUntil);
  }

  // --- The middle of the screen -----------------------------------------------------------

  private aim(world: World, p: Player, dt: number): void {
    const cross = $('cross');
    const free = p.status === 'up' && p.hiding < 0 && p.limp <= 0 && world.phase === 'play';
    // Someone is helping me up. What I hold down myself fills on the thing (render/interact.ts).
    const helper = p.status === 'down' ? world.players.find((q) => q !== p && q.status === 'up' && q.role !== 'killer' && q.hold > 0 && reach(p, q) < REACH) : undefined;
    const share = helper ? helper.hold / REVIVE : 0;
    cross.classList.toggle('hold', share > 0);
    $('turn').style.strokeDashoffset = String(1 - clamp(share, 0, 1));
    const middle = helper && share > 0 ? icon(face(helper.look)) : '';
    if (this.cache.get('middle') !== middle) {
      this.cache.set('middle', middle);
      cross.lastElementChild!.innerHTML = middle;
    }
    const far = p.role === 'killer' ? 2.75 : 1.5;
    const target = free && p.carry < 0 && world.players.some((q) => {
      const d = dist(q, p);
      if (q === p || q.status !== 'up' || q.hiding >= 0 || d > far || Math.abs(q.y - p.y) > 1.7) return false;
      return (Math.sin(p.aim) * (q.x - p.x) + Math.cos(p.aim) * (q.z - p.z)) / (d || 1) > 0.5;
    });
    const near = free && !!$('prompt').firstElementChild;
    cross.dataset.aim = this.struck > 0 ? 'struck' : target ? (p.role === 'killer' ? 'claw' : 'hit') : p.grip >= 0 ? 'held' : near ? 'near' : '';
    cross.classList.toggle('off', !free && share <= 0);
    cross.style.setProperty('--wait', p.role === 'killer' && p.cooldown > 0 ? '0.35' : '1');
    void dt;
  }

  /** One line at the top for the few moments that change what everybody should do. */
  private state(world: World, p: Player, time: number): void {
    if (world.bloodMoon && !this.wasRed) this.bannerUntil = time + 5;
    this.wasRed = world.bloodMoon;
    $('redmoon').hidden = !world.bloodMoon;
    const ring = (inside: string, share: number, kind = '') => `<div class="ring ${kind}" style="--full:${Math.round(clamp(share, 0, 1) * 100)}%"><span>${inside}</span></div>`;
    let html = '';
    let kind = '';
    if (world.phase !== 'play') html = '';
    else if (p.role === 'killer' && world.killerWait > 0) {
      kind = 'wait';
      html = ring(icon(face(this.killer)), 1 - world.killerWait / KILLER_WAIT, 'red');
    } else if (world.sailing > 0) {
      const on = dist(p, BOAT) < ABOARD;
      kind = 'sail';
      const sign = p.role === 'killer' ? icon('claw') : p.status === 'ghost' ? '' : on ? `<i class="ok">${icon('tick')}</i>` : `<i class="go">${icon('run')}</i>`;
      html = `${icon('boat')}<strong>${Math.ceil(world.sailing)}</strong>${sign}`;
    } else if (p.status === 'down') {
      kind = 'down';
      html = `${ring(icon('heart'), p.bleed / BLEED_TIME, 'red')}<strong>${Math.ceil(clamp(p.bleed, 0, BLEED_TIME))}</strong>`;
    } else if (p.status === 'ghost') {
      kind = 'ghost';
      // The dead come back when the moon turns red.
      html = `${icon('ghost')}<span>Ghost</span>${world.bloodMoon ? '' : `<i class="dim">${icon('next')}</i>${icon('moon')}<i class="dim">${icon('next')}</i>${icon('heart')}`}`;
    } else if (time < this.bannerUntil) {
      kind = 'moon';
      html = `${icon('moon')}<span>Blood moon</span>`;
    }
    $('state').className = kind;
    this.set('state', html);
  }

  // --- Hints ---------------------------------------------------------------------------------

  private hints(p: Player, heavy: boolean, time: number, map: boolean): void {
    if (this.last) {
      const d = dist(this.last, p);
      if (d > 0.005) this.walked += Math.min(d, 3);
    }
    this.last = { x: p.x, z: p.z };
    if (this.walked > 5) this.done('move');
    if (p.stamina < 92) this.done('run');
    if (map) this.done('map');
    const things = p.carry >= 0;
    if (!things && this.cache.get('carrying')) this.done('throw');
    this.cache.set('carrying', things ? 'yes' : '');
    if (!p.food && this.cache.get('eating')) this.done('food');
    this.cache.set('eating', p.food ? 'yes' : '');

    const need = (l: Lesson) => !this.learned.has(l);
    const cap = (k: string) => `<kbd>${k}</kbd>`;
    let html = '';
    if (p.status === 'up' && p.hiding < 0 && time - this.playFrom > 1) {
      // The battery is slow going alone and light for two.
      if (heavy && this.hinted === 'heavy' && (p.load ?? 1) >= 1) this.done('heavy');
      const next = heavy && (p.load ?? 1) < 1 && need('heavy') ? 'heavy' : things && need('throw') ? 'throw' : p.food && need('food') ? 'food' : (['move', 'run', 'map'] as const).find(need);
      // One thing at a time: a hint waits for the prompt and the totem, and for a while after the last hint.
      const busy = !!$('prompt').firstElementChild || time < this.tipUntil;
      const which = next === 'move' ? ($('prompt').firstElementChild ? undefined : next) : (time > this.hintRest && !busy) ? next : undefined;
      if (which !== this.hinted) {
        this.hintFrom = time;
        if (this.hinted && this.learned.has(this.hinted)) this.hintRest = time + 9;
      }
      this.hinted = which;
      // Seen for long enough is learned well enough.
      if (which && time - this.hintFrom > 10) this.done(which);
      if (which && !this.touch) {
        html = {
          move: `<div class="wasd">${['W', 'A', 'S', 'D'].map(cap).join('')}</div>`,
          run: `${cap('Shift')}${icon('run')}`,
          map: `${cap('Tab')}${icon('map')}`,
          throw: `${icon('mouse')}${icon('toss')}<u></u>${cap('G')}${icon('drop')}`,
          heavy: `${icon('battery')}${icon('people')}`,
          food: `${cap('E')}${icon('coconut')}${icon('next')}${icon('totem')}`,
        }[which];
      }
      $('chart').classList.toggle('nudge', this.touch && which === 'map');
    }
    this.set('hint', html);
  }

  /** The name of the place you have just walked into. */
  private place(p: Player, time: number): void {
    const now = PLACES.find((q) => dist(q, p) < Math.max(q.flat, 12) + 3);
    if (now && now !== this.here) {
      this.here = now;
      this.hereUntil = time + 5;
      this.set('here', safe(now.name));
    } else if (!now && time > this.hereUntil) this.here = undefined;
    $('here').classList.toggle('on', time < this.hereUntil);
  }

  // --- Things worth walking to ------------------------------------------------------------------

  private placeMarks(world: World, p: Player, time: number): void {
    this.pings = this.pings.filter((q) => q.until > time);
    const list: Mark[] = [];
    const held = world.items[p.carry];
    const fixed = world.items.filter(isPart).every((i) => i.holder === IN_BOAT);
    if (world.phase === 'play' && this.see) {
      if (p.role !== 'killer') {
        if (p.status === 'up' && ((held && isPart(held)) || fixed) && dist(p, BOAT) > BOAT_REACH) list.push({ id: 'boat', x: BOAT.x, y: 2.6 + dist(p, BOAT) * 0.07, z: BOAT.z, kind: 'boat', html: icon('boat') });
        for (const q of world.players) {
          if (q === p || q.role === 'killer') continue;
          if (q.status === 'down' && q.heldBy < 0 && p.status !== 'ghost' && reach(p, q) > REACH) list.push({ id: `down${q.id}`, x: q.x, y: q.y + 1.3, z: q.z, kind: 'down', html: `${icon(face(q.look))}<b>${icon('plus')}</b>` });
          else if (q.status === 'up' && p.status !== 'up' && q.hiding < 0) list.push({ id: `friend${q.id}`, x: q.x, y: q.y + 2.2, z: q.z, kind: 'friend', html: icon(face(q.look)) });
        }
      } else for (const q of this.pings) list.push({ id: `noise${q.n}`, x: q.x, y: landHeight(q.x, q.z) + 2, z: q.z, kind: 'noise', html: icon(({ boat: 'boat', yell: 'totem', boo: 'ghost' } as Record<string, string>)[q.why] ?? 'noise') });
    }
    // A phone has room for the nearest two friends.
    const friends = list.filter((m) => m.kind === 'friend').sort((a, b) => dist(a, p) - dist(b, p)).slice(this.touch ? 2 : 4);
    for (const m of friends) list.splice(list.indexOf(m), 1);
    const taken: Vec2[] = [];
    const gap = this.touch ? 52 : 74;
    const box = $('marks');
    for (const [id, el] of this.marks) {
      if (list.some((m) => m.id === id)) continue;
      el.remove();
      this.marks.delete(id);
    }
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
      const [w, h] = [innerWidth / 2, innerHeight / 2];
      let [dx, dy] = [x - w, y - h];
      if (behind) [dx, dy] = [-dx, Math.abs(dy) + h * 0.3];
      // Off to the side it waits on an oval that keeps clear of the corners.
      const [rx, ry] = [w * (w > h ? 0.62 : 0.8), h * (w > h ? 0.6 : 0.46)];
      const out = Math.hypot(dx / rx, dy / ry);
      const edge = behind || out > 1;
      if (edge) [dx, dy] = [dx / out, dy / out];
      // Above the thumb, and never on top of each other.
      if (this.touch) {
        dy = Math.min(dy, h * 0.3);
        // The bottom left is the stick's.
        if (dx < 190 - w) dy = Math.min(dy, h - 230);
      }
      for (let i = 0; i < 6 && taken.some((o) => Math.abs(o.x - dx) < gap && Math.abs(o.z - dy) < gap); i++) dy -= gap * 0.5;
      taken.push({ x: dx, z: dy });
      el.classList.toggle('edge', edge);
      el.classList.toggle('low', dy > Math.abs(dx) * 0.8);
      el.style.transform = `translate(${Math.round(w + dx)}px, ${Math.round(h + dy)}px)`;
      (el.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(dx, -dy)}rad)`;
      // A smell is only roughly there.
      const text = m.kind === 'noise' && this.pings.some((q) => `noise${q.n}` === m.id && q.why === 'reveal') ? '' : `${Math.round(dist(m, p))} m`;
      if (el.lastElementChild!.textContent !== text) el.lastElementChild!.textContent = text;
    }
  }
}

// --- Words ---------------------------------------------------------------------------------------------

const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function newsIcon(text: string, killer: string): string {
  const part = PART_KINDS.find((k) => text.includes(k));
  return part ?? (/awake/i.test(text) ? face(killer) : /ghost/i.test(text) ? 'ghost' : /down/i.test(text) ? 'lost' : 'boat');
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
