import './loading.css';
import './who.css';
/**
 * Between a click and the match: who you are, as a picture with depth. It stays until you press Enter (start/pages.ts).
 * Where nobody is asked, in the tutorial and a duel, a rope burns down while the island is built. Everything that moves here is `transform` and `opacity` in CSS, which the browser moves by itself, because
 * loading needs the whole processor.
 */
import type { Role } from './sim/game';
import { FILMED, SHOWS, STILLS, filmOf } from './start/shows';
import { CARD, cardFor } from './story';
import { canRow, titleOf, whoIs } from './who';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type At = [x: number, y: number];
interface View {
  /** Share of the picture that whoever stands in front covers: left, top, width, height. */
  front: [number, number, number, number];
  /** The killer's eyes, and how large one is, as shares of the picture's width and height. */
  eyes: [left: At, right: At, w: number, h: number];
  /** Lamps and fires that flicker. */
  lamps: [...At, size: number][];
  /** What the camera goes into at the end, and what stays in the window when there is no room for all of it. */
  into: At;
}
/** `behind`: the eyes belong to the picture behind, not to whoever stands in front. `lid`: the colour of what closes over them. */
interface Picture { wide: View; tall: View; behind?: boolean; lid?: string }
/** `front` is printed by tools/board/layers.py. */
export const PICTURES: Record<string, Picture> = {
  survivor: {
    behind: true,
    wide: { front: [0.2128, 0.2115, 0.605, 0.6986], eyes: [[0.3493, 0.2836], [0.3733, 0.2845], 0.019, 0.05], lamps: [[0.4665, 0.61, 0.3], [0.65, 0.7, 0.2]], into: [0.585, 0.36] },
    tall: { front: [0.2481, 0.2815, 0.6198, 0.4142], eyes: [[0.1039, 0.2853], [0.1682, 0.2857], 0.045, 0.029], lamps: [[0.315, 0.525, 0.7]], into: [0.62, 0.38] },
  },
  traitor: {
    lid: '#aa4f43',
    wide: { front: [0.5472, 0.085, 0.3356, 0.915], eyes: [[0.683, 0.323], [0.755, 0.322], 0.031, 0.084], lamps: [[0.285, 0.64, 0.36]], into: [0.72, 0.33] },
    tall: { front: [0.2111, 0.2085, 0.7025, 0.5829], eyes: [[0.479, 0.334], [0.613, 0.336], 0.058, 0.048], lamps: [], into: [0.545, 0.335] },
  },
  fisherman: {
    lid: '#0c0b0f',
    wide: { front: [0.2572, 0.0603, 0.7183, 0.9397], eyes: [[0.5241, 0.3884], [0.5722, 0.3806], 0.024, 0.07], lamps: [], into: [0.548, 0.385] },
    tall: { front: [0, 0.1875, 1, 0.5179], eyes: [[0.3529, 0.3385], [0.4316, 0.335], 0.05, 0.034], lamps: [[0.14, 0.75, 0.9]], into: [0.39, 0.337] },
  },
  clown: {
    lid: '#14100f',
    wide: { front: [0.3922, 0.1176, 0.59, 0.8824], eyes: [[0.6576, 0.3351], [0.7027, 0.3202], 0.022, 0.04], lamps: [], into: [0.68, 0.33] },
    tall: { front: [0, 0.2074, 1, 0.5419], eyes: [[0.4919, 0.3163], [0.5724, 0.3095], 0.052, 0.022], lamps: [], into: [0.53, 0.313] },
  },
  hermit: {
    lid: '#15100d',
    wide: { front: [0.3233, 0.0089, 0.5989, 0.9911], eyes: [[0.5837, 0.31], [0.6271, 0.3128], 0.023, 0.068], lamps: [], into: [0.605, 0.31] },
    tall: { front: [0, 0.1715, 1, 0.5368], eyes: [[0.4126, 0.3121], [0.4886, 0.3134], 0.048, 0.034], lamps: [[0.06, 0.765, 0.9]], into: [0.45, 0.313] },
  },
  // Somebody else stands in front; the one eye is his, so both lids lie on it.
  junkman: {
    behind: true, lid: '#073a2b',
    wide: { front: [0.4989, 0.3804, 0.3572, 0.4496], eyes: [[0.7376, 0.3233], [0.7376, 0.3233], 0.062, 0.084], lamps: [[0.655, 0.608, 0.3]], into: [0.738, 0.323] },
    tall: { front: [0.037, 0.241, 0.8259, 0.2638], eyes: [[0.5879, 0.2036], [0.5879, 0.2036], 0.13, 0.052], lamps: [[0.392, 0.375, 0.8]], into: [0.588, 0.204] },
  },
};

