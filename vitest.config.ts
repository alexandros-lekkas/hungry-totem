/**
 * Tests play the game, so how long one takes says more about the machine than about the game. No test has a clock to
 * beat: every loop in them ends after so many seconds of play. The limit here only stops one that hangs.
 */
import { defineConfig } from 'vitest/config';

const HANG = 15 * 60_000;
export default defineConfig({
  // Four, as on GitHub, so a run here is a run there and leaves room for others.
  test: { testTimeout: HANG, hookTimeout: HANG, maxWorkers: 4, setupFiles: ['test/ready.ts'] },
});
