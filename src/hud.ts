/** Everything drawn on top of the 3D view. */
import { BLEED_TIME, IN_BOAT, ON_GROUND, didWin, isFood, isPart, type GameEvent, type Player, type World } from './sim/game';
import { BOAT, HIDING_SPOTS, PLACES, clamp, dist, landHeight } from './sim/island';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const MAP_RANGE = 82;
const PART_NAMES = { 'fuel can': 'Fuel can', battery: 'Battery', propeller: 'Propeller' } as const;

export const KEY_HELP: [string, string][] = [
  ['WASD', 'Move'], ['Shift', 'Run'], ['Space', 'Jump'], ['E', 'Pick up, hide, help, start boat'],
  ['Click', 'Throw, or hit as killer'], ['F', 'Feed the totem'], ['G', 'Drop'], ['L', 'Lantern'], ['Esc', 'Pause'],
];

export class Hud {
  private map = $<HTMLCanvasElement>('map').getContext('2d')!;
  private island!: HTMLCanvasElement;
  private pings: { x: number; z: number; until: number }[] = [];
  private tipUntil = 0;
  private newsUntil = 0;
  private hurt = 0;
  private lastHp = 3;
  private cache = new Map<string, string>();

  begin(me: Player): void {
    this.island = this.paintIsland();
    this.pings = [];
    this.tipUntil = this.newsUntil = this.hurt = 0;
    this.lastHp = me.hp;
    $('tip').hidden = true;
    $('news').textContent = '';
    $('status').querySelector<HTMLElement>('#hearts')!.hidden = me.role === 'killer';
    const words = {
      survivor: ['Survivor', 'Find three parts and fix the boat at the Old Dock.'],
      killer: ['Killer', 'Nobody leaves the island.'],
      traitor: ['Traitor', 'Look helpful. Make sure nobody escapes. Press F at the boat to steal a part back.'],
    }[me.role];
    const [title, text] = $('card').children as unknown as [HTMLElement, HTMLElement];
    title.textContent = words[0];
    title.className = me.role;
    text.textContent = matchMedia('(hover: none) and (pointer: coarse)').matches ? words[1].replace('Press F', 'Tap the prompt') : words[1];
    document.querySelector('[data-key=Click]')!.textContent = me.role === 'killer' ? 'Hit' : 'Throw';
  }

  event(e: GameEvent, time: number): void {
    if (e.type === 'tip') {
      $('tip').textContent = e.text;
      $('tip').hidden = false;
      this.tipUntil = time + 5.5;
    } else if (e.type === 'news') {
      $('news').textContent = e.text;
      this.newsUntil = time + 4.5;
    } else if (e.type === 'ping') this.pings.push({ x: e.x, z: e.z, until: time + 6 });
  }

  private set(id: string, html: string): void {
    if (this.cache.get(id) === html) return;
    this.cache.set(id, html);
    $(id).innerHTML = html;
  }

