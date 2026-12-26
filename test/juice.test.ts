import { expect, it, vi } from 'vitest';
import './measure';
import { idleInput, type SoundName, type World } from '../src/sim/game';
import type { Offer } from '../src/sim/offer';

vi.doMock('../src/render/land', () => ({}));
const { Interact } = await import('../src/render/interact');
const { Touch } = await import('../src/touch');

// Exercise the real key and event handlers without drawing the sign.
function hands(offer?: Partial<Offer>) {
  const say = vi.fn(), burst = vi.fn();
  const signs: InstanceType<typeof Interact> = Object.assign(Object.create(Interact.prototype), {
    say, burst, eye: { speak() {} }, offers: [offer && { key: 'E', ...offer }], time: 1, pressed: -9, held: 0,
  });
  const world = { phase: 'play', players: [{ x: 0, z: 0, status: 'up', limp: 0, hiding: -1, grip: -1, carry: 0, food: 1 }], items: [{ kind: 'battery' }] } as unknown as World;
  const press = (keys: Partial<ReturnType<typeof idleInput>>) => signs.press({ ...idleInput(0), ...keys }, world, 0);
  const hear = (name: SoundName, x = 0) => signs.event({ type: 'sound', name, x, z: 0 }, world, 0);
  return { press, hear, say, burst, me: world.players[0] };
}

it('a pickup nearby cannot finish a rescue or consume its answer', () => {
  const { press, hear, say, burst } = hands({ does: 'heart', hold: true, on: { kind: 'person', id: 1 } });
  press({ tapUse: true, use: true });
  hear('pickup', 4);
  expect(burst).not.toHaveBeenCalled();
  hear('revive');
  expect(burst).toHaveBeenCalledOnce();
  expect(say.mock.calls).toEqual([['press'], ['yes']]);
});

it('a pickup tapped and released between ticks still gets one answer', () => {
  const { press, hear, say } = hands({ does: 'take', on: { kind: 'item', id: 0 } });
  press({ tapUse: true });
  hear('pickup');
  hear('pickup');
  expect(say.mock.calls).toEqual([['press'], ['yes']]);
});

it('drop and throw acknowledge the press before the host answers', () => {
  const { press, say } = hands();
  press({ drop: true });
  press({ act: true });
  expect(say.mock.calls).toEqual([['press'], ['press']]);
});

it('a bare swing gets one immediate answer, with no extra taps during cooldown', () => {
  const { press, say, me } = hands();
  me.carry = -1;
  me.cooldown = 0;
  press({ act: true });
  me.cooldown = 0.4;
  press({ act: true });
  expect(say.mock.calls).toEqual([['press']]);
});

it.each([
  ['hide', 'hide'], ['door', 'hide'], ['boat', 'install'], ['totem', 'eat'], ['cake', 'unlock'],
] as const)('only confirms %s when its sound arrives', (does, sound) => {
  const { press, hear, say } = hands({ does, on: { kind: 'self', id: 0 } });
  press({ tapUse: true, use: true });
  hear('pickup');
  expect(say.mock.calls).toEqual([['press']]);
  hear(sound);
  expect(say.mock.calls).toEqual([['press'], ['yes']]);
});

it('letting go of a long hold is not itself a success pulse', () => {
  const vibrate = vi.fn();
  vi.stubGlobal('navigator', { vibrate });
  try {
    const phone = Object.create(Touch.prototype);
    const p = { hp: 3, status: 'up', hold: 4 };
    phone.feelIt({ engine: 0.4 }, p);
    p.hold = 0;
    phone.feelIt({ engine: 0.4 }, p);
    expect(vibrate).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});
