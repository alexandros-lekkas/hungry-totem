/** The map: ink and watercolour on an old sheet of paper. */
import { face } from './hud-icons';
import { mapSign, signAt } from './map-icons';
import { FINE, colourPaper, type Ground } from './paper';
import { roughly } from './sim/duel';
import { twistOf } from './sim/twists';
import { spotOf } from './sim/twists/rowboat';
import { basketAt } from './sim/balloon';
import { GONE, isPart, type Player, type World } from './sim/game';
import { onRedMap } from './sim/gimmick';
import { burns, shown } from './sim/observatory';
import { shut } from './sim/vaults';
import { BOAT, DECOR, DOCK, EDGE, GRID, HEIGHTS, LOCKS, PLACES, ROADS, TABLES, clamp, dist, noise, pavedAt, type Place, type Vec2 } from './sim/island';

/** How far the small map shows, in metres. */
const NEAR = 90;
/** The sheet ends this far from the middle. */
const sheet = () => EDGE - 24;
const INK = '#38261d';
const RED = '#b8281d';

let painter: Worker | undefined;
/** Asks another thread for the bare paper. */
function askPaper(ground: Ground): { data?: Uint8ClampedArray<ArrayBuffer>; failed?: boolean } {
  const answer: ReturnType<typeof askPaper> = {};
  // One left over from a match that is gone would answer for the wrong island.
  painter?.terminate();
  try {
    const own = painter = new Worker(new URL('./paper.worker.ts', import.meta.url), { type: 'module', name: 'paper' });
    own.onmessage = ({ data }: MessageEvent<Uint8ClampedArray<ArrayBuffer>>) => (answer.data = data, own.terminate());
    own.onerror = () => (answer.failed = true, own.terminate());
    own.postMessage(ground);
    // One that never says a word: the page paints it itself.
    setTimeout(() => answer.data || (answer.failed = true, own.terminate()), 8000);
  } catch {
    answer.failed = true;
  }
  return answer;
}

/** Paints in small steps, so nobody has to wait for it: stop whenever a frame has had enough, or at once when it says 'wait'. */
export function* paintIsland(): Generator<'wait' | undefined, HTMLCanvasElement> {
  const size = Math.ceil(EDGE * 2 * FINE);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  // Painted once, so keep it out of graphics memory, which a driver reset wipes.
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const ground: Ground = { edge: EDGE, grid: GRID, heights: HEIGHTS };
  const answer = askPaper(ground);
  while (!answer.data && !answer.failed) yield 'wait';
  const image = new ImageData(answer.data ?? (yield* colourPaper(ground)), size, size);
  yield;
  c.putImageData(image, 0, 0);
  yield;
  c.scale(FINE, FINE);
  c.translate(EDGE, EDGE);
  c.lineJoin = c.lineCap = 'round';
  // The browser puts strokes off until somebody looks, and would do them all in the picture that first shows the map.
  const dry = () => c.getImageData(0, 0, 1, 1);
  let wet = 0;
  for (const [wide, color] of [[4.1, '#6b4e39'], [2.9, '#ead8ae']] as const) {
    c.lineWidth = wide;
    c.strokeStyle = color;
    for (const road of ROADS) {
      c.beginPath();
      for (const p of road) c.lineTo(p.x, p.z);
      // On to the middle of the place it leads to.
      const last = road[road.length - 1];
      const goal = PLACES.find((p) => p !== DOCK && dist(p, last) < p.flat + 10);
      if (goal) c.lineTo(goal.x, goal.z);
      c.stroke();
      if (++wet % 3) continue;
      dry();
      yield;
    }
  }
  yield;
  // Thick jungle is a darker wash, not every tree.
  const cells = new Map<string, Vec2[]>();
  for (const d of DECOR) {
    if (d.kind !== 'jungle' && d.kind !== 'tree' && d.kind !== 'palm') continue;
    const key = `${Math.floor(d.x / 16)} ${Math.floor(d.z / 16)}`;
    cells.set(key, [...(cells.get(key) ?? []), d]);
  }
  const clumps: Vec2[] = [];
  for (const trees of [...cells.values()].sort((p, q) => q.length - p.length)) {
    if (trees.length < 3) continue;
    const o = { x: trees.reduce((n, d) => n + d.x, 0) / trees.length, z: trees.reduce((n, d) => n + d.z, 0) / trees.length };
    if (pavedAt(o.x, o.z) > 0.05 || PLACES.some((p) => dist(p, o) < 19) || clumps.some((q) => dist(q, o) < 15)) continue;
    clumps.push(o);
  }
  for (const o of clumps) {
    const shade = c.createRadialGradient(o.x, o.z, 2, o.x, o.z, 13);
    shade.addColorStop(0, '#66733d70');
    shade.addColorStop(1, '#66733d00');
    c.fillStyle = shade;
    c.fillRect(o.x - 13, o.z - 13, 26, 26);
    if (++wet % 6) continue;
    dry();
    yield;
  }
  dry();
  return canvas;
}