  update(world: World, me: number, time: number, dt: number): void {
    const p = world.players[me];
    $('card').hidden = world.phase !== 'reveal';
    if (time > this.tipUntil) $('tip').hidden = true;
    if (time > this.newsUntil) $('news').textContent = '';

    if (p.hp < this.lastHp) this.hurt = 1;
    this.lastHp = p.hp;
    this.hurt = Math.max(0, this.hurt - dt * 1.3);
    $('hurt').style.opacity = String(p.status === 'down' ? 0.55 : this.hurt * 0.8);
    document.querySelectorAll('.heart').forEach((h, i) => h.classList.toggle('lost', i >= p.hp));
    const bar = $('stamina');
    bar.classList.toggle('tired', p.tired);
    (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${p.stamina / 100})`;
    this.set('bag', p.food ? `Food ${p.food}` : '');
    this.set('parts', world.items.filter(isPart).map((i) =>
      `<span class="${i.holder === IN_BOAT ? 'done' : ''}">${PART_NAMES[i.kind as keyof typeof PART_NAMES]}</span>`).join(''));
    this.set('prompt', prompt(world, p));
    document.querySelector<HTMLElement>('[data-key=KeyG]')!.hidden = p.carry < 0;

    const reviving = world.players.some((q) => q !== p && q.status === 'down' && dist(p, q) < 2.3);
    const share = p.hold > 0 ? (reviving ? p.hold / 3.5 : world.engine) : 0;
    $('hold').hidden = share <= 0;
    ($('hold').firstElementChild as HTMLElement).style.transform = `scaleX(${share})`;
    this.drawMap(world, p, time);
  }

  private paintIsland(): HTMLCanvasElement {
    const size = 180;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    // Painted once, so keep it out of graphics memory, which a driver reset wipes.
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    const image = c.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const x = ((i % size) / size - 0.5) * MAP_RANGE * 2;
      const z = (Math.floor(i / size) / size - 0.5) * MAP_RANGE * 2;
      const h = landHeight(x, z);
      const color = h < 0 ? [24, 66, 88] : h < 1.7 ? [203, 180, 128] : h < 4 ? [70, 132, 74] : [54, 108, 62];
      image.data.set([...color, 235], i * 4);
    }
    c.putImageData(image, 0, 0);
    return canvas;
  }

  private drawMap(world: World, me: Player, time: number): void {
    const c = this.map;
    const at = (v: number) => (v / MAP_RANGE / 2 + 0.5) * 360;
    c.save();
    c.clearRect(0, 0, 360, 360);
    c.beginPath();
    c.arc(180, 180, 180, 0, 7);
    c.clip();
    c.drawImage(this.island, 0, 0, 360, 360);
    c.font = '21px "Lilita One"';
    c.textAlign = 'center';
    c.lineWidth = 4;
    c.strokeStyle = '#10212ccc';
    c.fillStyle = '#fff6e4';
    for (const p of PLACES) {
      // Two short lines, pulled in from the rim, so neighbours do not run into each other.
      const lines = p.name.split(' ');
      const half = Math.max(...lines.map((l) => c.measureText(l).width)) / 2;
      const y = clamp(at(p.z), 30, 336);
      const room = Math.max(0, Math.sqrt(172 ** 2 - (Math.abs(y - 180) + 8) ** 2) - half);
      const x = clamp(at(p.x), 180 - room, 180 + room);
      lines.forEach((line, i) => {
        const ly = y + (i - (lines.length - 1) / 2) * 20 + 7;
        c.strokeText(line, x, ly);
        c.fillText(line, x, ly);
      });
    }
    const dot = (x: number, z: number, r: number, color: string) => {
      c.beginPath();
      c.arc(at(x), at(z), r, 0, 7);
      c.fillStyle = color;
      c.fill();
      c.stroke();
    };
    dot(BOAT.x, BOAT.z, 6, '#d8433f');
    const totem = world.items.find((i) => i.kind === 'totem');
    if (totem && totem.lost <= 0) dot(totem.x, totem.z, 9 + Math.sin(time * 4) * 1.5, '#7dffb0');
    if (world.bloodMoon) for (const i of world.items) if (isPart(i) && i.holder === ON_GROUND && i.lost <= 0) dot(i.x, i.z, 7, '#ffcf4a');
    this.pings = this.pings.filter((p) => p.until > time);
    for (const p of this.pings) {
      const age = 6 - (p.until - time);
      c.beginPath();
      c.arc(at(p.x), at(p.z), 6 + ((age * 26) % 40), 0, 7);
      c.strokeStyle = `rgba(239,81,72,${1 - ((age * 26) % 40) / 40})`;
      c.stroke();
    }
    c.translate(at(me.x), at(me.z));
    c.rotate(-me.yaw);
    c.beginPath();
    c.moveTo(0, 14);
    c.lineTo(9, -9);
    c.lineTo(-9, -9);
    c.closePath();
    c.fillStyle = '#fff';
    c.strokeStyle = '#10212c';
    c.fill();
    c.stroke();
    c.restore();
  }

  results(world: World, me: number): void {
    const [title, list] = $('end').firstElementChild!.children as unknown as [HTMLElement, HTMLElement];
    const mine = world.players[me];
    const won = didWin(mine, world.players);
    title.textContent = mine.role === 'survivor' ? (won ? 'You got away' : 'You are stuck here') : won ? 'You win' : 'They got away';
    title.className = won ? 'survivor' : 'killer';
    list.replaceChildren(...world.players.map((p) => {
      const row = document.createElement('li');
      const name = document.createElement('span');
      const role = document.createElement('span');
      name.textContent = p.name;
      role.textContent = p.role === 'survivor' ? (p.status === 'escaped' ? 'Escaped' : 'Stuck') : p.role === 'killer' ? 'Killer' : 'Traitor';
      row.className = didWin(p, world.players) ? 'won' : '';
      row.append(name, role);
      return row;
    }));
  }
}

const key = (k: string, text: string) => `<b>${k}</b>${text}`;

/** The one thing worth telling you right now. */
function prompt(world: World, p: Player): string {
  if (world.phase !== 'play') return '';
  if (p.role === 'killer' && world.killerWait > 0) return `You wake up in ${Math.ceil(world.killerWait)}`;
  if (p.status === 'ghost') return 'You are a ghost';
  if (p.status === 'down') return `Wait for help... ${Math.ceil(Math.min(p.bleed, BLEED_TIME))}`;
  if (p.status !== 'up') return '';
  if (p.hiding >= 0) return key('E', 'Come out');
  const nearBoat = dist(p, BOAT) < 4.2;
  const held = world.items[p.carry];
  const parts = world.items.filter(isPart);
  const totem = world.items.find((i) => i.kind === 'totem')!;
  if (p.role !== 'killer' && world.players.some((q) => q.status === 'down' && q.id !== p.id && dist(p, q) < 2.3)) return key('E', 'Hold to help');
  if (nearBoat && p.role !== 'killer') {
    if (world.sailing > 0) return `Leaving in ${Math.ceil(world.sailing)}. Stay here!`;
    if (held && isPart(held)) return key('E', `Fit the ${held.kind}`);
    if (parts.every((i) => i.holder === IN_BOAT)) return key('E', 'Hold to start the engine');
    if (p.role === 'traitor' && parts.some((i) => i.holder === IN_BOAT)) return key('F', 'Steal a part');
  }
  if (p.food > 0 && (held === totem || (totem.holder === ON_GROUND && dist(totem, p) < 2.3))) return key('F', 'Feed the totem');
  const near = world.items
    .filter((i) => i.holder === ON_GROUND && !i.flying && i.lost <= 0 && dist(i, p) < 2.3)
    .filter((i) => (i.kind === 'bandage' ? p.role !== 'killer' && p.hp < 3 : isFood(i) ? p.food < 3 : p.carry < 0 && !(isPart(i) && p.role === 'killer')))
    .sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (near) return key('E', near.kind === 'totem' ? 'Pick up the totem' : `Take the ${near.kind}`);
  if (HIDING_SPOTS.some((h) => dist(h, p) < 1.9)) {
    if (p.role === 'killer') return key('E', 'Search');
    if (p.carry < 0) return key('E', 'Hide');
  }
  return '';
}