/** Each picture out of focus, two dozen pixels wide, for the moment before it has come. */
const BLURS: Record<string, [wide: string, tall: string]> = {
  survivor: ['UklGRnYAAABXRUJQVlA4IGoAAACwAwCdASoYAA4APxFysFAsJqSisAgBgCIJYgCdABsAkW13H/I1QAD2tclJRt3DI2QQpdyF4yr5HtF13sBb7WOiP/Yyz954ey2J53MNl4gqA8nsfjRZPbxYpv5nK8TUJTSHFOXzgO+DcYAA', 'UklGRoIAAABXRUJQVlA4IHYAAADwAwCdASoOAB4APxFysFAsJqSisAgBgCIJZACdABrgTalPCkse9sCgAPpKr+Dik49UUEaY8aHnrddXd8FAfjCwKsxM8gBD9tWka7enzIrULSY9ygji0yFAsLiklZn+uuYKbfh5Z3AfY5+ojLQRl5JdDQVdBKAA'],
  traitor: ['UklGRoIAAABXRUJQVlA4IHYAAAAwBACdASoYAA4APxFysVCsJqSisAgBgCIJZgCw7CHKTK5CdYT77fvFJYAA/uk7TH9JtZnyX1QOzje2jf0cl66DQtY1jLfulGuaqssRa/XY/OPrYEes5rVAWwv3PAcVwAkJtn81SG8sivXPBUJQLFJfAkxkAFgA', 'UklGRoQAAABXRUJQVlA4IHgAAACwAwCdASoOAB4APxF0slCsJqSisAgBgCIJZgC7ACHfidmjm9OugAD+69vxT3qyW88mOHbmSdjxD3J9zAVuNOQnwwGDO0x1AahGx/TqbxG1GVen7ENw3xga7E+r/f12xhVd5a6ovGNN7F78EfCK5YmYzq5lit7AAAA='],
  fisherman: ['UklGRnwAAABXRUJQVlA4IHAAAAAQBACdASoYAA4APxFyslCsJqSisAgBgCIJZgCdAB3HZGqDJWSO6GbaAADLO8Dc9Lb6CYRQtUN5V+LWaaEpw/zFFK87jnniCxXI+0UGsSTmrSVeKSQqR0ttThZ4Rp9hiJApmU9ZWiNu0M3Gg9Mx4AAA', 'UklGRnoAAABXRUJQVlA4IG4AAACQAwCdASoOAB4APxF8tFGsKCUisAgBgCIJZACdMoAEVfXDg2QAAP7o+2XZhMroAySQqoSEqSK9KCKWXeRBlt162TUxtlSg3Qv/6rk0srOSo4Fh+AMWUur03Qny8/Qt9nqw1BSVpbxvR7wAvKgAAA=='],
  clown: ['UklGRmgAAABXRUJQVlA4IFwAAABwAwCdASoYAA4APxFysFAsJqSisAgBgCIJQBOgAr6d8NIF7oIAzboOh+778mROXa+11H46yTMCZIZVI7iIYjtNaUoH7Q1tO0W1tcVji+fHOt/RWY2IojudZAAAAA==', 'UklGRm4AAABXRUJQVlA4IGIAAADwAwCdASoOAB4APxFysVCsJqSisAgBgCIJQBYdhDnf0Rol7DmdkqAAAP6iC80GKzPYH8bHziC5Pnwlgyy8hPsdhSq83krzOCE7HE/+DrSE7udk71vmw9azKzpxE6RPTiAAAA=='],
  hermit: ['UklGRmoAAABXRUJQVlA4IF4AAACQAwCdASoYAA4APxFwsFAsJiSisAgBgCIJaACdABrZidYjFEwgAP4+UCW/d20z11SuOGkZ8os0GAVPpcYIZUR0koi62CCoE+f6yU1U3tpILoRqSpeBsF3Ez7WrDAAA', 'UklGRnIAAABXRUJQVlA4IGYAAADQAwCdASoOAB4APxFysVCsJqSisAgBgCIJZACdABjqOu5+lZkJ42QA/uxEGKJtRjjRjPmjeYEbmxwf4htZ3MH8MB32ocmFLIg4tGqCcXlGjgl81bydAgoLqvqtJJhuGjY1G/adIAA='],
  junkman: ['UklGRoIAAABXRUJQVlA4IHYAAADwAwCdASoYAA4APu1iqU2ppaQiMAgBMB2JQBOgBENeBSJuzJfz1QoAAP7jOcJ8SUAekWY1ejqCrcSu+8I6vqPbVXUc4fdu2OqUaBa1Ni1wufMHOlOHxX+gal7VZmV9gHlrpNMHDePljxSXCQPmBlIt+tjCAAAA', 'UklGRnAAAABXRUJQVlA4IGQAAADwAwCdASoOAB4APu1iqU2ppaOiMAgBMB2JQBfnA8+b6pV/PCy5ueacAN9qRGwYObRVou3EC/a3TTUrJBGdvsyfrSHQ6//1nvc0i0HR0Vxc0w5BCtWlruCF38TUJcBJJ+EzNKAA'],
};