/** A torn outline, the same every time. */
function torn(half: number, big: boolean): Path2D {
  const path = new Path2D();
  const steps = big ? 180 : 96;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const [sx, cz] = [Math.sin(a), Math.cos(a)];
    // The big sheet is nearly square, the small one nearly round.
    const flat = big ? 1 / Math.max(Math.abs(sx), Math.abs(cz)) : 1;
    const k = i % steps;
    const rough = (noise(k * 0.37 + 5, 3) - 0.5) * 0.045 + (noise(k * 1.3 + 50, 9) - 0.5) * 0.022;
    const r = half * (0.965 + rough) * (big ? Math.min(flat, 1.36) : 1);
    path.lineTo(half + sx * r, half - cz * r);
  }
  path.closePath();
  return path;
}

/** Paper, burnt edge and outline never change: made once for each size. */
interface Frame { mask: HTMLCanvasElement; over: HTMLCanvasElement }
const frames = new Map<string, Frame>();
function frame(size: number, px: number, big: boolean): Frame {
  const key = `${size}/${px}/${big}`;
  const old = frames.get(key);
  if (old) return old;
  const half = size / 2;
  const edge = torn(half, big);
  const layer = (draw: (c: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.round(size * px);
    const c = canvas.getContext('2d')!;
    c.scale(px, px);
    draw(c);
    return canvas;
  };
  const made = {
    mask: layer((c) => c.fill(edge)),
    over: layer((c) => {
      c.save();
      c.clip(edge);
      if (big) {
        // Where it was folded.
        for (const [x, y, w, h] of [[size / 3, 0, 1, size], [(size * 2) / 3, 0, 1, size], [0, half, size, 1]]) {
          c.fillStyle = '#6b4a2e40';
          c.fillRect(x, y, w, h);
          c.fillStyle = '#fff3d14d';
          c.fillRect(x + (w === 1 ? 1 : 0), y + (h === 1 ? 1 : 0), w, h);
        }
      }
      const age = c.createRadialGradient(half, half, half * (big ? 0.8 : 0.66), half, half, half * (big ? 1.4 : 1));
      age.addColorStop(0, '#4a2a1200');
      age.addColorStop(1, '#4a2a1299');
      c.fillStyle = age;
      c.fillRect(0, 0, size, size);
      c.restore();
      c.lineWidth = big ? 5 : 3;
      c.strokeStyle = '#4a2c18';
      c.stroke(edge);
      c.lineWidth = 1;
      c.strokeStyle = '#c9a873';
      c.stroke(edge);
    }),
  };
  frames.set(key, made);
  return made;
}

/** The shadow under the sheet, on a canvas of its own: as a CSS filter it would be blurred again for every picture. */
function shade(sheet: HTMLCanvasElement, size: number, px: number, big: boolean): void {
  const el = sheet.previousElementSibling as HTMLCanvasElement | null;
  const key = `${size}/${px}/${big}`;
  if (!el?.matches('.shade') || el.dataset.for === key) return;
  el.dataset.for = key;
  const [blur, down, dark] = big ? [40, 18, '#000c'] : [7, 4, '#0009'];
  const pad = down + blur * 3;
  // So soft that a few points are enough for it.
  const fine = big ? 0.25 : 1;
  const wide = size + pad * 2;
  el.width = el.height = Math.round(wide * fine);
  el.style.width = el.style.height = `${wide}px`;
  el.style.margin = `${-pad}px`;
  const { mask, over } = frame(size, px, big);
  const whole = document.createElement('canvas');
  whole.width = whole.height = Math.round(size * fine);
  const w = whole.getContext('2d')!;
  w.drawImage(mask, 0, 0, whole.width, whole.width);
  w.drawImage(over, 0, 0, whole.width, whole.width);
  const c = el.getContext('2d')!;
  c.shadowColor = dark;
  c.shadowBlur = blur * 2 * fine;
  c.shadowOffsetX = el.width * 2;
  c.shadowOffsetY = down * fine;
  c.drawImage(whole, pad * fine - el.width * 2, pad * fine);
}

export const placeIcon = (p: Place) => mapSign(p === DOCK ? 'boat' : p.name);

/** Room taken on the sheet: a middle and half its width and height. */
interface Box { x: number; y: number; w: number; h: number }
const clash = (a: Box, b: Box) => Math.abs(a.x - b.x) < a.w + b.w && Math.abs(a.y - b.y) < a.h + b.h;
interface Sign { id: string; name: string; x: number; y: number; size: number; must: boolean; far: boolean }
const STEPS = [[0, 0], ...[0.4, 0.75, 1.1, 1.5, 2].flatMap((r) => Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r]))];

