// Takes turns on the graphics card, in the same queue as shoot.mjs: four at a time, not while the card is hot, and not while somebody needs it alone.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const LOCK = '/tmp/hungry-totem-gpu';
/** Starts this same script again once there is a place, and ends with its result. Returns only in that second run. */
export function waitForCard() {
  if (process.env.SHOOT_LOCKED || !existsSync('/usr/bin/flock')) return;
  const hot = () => Number(spawnSync('nvidia-smi', ['--query-gpu=temperature.gpu', '--format=csv,noheader'], { encoding: 'utf8' }).stdout) >= 86;
  for (let i = process.pid % 4; ; i = (i + 1) % 4) {
    while (hot()) spawnSync('sleep', [String(8 + (process.pid % 8))]);
    spawnSync('flock', ['-s', `${LOCK}-gate.lock`, 'true']);
    const { status } = spawnSync('flock', ['-s', `${LOCK}.lock`, 'flock', '-n', '-E', '75', `${LOCK}-${i}.lock`, process.execPath, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, SHOOT_LOCKED: '1' } });
    if (status !== 75) process.exit(status ?? 1);
    spawnSync('sleep', ['1']);
  }
}