const tallNow = () => innerWidth / innerHeight < 0.8;
const fileOf = (art: string, tall: boolean) => `/art/load-${art}${tall ? '-tall' : ''}`;
const anyFriend = () => ['survivor', 'traitor'][Math.floor(Math.random() * 2)];

const CALM = matchMedia('(prefers-reduced-motion: reduce)');
const part = (kind: string, inside = '') => `<i class="${kind}">${inside}</i>`;

export class Loading {
  private card = $('card');
  private from = 0;
  private at = 0;
  private burning: Animation[] = [];
  private took = Math.min(120000, Number(localStorage.getItem('took')) || 5000);

  constructor() {
    const { card } = this;
    card.querySelector('.bar')?.remove();
    // After the title and the sentence: hud.ts finds those two by their place.
    card.insertAdjacentHTML('beforeend', `<ul class="can" id="can"></ul><ul id="here"></ul><div id="off" class="lesson-sign" aria-hidden="true">TUTORIAL</div><div id="fuse" role="progressbar" aria-label="Loading">${part('burnt')}${part('left', part('rope'))}${part('at', part('spark'))}</div>
      <div id="shot" aria-hidden="true">${part('behind')}${part('mist one')}${part('front')}${part('mist two')}${part('dark')}</div>`);
    card.insertAdjacentHTML('afterend', '<div id="lids" aria-hidden="true"><i></i><i></i></div>');
    matchMedia('(max-aspect-ratio: 4/5)').onchange = () => this.lies();
    // hud.ts takes the card away the moment there is something to see.
    new MutationObserver(() => card.hidden && this.from && this.open()).observe(card, { attributeFilter: ['hidden'] });
  }

  /** The card before this one was the tutorial's. */
  private lesson = false;
  private real = false;
  private row = '';

  /** The way out through the menu: what comes next follows no tutorial. */
  forget(): void {
    this.lesson = this.real = false;
  }

  /** `key`: the killer you play. What a friend beside you sees is the same for a survivor and a traitor; only the words differ, and one eye. */
  begin(role: Role, key = '', watching = false, lesson = false, room = 0): void {
    this.room = room;
    const { card } = this;
    this.real = !lesson && (this.lesson || (this.real && !!this.from));
    this.lesson = lesson;
    if (this.from && card.dataset.role === role) {
      this.say(role, key, watching);
      // Shown since the click. Only which killer it is had to wait for the island.
      return this.show(role === 'killer' ? key : this.art);
    }
    card.classList.remove('read');
    this.from = performance.now();
    $('here').replaceChildren();
    delete $('here').dataset.now;
    this.at = 0;
    // The photo of the last night (tonight.ts).
    card.querySelector('#pinned')?.remove();
    const art = role === 'killer' ? key : this.friend;
    this.friend = anyFriend();
    card.dataset.role = role;
    this.say(role, key, watching);
    $('off').classList.toggle('falls', this.real);
    this.art = '-';
    this.show(art);
    this.step(0, true);
    card.hidden = false;
  }
  private art = '';
  /** How many play, once that is known. */
  private room = 0;

