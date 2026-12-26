/** The walkie-talkie's button on a phone: waves and gold while my voice goes out of it, and never otherwise. */
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/hud-icons', () => ({ icon: (name: string) => name }));
vi.mock('../src/ui', () => ({ icon: () => '', SIGN_NAMES: [] }));

/** As much of a page as the buttons need. */
class El {
  kids: El[] = [];
  className = '';
  hidden = false;
  dataset: Record<string, string> = {};
  style = { setProperty() {} };
  has = new Set<string>();
  classList = { add: (c: string) => void this.has.add(c), remove: (c: string) => void this.has.delete(c), toggle: (c: string, on = !this.has.has(c)) => void (on ? this.has.add(c) : this.has.delete(c)) };
  firstElementChild?: El;
  html = '';
  set innerHTML(html: string) { this.html = html; this.firstElementChild = html.startsWith('<') ? new El() : undefined; }
  append(...e: El[]) { this.kids.push(...e); }
  appendChild(e: El) { this.kids.push(e); return e; }
  removeAttribute() {}
  setAttribute() {}
  toggleAttribute() {}
  querySelector() { return null; }
  contains() { return false; }
  addEventListener() {}
}
const hud = new El();

beforeEach(() => {
  hud.kids = [];
  vi.stubGlobal('document', Object.assign(new El(), { createElement: () => new El(), getElementById: () => hud }));
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('innerHeight', 844);
  vi.stubGlobal('navigator', { userAgent: 'Android' });
});

/** Me with one thing in the pocket, and its button. */
async function pocket(kind: string) {
  const [{ Touch }, { Voice }, { settings }, { started }] = await Promise.all([import('../src/touch'), import('../src/voice'), import('../src/settings'), import('./play')]);
  Object.assign(settings, { push: false });
  const { world } = started();
  const me = world.players.find((p) => p.role === 'survivor')!;
  const item = world.items.find((i) => i.kind === 'coconut' && !i.fake)!;
  Object.assign(item, { kind, holder: -3, stuck: 0 });
  Object.assign(me, { gadget: item.id, hiding: -1, limp: 0 });
  const touch = new Touch(new El() as never, { active: true, yaw: 0, sense: 1, press() {}, lift() {} } as never);
  const button = hud.kids[0].kids.find((b) => b.className === 'pocket')!;
  /** The key is held or not, the microphone muted or not, and the host says `using` or has not yet. */
  return (held: boolean, muted: boolean, using = held) => {
    const voice = Object.assign(Object.create(Voice.prototype), { on: true, mic: {}, onAir: held, muted });
    me.using = using ? 3 : 0;
    touch.onAir = voice.calls;
    touch.update(world, me.id);
    return [button.firstElementChild!.html, button.has.has('on')];
  };
}

it('shows waves and gold exactly while I am heard', async () => {
  const look = await pocket('walkie');
  expect(look(false, false)).toEqual(['walkie', false]);
  expect(look(true, false)).toEqual(['walkie on', true]);
  expect(look(true, true)).toEqual(['walkie', false]);
  // The microphone opens and shuts here: the sign waits for no host, neither way.
  expect(look(true, false, false)).toEqual(['walkie on', true]);
  expect(look(false, false, true)).toEqual(['walkie', false]);
});

it('leaves the other things as they were: gold while in use', async () => {
  const look = await pocket('flare');
  expect(look(false, false)).toEqual(['flare', false]);
  expect(look(true, true)).toEqual(['flare', true]);
});
