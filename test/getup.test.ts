/** Knocked down on a phone: the killer needs something to press, for every press gets him up sooner. */
import { beforeEach, expect, it, vi } from 'vitest';
import { Game } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';

vi.mock('../src/hud-icons', () => ({ icon: () => '', pic: () => '' }));
vi.mock('../src/ui', () => ({ icon: () => '', SIGN_NAMES: [] }));

type Run = (e: Record<string, unknown>) => void;
class El {
  on: Record<string, Run> = {};
  className = ''; hidden = false; dataset: Record<string, string> = {}; textContent = '';
  style = { setProperty() {} };
  classList = { add() {}, remove() {}, toggle() {} };
  kids: El[] = [];
  firstElementChild?: El;
  set innerHTML(_: string) { this.firstElementChild = new El(); }
  append(...e: El[]) { this.kids.push(...e); }
  appendChild(e: El) { this.kids.push(e); return e; }
  querySelector() { return this.kids[0] ?? null; }
  getAnimations() { return []; }
  removeAttribute() {}
  setAttribute() {}
  toggleAttribute() {}
  addEventListener(name: string, run: Run) { this.on[name] = run; }
}
beforeEach(async () => {
  await physicsReady;
  vi.stubGlobal('document', Object.assign(new El(), { createElement: () => new El(), getElementById: () => new El(), documentElement: {} }));
  for (const [k, v] of Object.entries({ addEventListener() {}, scrollTo() {}, innerWidth: 390, innerHeight: 844, navigator: { userAgent: 'Android' }, localStorage: { getItem: () => null, setItem() {} } })) vi.stubGlobal(k, v);
});

it('gives the killer on the ground his jump button, and a press there jumps', async () => {
  const { Touch } = await import('../src/touch');
  const pressed: string[] = [];
  const touch = new Touch(new El() as never, { active: true, yaw: 0, sense: 1, press: (k: string) => pressed.push(k), lift() {}, tilt() {}, unlock() {} } as never);
  const jump = (touch as unknown as { jump: El }).jump;
  const game = new Game([0, 1].map((look) => ({ name: `P${look}`, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1);
  const w = game.world, [k, s] = w.players;
  Object.assign(w, { phase: 'play', killerWait: 0 });
  k.limp = 1.5;
  touch.update(w, k.id);
  expect(jump.hidden).toBe(false);
  expect(jump.dataset.word).toBe('Get up');
  jump.on.pointerdown({ pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0, timeStamp: 0 });
  expect(pressed).toContain('Space');
  k.limp = 0;
  touch.update(w, k.id);
  // Once he is up, the ordinary word replaces “Get up”.
  expect(jump.dataset.word).toBe('Jump');
  // Nobody else can do anything about it, so nothing asks them to.
  s.limp = 1.5;
  touch.update(w, s.id);
  expect(jump.hidden).toBe(true);
  game.physics.free();
});

it('fills the ghost button over the actual wait for a shout or a throw', async () => {
  const { Touch } = await import('../src/touch');
  const touch = new Touch(new El() as never, { active: true, yaw: 0, sense: 1, press() {}, lift() {} } as never);
  const act = (touch as unknown as { act: El }).act;
  const game = new Game([0, 1].map((look) => ({ name: '', bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1);
  const w = game.world, ghost = w.players[1];
  Object.assign(w, { phase: 'play', killerWait: 0 });
  Object.assign(ghost, { status: 'ghost', hp: 0 });
  const full = (wait: number) => {
    ghost.trick = wait;
    touch.update(w, ghost.id);
    return act.dataset.full;
  };
  expect([9, 4.5, 0, 5, 2.5, 14, 7, 0].map(full)).toEqual(['0%', '50%', '100%', '0%', '50%', '0%', '50%', '100%']);
  game.physics.free();
});