/** Where each sign was drawn, so it glides when it has to make room and fades when there is none. */
const drawn = new Map<string, { step: number; dx: number; dy: number; alpha: number; seen: number }>();
let turnNo = 0;
let lastIsland: HTMLCanvasElement | undefined;
let lastSize = 0;
let lastBig = false;
/** How plainly each friend is drawn. */
const strength = new Map<number, number>();

/** The big map without anything that moves. */
let still: { key: string; island: HTMLCanvasElement; canvas: HTMLCanvasElement; taken: Box[]; spots: Map<string, Box> } | undefined;

/** The locked house, from the totem's first line on, the same for everybody: it asks nobody who they are. */
export const lockSigns = (world: Pick<World, 'phase' | 'vaults'>): { at: Vec2; name: string; must: boolean }[] =>
  world.phase === 'reveal' ? [] : (world.vaults ?? []).flatMap((v, i) => (LOCKS[i] ? [{ at: LOCKS[i], name: shut(v) ? 'riddle' : 'solved riddle', must: shut(v) }] : []));

/** A sign moved to clear a name still points to the exact spot. */
function leader(c: CanvasRenderingContext2D, x: number, y: number, spot: { x: number; y: number }): void {
  if (Math.hypot(x - spot.x, y - spot.y) < 0.5) return;
  for (const [w, color] of [[5.5, INK], [2.5, '#ffc04a']] as const) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(spot.x, spot.y);
    c.lineWidth = w;
    c.lineCap = 'round';
    c.strokeStyle = c.fillStyle = color;
    c.stroke();
    c.beginPath();
    c.arc(spot.x, spot.y, w * 0.6 + 2, 0, 7);
    c.fill();
  }
}

const EXITS: ReadonlySet<string> = new Set(['radio', 'balloon', 'rowboat']);
const WAY = '#fff3c4';

const NOBODY: ReadonlySet<number> = new Set();