  /** Somebody else runs the match now, and had to guess who is who: this one is not who they were. */
  turn(role: Role, key = ''): void {
    this.card.dataset.role = role;
    this.say(role, key, false);
    this.show(role === 'killer' ? key : this.art);
  }

  /** Who you are, what you want and what you can do. Only ever about yourself. */
  private say(role: Role, key: string, watching: boolean): void {
    const [title, text] = this.card.children as unknown as [HTMLElement, HTMLElement];
    const who = whoIs(role, key);
    // Which killer it is comes with the island.
    const known = !!CARD[who];
    if (this.lesson) [title.textContent, text.textContent] = ['Tutorial', 'Take all the time you like.'];
    // Whoever only looks on has words of their own (hud.ts).
    else if (!watching) [title.textContent, text.textContent] = [titleOf(who), `${this.real ? 'Now for real. ' : ''}${cardFor(known ? who : 'clown', this.room)}`];
    title.style.setProperty('--n', String(title.textContent!.length));
    const row = known && !this.lesson && !watching ? canRow(who, document.body.classList.contains('fingers')) : '';
    if (row !== this.row) $('can').innerHTML = this.row = row;
  }

  private friend = anyFriend();
  /** Kept, or the browser would let go of them. */
  private kept: HTMLImageElement[] = [];

  /** While somebody waits in the menu or the room: every picture the next match may begin with, so none has to come then. */
  ahead(look: number): void {
    if (this.kept.length) return;
    this.runner(look, true);
    const files = [...['mist', 'rope'].map((name) => `/art/${name}`), ...[this.friend, 'fisherman', 'clown', 'hermit', 'junkman'].flatMap((art) => ['behind', 'front'].map((name) => `${fileOf(art, tallNow())}-${name}`))].map((file) => `${file}.webp`);
    // The first films too: most people are survivors, so this says nothing.
    for (const { clip } of SHOWS.survivor) if (FILMED.includes(clip)) void filmOf(clip).catch(() => {});
    this.kept = [...files, ...STILLS].map((src) => Object.assign(new Image(), { fetchPriority: 'low', src }));
  }

  private show(art: string): void {
    const { card } = this;
    if (art === this.art) return;
    this.mine = undefined;
    this.art = card.dataset.art = art;
    const picture = PICTURES[art];
    $('shot').classList.toggle('none', !picture);
    if (picture) this.lay(art, picture, tallNow());
  }

  /** A duel has one runner: themselves on the pier, and behind them only him. */
  alone(look: number, moving = false): void {
    this.show('survivor');
    $('shot').querySelector('.front')!.replaceChildren(this.runner(look, moving));
    this.mine = [look, moving];
  }
  private mine?: [look: number, moving: boolean];
  /** The phone was turned: the other picture, with the same one in front. */
  private lies(): void {
    const { art, mine } = this;
    if (!this.from || !PICTURES[art]) return;
    this.lay(art, PICTURES[art], tallNow());
    if (mine) $('shot').querySelector('.front')!.replaceChildren(this.runner(...mine));
  }
  private ran?: { file: string; runner: HTMLImageElement; behind: HTMLImageElement };
  /** Fetched while two of them wait in the room, and again when somebody chooses another body. */
  runner(look: number, moving = false): HTMLImageElement {
    const file = `/art/${moving && !CALM.matches ? 'go' : 'run'}-${((look % 8) + 8) % 8}.webp`;
    if (this.ran?.file === file) return this.ran.runner;
    const [runner, behind] = [file, `${fileOf('survivor', tallNow())}-behind.webp`].map((src) => Object.assign(new Image(), { src, alt: '' }));
    runner.className = 'runner';
    // Not there: then nobody stands there.
    runner.decode().catch(() => {});
    this.ran = { file, runner, behind };
    return runner;
  }

