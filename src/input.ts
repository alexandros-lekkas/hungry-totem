/** Keyboard and mouse. */
import { idleInput, type Input } from './sim/game';
import { clamp } from './sim/island';

export class Controls {
  yaw = 0;
  pitch = 0.22;
  private down = new Set<string>();
  private taps = new Set<string>();
  /** Lets automated tests play without a real mouse lock. */
  forced = false;

  constructor(private canvas: HTMLCanvasElement, private onLock: (locked: boolean) => void) {
    addEventListener('keydown', (e) => {
      if (!this.active || e.metaKey || e.ctrlKey) return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.taps.add(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    addEventListener('mousedown', (e) => {
      if (this.active && e.button === 0) this.taps.add('Click');
    });
    addEventListener('mousemove', (e) => {
      if (!this.active) return;
      this.yaw -= clamp(e.movementX, -200, 200) * 0.0023;
      this.pitch = clamp(this.pitch + clamp(e.movementY, -200, 200) * 0.002, -0.7, 1.1);
    });
    document.addEventListener('pointerlockchange', () => {
      this.down.clear();
      this.taps.clear();
      this.onLock(this.active);
    });
  }

  get active(): boolean {
    return this.forced || document.pointerLockElement === this.canvas;
  }

  async lock(): Promise<void> {
    // Chrome refuses for about a second after Escape. The pause screen stays up in that case.
    try {
      await this.canvas.requestPointerLock();
    } catch {
      this.onLock(this.active);
    }
  }

  unlock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  read(): Input {
    const on = (...codes: string[]) => codes.some((c) => this.down.has(c));
    const tapped = (code: string) => this.taps.has(code);
    const input = idleInput(this.yaw);
    if (this.active) {
      const ahead = Number(on('KeyW', 'ArrowUp')) - Number(on('KeyS', 'ArrowDown'));
      const side = Number(on('KeyD', 'ArrowRight')) - Number(on('KeyA', 'ArrowLeft'));
      const size = Math.max(1, Math.hypot(ahead, side));
      input.mx = (Math.sin(this.yaw) * ahead - Math.cos(this.yaw) * side) / size;
      input.mz = (Math.cos(this.yaw) * ahead + Math.sin(this.yaw) * side) / size;
      input.sprint = on('ShiftLeft', 'ShiftRight');
      input.jump = on('Space');
      input.use = on('KeyE');
      input.tapUse = tapped('KeyE');
      input.feed = tapped('KeyF');
      input.drop = tapped('KeyG');
      input.lantern = tapped('KeyL');
      input.act = tapped('Click');
    }
    this.taps.clear();
    return input;
  }
}