/** How wide each sheet is on the page. Asking the page itself makes it lay out all that changed in this picture so far. */
const widths = new WeakMap<Element, number>();
let sized: ResizeObserver | undefined;
function wide(el: HTMLElement): number {
  if (typeof ResizeObserver === 'undefined') return el.clientWidth;
  if (!widths.has(el)) (sized ??= new ResizeObserver((list) => list.forEach(({ target }) => widths.set(target, target.clientWidth)))).observe(el);
  // Just opened, or not looked at yet.
  return widths.get(el) || el.clientWidth;
}

/** Whoever runs in a duel, over the ring in which the hunter is told they are. Both see it in the same moment. */
const POINTED = 6;
const SELF = 3;
const faces = new Map<number, HTMLImageElement>();
function mug(c: CanvasRenderingContext2D, look: number, x: number, y: number, r: number): void {
  let image = faces.get(look);
  if (!image) faces.set(look, image = Object.assign(new Image(), { src: `/art/${face(look)}.webp` }));
  c.save();
  for (const [wide, color] of [[r + 1.5, INK], [r, RED], [r * 0.84, '#e3cfa2']] as const) {
    c.beginPath();
    c.arc(x, y, wide, 0, 7);
    c.fillStyle = color;
    c.fill();
  }
  c.clip();
  if (image.complete && image.naturalWidth) c.drawImage(image, x - r * 0.84, y - r * 0.84, r * 1.68, r * 1.68);
  c.restore();
}

