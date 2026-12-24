/** The waiting room and the last picture: who starts, something to do, and no Invite once the room is full. */
import { beforeEach, expect, it, vi } from 'vitest';

/** Just enough of a page. */
class Thing {
  hidden = false; textContent = ''; innerHTML = ''; className = ''; type = ''; ariaLabel = ''; tabIndex = 0; dataset: Record<string, string> = {}; children: Thing[] = []; firstChild = { textContent: '' };
  offsetWidth = 80; offsetHeight = 40; onclick?: () => void; heard: Record<string, ((e: any) => void)[]> = {};
  style = { setProperty() {} }; classList = { toggle() {}, add() {}, remove() {}, contains: () => false };
  append(...all: Thing[]) { this.children.push(...all); } prepend(...all: Thing[]) { this.children.unshift(...all); } appendChild(one: Thing) { this.append(one); return one; }
  querySelector() { return this; } querySelectorAll() { return this.children; } remove() {} setAttribute() {}
  contains(one: unknown) { return this.children.includes(one as Thing); } focus() { page.activeElement = this; }
  addEventListener(kind: string, f: (e: any) => void) { (this.heard[kind] ??= []).push(f); }
  checkVisibility() { return !this.hidden; } getBoundingClientRect() { return { left: 0, top: 0, width: 80, height: 80 }; } matches() { return false; } click() { this.onclick?.(); }
}
const page = { activeElement: undefined as unknown };
let things: Record<string, Thing>;
let keys: ((e: any) => void)[];
const at = (id: string) => (things[id] ??= new Thing());
beforeEach(() => {
  vi.resetModules();
  things = {};
  keys = [];
  page.activeElement = undefined;
  vi.stubGlobal('document', { addEventListener() {}, get activeElement() { return page.activeElement; }, createElement: () => new Thing(), getElementById: at, querySelectorAll: () => [], body: { append: (box: any) => (things[box.id] = box), dataset: {} },
    querySelector: (s: string) => (s === '#emotes:not([hidden])' ? (at('emotes').hidden ? null : at('emotes')) : at(s)) });
  vi.stubGlobal('ResizeObserver', class { observe() {} });
  vi.stubGlobal('addEventListener', (kind: string, f: (e: any) => void) => void (kind === 'keydown' && keys.push(f)));
  vi.stubGlobal('dispatchEvent', (e: any) => keys.forEach((f) => f({ ...e, key: e.key, target: {} })));
  vi.stubGlobal('KeyboardEvent', class { key: string; constructor(_: string, o: { key: string }) { this.key = o.key; } });
  vi.stubGlobal('Image', class {});
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
});
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, look: i }));

it('a full room invites nobody, and does again as soon as somebody leaves', async () => {
  const { fillRoom } = await import('../src/screens');
  const shown = [1, 7, 8, 7].map((n) => { fillRoom(people(n), 0); return !at('invite').hidden; });
  expect(shown).toEqual([true, true, false, true]);
});

const wheel = async () => {
  const { Emoting } = await import('../src/emotes');
  const said: number[] = [];
  const stage = { covers: true, showing: 'lobby', spots: () => [{ x: 400, y: 200, feet: 500, id: 0 }] };
  new Emoting({ touch: false, active: false } as never, new Thing() as never, stage as never, () => ({ lobby: { me: 0, emote: (n: number) => said.push(n) }, playing: false, look: 0 }) as never);
  return { said, room: at('#lobby .row').children[0], end: at('#end .panel').children[0], box: at('emotes') };
};

it('a button in the room and one on the last picture open the wheel, and what is chosen reaches the others', async () => {
  const { said, room, end, box } = await wheel();
  for (const button of [room, end]) {
    expect(box.hidden).toBe(true);
    button.click();
    expect(box.hidden).toBe(false);
    box.children[8].click();
    expect(box.hidden).toBe(true);
  }
  expect(said).toEqual([8, 8]);
});

it('a gamepad chooses on the wheel, and the right button closes it without a word', async () => {
  const { said, room, box } = await wheel();
  const { padMenu } = await import('../src/padmenu');
  const pad = (down = -1) => ({ axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === down })) }) as unknown as Gamepad;
  room.click();
  padMenu(pad(), 0);
  padMenu(pad(0), 20);
  expect([box.hidden, said]).toEqual([true, [1]]);
  expect(page.activeElement).toBe(room);
  padMenu(pad(), 40);
  room.click();
  padMenu(pad(1), 60);
  expect([box.hidden, said]).toEqual([true, [1]]);
});
