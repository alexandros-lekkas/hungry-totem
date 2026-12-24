import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HostSession } from '../src/net/session';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('a host who reloads in the waiting room does not send everybody through the first night again', () => {
  const tab = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v) });
  const net = new FakeNet();
  const host = new Browser(net, 'NIGHT', true, 'Host');
  const friend = new Browser(net, 'NIGHT', false, 'Friend');
  run([host, friend], 1);
  host.lobby.start(5, true);
  expect(!!(host.session as HostSession).night).toBe(true);
  (host.session as HostSession).night!.skip();
  run([host, friend], 0.5);
  expect(!!(host.session as HostSession).night).toBe(false);
  host.lobby.finish();
  host.lobby.close('', true);
  const again = new Browser(net, 'NIGHT', true, 'Host', 'Host2');
  run([again, friend], 12);
  again.lobby.start(5, true);
  expect(!!(again.session as HostSession).night).toBe(false);
  again.lobby.close();
  friend.lobby.close();
});