/** The small map turns with you, so ahead is up. The big one has north up and names on it. */
export function drawMap(
  canvas: HTMLElement, island: HTMLCanvasElement, world: World, me: Player, time: number, big: boolean,
  pings: { x: number; z: number; why: string; until?: number }[], told: Place | undefined, calm: boolean, fell: readonly number[] = [], covert: ReadonlySet<number> = NOBODY,
  prizes: readonly { place: string; kind: string; gone: boolean; maybe: boolean }[] = [],
  yaw = me.aim,
): void {
  const el = canvas as HTMLCanvasElement;
  const px = Math.min(devicePixelRatio, 2);
  const size = wide(el);
  if (!size) return;
  // An offset on the atlas means something else on the compass. A distant friend
  // visible on the atlas must not flash on the rim when we fold it away.
  if (island !== lastIsland || size !== lastSize || big !== lastBig) {
    drawn.clear();
    strength.clear();
    lastIsland = island;
    lastSize = size;
    lastBig = big;
  }
  const full = Math.round(size * px);
  if (el.width !== full) el.width = el.height = full;
  const c = el.getContext('2d')!;
  const half = size / 2;
  const small = size < 150 && !big;
  const scale = half / (big ? sheet() : NEAR);
  const [cx, cz] = big ? [0, 0] : [me.x, me.z];
  const turn = big ? 0 : yaw + Math.PI;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  /** On the map, and pulled in to the rim when it lies outside. */
  const at = (o: Vec2, rim: number): { x: number; y: number; far: boolean } => {
    const [dx, dz] = [(o.x - cx) * scale, (o.z - cz) * scale];
    const over = big ? Math.max(Math.abs(dx), Math.abs(dz)) / (half - rim * 1.4) : Math.hypot(dx, dz) / (half - rim);
    const k = over > 1 ? 1 / over : 1;
    return { x: half + (dx * cos - dz * sin) * k, y: half + (dx * sin + dz * cos) * k, far: over > 1 };
  };
  const { mask, over } = frame(size, px, big);
  shade(el, size, px, big);
  const paper = (c: CanvasRenderingContext2D) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#d3bd90';
    c.fillRect(0, 0, full, full);
    c.setTransform(px, 0, 0, px, half * px, half * px);
    c.rotate(turn);
    c.scale(scale, scale);
    c.drawImage(island, -EDGE - cx, -EDGE - cz, EDGE * 2, EDGE * 2);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(mask, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.drawImage(over, 0, 0);
    c.setTransform(px, 0, 0, px, 0, 0);
  };
  const stamp = (c: CanvasRenderingContext2D, name: string, x: number, y: number, s: number): boolean => {
    const image = signAt(name, s, px);
    if (image) c.drawImage(image, x - s / 2, y - s / 2, s, s);
    return !!image;
  };
  const inside = (b: Box) => Math.max(Math.abs(b.x - half), Math.abs(b.y - half)) < half * 0.93 - b.w;

  const taken: Box[] = [];
  const spots = new Map<string, Box>();
  const art = big ? Math.round(clamp(size * 0.055, 26, 46)) : small ? 20 : 26;
  const [usual, exit] = [art, Math.round(art * 1.3)];
  if (big) {
    const key = `${size}/${px}`;
    if (still?.key !== key || still.island !== island) {
      const sheetOf = document.createElement('canvas');
      sheetOf.width = sheetOf.height = full;
      const s = sheetOf.getContext('2d')!;
      paper(s);
      const text = Math.round(clamp(size * 0.021, 10.5, 18));
      s.font = `700 ${text}px Cabin`;
      s.textAlign = 'center';
      s.lineJoin = 'round';
      let whole = true;
      // The boat first. Then each sign with its name under it, or over it where that is free.
      for (const p of [DOCK, ...PLACES.filter((q) => q !== DOCK)]) {
        // The way out is bigger than any place.
        const art = p === DOCK ? exit : usual;
        const own = at(p === DOCK ? BOAT : p, 0);
        const wide = s.measureText(p.name).width / 2 + 3;
        let best: { sign: Box; name: Box } | undefined;
        for (const [dx, dy] of STEPS) {
          const sign = { x: own.x + dx * art * 0.7, y: own.y + dy * art * 0.7, w: art * 0.5, h: art * 0.5 };
          for (const side of [1, -1]) {
            const name = { x: clamp(sign.x, wide + size * 0.04, size - wide - size * 0.04), y: sign.y + side * (art * 0.5 + text * 0.62), w: wide, h: text * 0.55 };
            if (!best && !taken.some((b) => clash(b, sign) || clash(b, name))) best = { sign, name };
          }
        }
        if (!best) continue;
        taken.push(best.sign, best.name);
        spots.set(p.name, best.sign);
        leader(s, best.sign.x, best.sign.y, own);
        whole = stamp(s, p === DOCK ? 'boat' : p.name, best.sign.x, best.sign.y, art) && whole;
        s.lineWidth = 4;
        s.strokeStyle = '#e3cfa2e6';
        s.fillStyle = INK;
        s.strokeText(p.name, best.name.x, best.name.y + text * 0.34);
        s.fillText(p.name, best.name.x, best.name.y + text * 0.34);
      }
      // A copy: the pins laid down below belong to this picture alone.
      still = whole ? { key, island, canvas: sheetOf, taken: [...taken], spots } : undefined;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, full, full);
      c.drawImage(sheetOf, 0, 0);
    } else {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, full, full);
      c.drawImage(still.canvas, 0, 0);
      taken.push(...still.taken);
      still.spots.forEach((b, name) => spots.set(name, b));
    }
    c.setTransform(px, 0, 0, px, 0, 0);
  } else paper(c);

  // What a place alone has, once somebody has found it: on the corner of its sign, paler when only known from other nights, palest when it is gone.
  if (big) for (const { place, kind, gone, maybe } of prizes) {
    const b = spots.get(place);
    if (!b) continue;
    c.globalAlpha = gone ? 0.3 : maybe ? 0.6 : 1;
    stamp(c, `prize ${kind}`, b.x + art * 0.5, b.y - art * 0.34, Math.round(art * 0.78));
    c.globalAlpha = 1;
  }

  // Me first: nothing may cover the arrow. Then by how much it matters right now.
  const mine = at(me, 10);
  const k = big ? (size < 500 ? 0.86 : 1.15) : small ? 0.9 : 1.05;
  const body: Box = { x: mine.x, y: mine.y, w: 11 * k, h: 12 * k };
  const signs: Sign[] = [];
  const goal = big ? Math.round(art * 0.9) : small ? 22 : 28;
  const spot = (id: string, name: string, o: Vec2, s: number, must = false) => {
    const { x, y, far } = at(o, 0);
    if (far && !must) return;
    signs.push({ id, name, x, y, size: s, must, far });
  };
  const friends = me.role === 'killer' ? [] : world.players.filter((q) => q !== me && q.role !== 'killer' && q.status !== 'escaped');
  // Somebody who calls for help is where the sign is: it does not step aside.
  for (const q of friends) if (q.status === 'down') spot(`p${q.id}`, 'fallen', q, goal, true);
  if (!big) spot('boat', 'boat', BOAT, goal, true);
  // Under the dome somebody turns the crank: his guests see him, and he sees where it is done.
  const his = shown(world);
  if (his && me.role !== 'killer') spot('him', 'him', his, goal, true);
  if (me.role === 'killer' && burns(world) && TABLES[0]) spot('sky', 'Observatory', TABLES[0], goal, true);
  lockSigns(world).forEach((l, i) => spot(`lock${i}`, l.name, l.at, goal, l.must));
  // What I saw fall is remembered, on the big map only.
  if (big && !world.bloodMoon) for (const id of fell) spot(`i${id}`, world.items[id].kind, world.items[id], goal, true);
  if (world.bloodMoon) for (const i of onRedMap(world)) spot(`i${i.id}`, i.kind, i, goal, true);
  if (world.out && !world.out.left) world.out.comes ? spot('balloon', 'balloon', basketAt(world.out, world.time), big ? exit : goal, true) : spot('radio', 'radio', world.out.radio, big ? exit : goal, true);
  const { twist } = world;
  const crate = twistOf(world, 'drop');
  const cake = world.items.find((i) => i.kind === 'cake');
  if (crate?.at && crate.open < 1) spot('cake', 'cake', crate.at, goal, true);
  else if (twist?.name === 'rowboat' && twist.at && !twist.left) spot('rowboat', 'rowboat', spotOf(twist, world.time)!, big ? exit : goal, true);
  else if (cake && cake.holder !== GONE && cake.lost <= 0) spot('cake', 'cake', world.players[cake.holder] ?? cake, goal, true);
  if (!big) {
    if (told && told !== DOCK) spot(told.name, told.name, told, art, true);
    // Where you stand is written under the map already.
    PLACES.filter((p) => p !== DOCK && p !== told && dist(p, me) > 12).sort((a, b) => dist(a, me) - dist(b, me)).slice(0, small || world.bloodMoon ? 3 : 5).forEach((p) => spot(p.name, p.name, p, art));
  }

  const pulse = calm ? 0.5 : (time * 0.9) % 1;
  const halo = (x: number, y: number, r: number, color: string) => {
    c.beginPath();
    c.arc(x, y, r * (0.75 + pulse * 0.7), 0, 7);
    c.lineWidth = small ? 2.5 : 3.5;
    c.strokeStyle = color;
    c.globalAlpha = 1 - pulse * 0.8;
    c.stroke();
    c.globalAlpha = 1;
  };
  const shows = (p: { why: string; until?: number }) => !world.duel || p.why !== 'reveal' || me.role === 'killer' || time > (p.until ?? 0) - POINTED && time < (p.until ?? 0) - POINTED + SELF;
  for (const p of pings) {
    if (!shows(p) || (world.duel && p.why === 'reveal')) continue;
    const { x, y } = at(p, 16);
    const color = p.why === 'boo' ? '#3f7fa8' : RED;
    halo(x, y, small ? 10 : 14, color);
    halo(x, y, small ? 5 : 7, color);
  }
  const last = world.duel && pings.findLast((p) => p.why === 'reveal');
  const hint = last && shows(last) ? last : undefined;
  // As wide as the hint is rough, and it closes in on that when it comes.
  const since = hint ? time - ((hint.until ?? 0) - POINTED) : 0;
  const ring = Math.max(roughly(world.ran ?? 0) * scale, small ? 4 : 5) * (calm ? 1 : 1 + Math.max(0, 1 - since / 0.5) ** 2);
  if (hint && !at(hint, 16).far) {
    const { x, y } = at(hint, 16);
    c.beginPath();
    c.arc(x, y, ring, 0, 7);
    c.fillStyle = `${RED}4d`;
    c.fill();
    c.lineWidth = small ? 2 : 2.5;
    c.strokeStyle = RED;
    c.stroke();
  }
  // Every way out has the same ring of light, so one sees at a glance how many there are.
  const dock = big && DOCK ? spots.get(DOCK.name) : undefined;
  if (dock) halo(dock.x, dock.y, exit * 0.6, WAY);
  if (big && told) {
    const b = spots.get(told.name);
    if (b) halo(b.x, b.y, art * 0.75, RED);
  }

  // The way I look, under everything that has a meaning.
  const long = big ? 46 : small ? 30 : 46;
  c.save();
  c.translate(mine.x, mine.y);
  c.rotate(big ? Math.PI - yaw : 0);
  const cone = c.createRadialGradient(0, 0, 3, 0, 0, long);
  cone.addColorStop(0, '#fff8e0f2');
  cone.addColorStop(1, '#fff6dc00');
  c.fillStyle = cone;
  c.beginPath();
  c.moveTo(0, 0);
  c.arc(0, 0, long, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
  c.fill();
  c.restore();

  // On the compass draw the most important last. No collision may change a bearing or distance.
  if (!big) signs.reverse();
  taken.push(body);
  turnNo++;
  for (const sign of signs) {
    if (!big) {
      const { x, y, far, size } = sign;
      const toldHere = told && (sign.id === told.name || (told === DOCK && sign.id === 'boat'));
      // A smaller badge behind an outward arrowhead, never a normal pin on the coast.
      const wide = far ? Math.round(size * 0.68) : size;
      const inset = far ? (wide / 2 + 9) / half : 0;
      const u = x - (x - half) * inset, v = y - (y - half) * inset;
      if (far) {
        c.save();
        c.translate(x, y);
        c.rotate(Math.atan2(y - half, x - half));
        c.beginPath();
        c.moveTo(-1.5, 0);
        c.lineTo(-11, -7);
        c.lineTo(-9, 0);
        c.lineTo(-11, 7);
        c.closePath();
        c.lineJoin = 'round';
        c.lineWidth = 3;
        c.strokeStyle = INK;
        c.stroke();
        c.fillStyle = '#ffc04a';
        c.fill();
        c.restore();
      }
      if (toldHere || sign.name === 'fallen' || sign.id === 'him' || sign.id === 'sky') halo(u, v, wide * (toldHere ? 0.7 : 0.55), RED);
      stamp(c, sign.name, u, v, wide);
      continue;
    }
    if (sign.id === 'him' || sign.id === 'sky') halo(sign.x, sign.y, sign.size * 0.6, RED);
    const was = drawn.get(sign.id);
    const fresh = !was || was.seen < turnNo - 3;
    const now = fresh ? { step: 0, dx: 0, dy: 0, alpha: 1, seen: turnNo } : was;
    // A little air all round, and the ring round a fallen friend counts as well.
    const room = sign.name === 'fallen' ? 0.74 : sign.must ? 0.56 : 0.64;
    const box = (step: number): Box => ({ x: sign.x + STEPS[step][0] * sign.size, y: sign.y + STEPS[step][1] * sign.size, w: sign.size * room, h: sign.size * room });
    const free = (step: number) => {
      const b = box(step);
      return (inside(b) || (step === 0 && sign.must)) && !taken.some((o) => clash(o, b));
    };
    let step = 0;
    if (sign.name !== 'fallen' && !free(0)) step = now.step && free(now.step) ? now.step : STEPS.findIndex((_, i) => free(i));
    if (step < 0 && sign.must) step = now.step;
    if (step >= 0) {
      now.step = step;
      taken.push(box(step));
    }
    const ease = fresh ? 1 : 0.25;
    now.dx += (STEPS[now.step][0] * sign.size - now.dx) * ease;
    now.dy += (STEPS[now.step][1] * sign.size - now.dy) * ease;
    now.alpha = fresh ? (step >= 0 ? 1 : 0) : clamp(now.alpha + (step >= 0 ? 0.2 : -0.34), 0, 1);
    now.seen = turnNo;
    drawn.set(sign.id, now);
    if (!now.alpha) continue;
    const x = sign.x + now.dx, y = sign.y + now.dy;
    leader(c, x, y, sign);
    if (sign.name === 'fallen') halo(x, y, sign.size * 0.48, RED);
    if (EXITS.has(sign.id)) halo(x, y, sign.size * 0.6, WAY);
    c.globalAlpha = now.alpha;
    stamp(c, sign.name, x, y, sign.size);
    c.globalAlpha = 1;
  }

  c.save();
  c.translate(mine.x, mine.y);
  c.rotate(big ? Math.PI - yaw : 0);
  c.scale(k, k);
  c.beginPath();
  c.moveTo(0, -14);
  c.lineTo(9, 9);
  c.lineTo(0, 4.5);
  c.lineTo(-9, 9);
  c.closePath();
  c.lineJoin = 'round';
  // White, because red is for what hurts and gold for what to do.
  c.lineWidth = 6;
  c.strokeStyle = INK;
  c.stroke();
  c.fillStyle = '#fffaf0';
  c.fill();
  c.restore();

  // Friends lie on top of everything, my arrow too, and never make room: a pin that steps aside is a friend in the wrong place.
  for (const q of friends) {
    const ghost = q.status === 'ghost';
    if (ghost ? me.status !== 'ghost' : q.status !== 'up') { strength.delete(q.id); continue; }
    // Who robbed the boat is not for the map to tell (taken.ts).
    const part = covert.has(q.carry) ? undefined : world.items[q.carry];
    const holds = part && isPart(part);
    const s = ghost ? (big ? 20 : small ? 15 : 18) : holds ? goal : big ? (size < 500 ? 15 : 19) : small ? 14 : 18;
    // The boat lies near the edge of the sheet, so on the big map only the rim itself counts as outside.
    const { x, y, far } = at(q, big ? 8 : 0);
    // Too far away it goes out at the rim, quickly.
    const alpha = clamp((strength.get(q.id) ?? (far ? 0 : 1)) + (far ? -0.34 : 0.2), 0, 1);
    strength.set(q.id, alpha);
    if (!alpha) continue;
    c.globalAlpha = alpha;
    // Close to me it is smaller, so that the tip of my arrow still shows.
    const image = signAt(ghost ? 'ghost' : holds ? part.kind : 'friend', s, px);
    const wide = s * (0.56 + 0.44 * clamp(Math.hypot(x - mine.x, y - mine.y) / 16, 0, 1));
    if (image) c.drawImage(image, x - wide / 2, y - wide / 2, wide, wide);
    c.globalAlpha = 1;
  }

  // Above everything, for it lasts only a moment. It sits on the ring, so that the ring stays open.
  const runs = world.players.find((q) => q.role !== 'killer');
  if (runs && hint) {
    const { x, y, far } = at(hint, 16);
    const usual = big ? 22 : small ? 12 : 16;
    const r = usual * (calm ? 1 : clamp(since / 0.15, 0.3, 1) * (1 + 0.35 * Math.max(0, 1 - since / 0.6)));
    const up = far ? 0 : ring + usual * 0.9;
    // Over it or under it: where it hides less of my own arrow, and is on the map.
    const free = (to: number) => (to < usual * 1.2 || to > size - usual * 1.2 ? -99 : Math.min(Math.hypot(x - mine.x, to - mine.y), usual + 12));
    mug(c, runs.look, x, free(y - up) >= free(y + up) ? y - up : y + up, r);
  }
}
