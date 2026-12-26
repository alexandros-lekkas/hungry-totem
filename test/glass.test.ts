import { afterEach, expect, it, vi } from 'vitest';
import { measureHeight } from '../src/glass';

afterEach(() => { vi.unstubAllGlobals(); });

it.each([
  [956, 378, 440, 956, true, 1, 440],
  [956, 378, 956, 440, true, 1, 440],
  [440, 894, 440, 956, true, 1, 956],
  [440, 956, 440, 956, true, 1, 956],
  [667, 355, 375, 667, true, 1, 375],
  [956, 378, 440, 956, false, 1, 378],
  [440, 796, 440, 956, false, 1, 796],
  [440, 510, 440, 956, true, 1, 510],
  [390, 894, 440, 956, true, 1, 894],
  [440, 894, 440, 956, true, 2, 894],
] as const)('window %i×%i, screen %i×%i, standalone %s and scale %i draw %i rows', (w, h, width, height, standalone, scale, rows) => {
  vi.stubGlobal('innerWidth', w);
  vi.stubGlobal('innerHeight', h);
  vi.stubGlobal('screen', { width, height });
  vi.stubGlobal('window', { visualViewport: { scale } });
  vi.stubGlobal('navigator', { standalone });
  expect(measureHeight()).toBe(rows);
});