  private lay(art: string, picture: Picture, tall: boolean): void {
    const shot = $('shot');
    const v = picture[tall ? 'tall' : 'wide'];
    shot.style.setProperty('--lid', picture.lid ?? '#15141a');
    const file = fileOf(art, tall);
    shot.style.backgroundImage = `url(data:image/webp;base64,${BLURS[art][tall ? 1 : 0]})`;
    const box = ([x, y, w, h]: number[]) => `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
    shot.style.setProperty('--ratio', String(tall ? 1080 / 2340 : 16 / 9));
    shot.style.setProperty('--ix', `${v.into[0] * 100}%`);
    shot.style.setProperty('--iy', `${v.into[1] * 100}%`);
    const [behind, front] = [shot.querySelector<HTMLElement>('.behind')!, shot.querySelector<HTMLElement>('.front')!];
    const img = (name: string, style = '') => `<img src="${file}-${name}.webp" alt="" decoding="async" style="${style}">`;
    const [l, r, w, h] = v.eyes;
    const eyes = [l, r].map(([x, y], i) => `<i class="lid ${i ? 'right' : 'left'}" style="${box([x - w / 2, y - h / 2, w, h])}"></i>`).join('');
    const lamps = v.lamps.map(([x, y, s], i) => `<i class="lamp" style="--n:${i};left:${x * 100}%;top:${y * 100}%;width:${s * 100}%"></i>`).join('');
    behind.innerHTML = img('behind') + (picture.behind ? eyes : '');
    front.innerHTML = img('front', box(v.front)) + (picture.behind ? '' : eyes) + lamps;
  }

  /**
   * How much is really done, 0 to 1. From there the rope burns on towards the end at the speed of the last time, slower and
   * slower: it never goes back, and never stands still before it is there.
   */
  step(done: number, fresh = false): void {
    if (!this.from) return;
    const left = Math.max(400, this.took - (performance.now() - this.from));
    const now = fresh ? 0 : this.shown();
    // Further than the fire has come: it catches up at once.
    const to = Math.max(done, now) + (0.985 - Math.max(done, now)) * 0.8;
    this.burn(now, to, Math.max(left, done < 0.9 ? 1600 : 400));
    this.goOn();
  }
  /** It takes longer than last time: on with what is left of the rope, a little of it at a time. */
  private goOn(): void {
    const [now] = this.burning;
    now.onfinish = () => {
      if (!this.from || now !== this.burning[0]) return;
      this.burn(this.to, this.to + (0.985 - this.to) * 0.3, 2600);
      this.goOn();
    };
  }
  private shown(): number {
    const p = this.burning[0]?.effect?.getComputedTiming().progress;
    return this.at + (this.to - this.at) * (p ?? 1);
  }
  private to = 0;
  private burn(from: number, to: number, ms: number): void {
    [this.at, this.to] = [from, to];
    const [left, rope, spark] = ['.left', '.rope', '.at'].map((s) => $('fuse').querySelector(s)!);
    const x = (k: number) => `translateX(${k * 100}%)`;
    this.burning.forEach((a) => a.cancel());
    this.burning = [[left, 1], [rope, -1], [spark, 1]].map(([e, way]) => (e as Element).animate([{ transform: x(from * (way as number)) }, { transform: x(to * (way as number)) }], { duration: ms, easing: 'cubic-bezier(0.3, 0.5, 0.6, 1)', fill: 'forwards' }));
  }

  /** Friends, and who of them is already there. Alone there is nobody to wait for. */
  people(players: { name: string; bot: boolean; here: boolean }[], me: number): void {
    const list = players.filter((p, i) => i === me || !p.bot).map((p) => ({ name: p.name, here: p.here }));
    const now = JSON.stringify(list);
    const box = $('here');
    if (box.dataset.now === now) return;
    box.dataset.now = now;
    const count = list.filter((p) => p.here).length;
    box.replaceChildren();
    if (list.length > 1) box.append(Object.assign(document.createElement('li'), {
      textContent: `${count} of ${list.length} ready`,
      title: list.filter((p) => !p.here).map((p) => p.name).join(', '),
    }));
  }

  /** Into your own eyes: they fall shut in the picture and open in the match. */
  private open(): void {
    if (!$('menu').hidden) return void (this.from = 0);
    const took = performance.now() - this.from;
    this.from = 0;
    this.took = this.took * 0.4 + took * 0.6;
    localStorage.setItem('took', String(Math.round(this.took)));
    this.burn(this.shown(), 1, 120);
    if (CALM.matches) return;
    const lids = $('lids');
    lids.classList.remove('blink');
    void lids.offsetWidth;
    lids.classList.add('blink');
    setTimeout(() => lids.classList.remove('blink'), 900);
  }
}
