/** Keyboard and mouse, or fingers. */
import { idleInput, type Input } from './sim/game';
import { clamp } from './sim/island';

const STICK = 56;

export class Controls {
  yaw = 0;
  pitch = 0.22;
  private down = new Set<string>();
  private taps = new Set<string>();
  /** Lets automated tests play without a real mouse lock. */
  forced = false;
  /** Phones and tablets have no mouse to lock, so they get a stick and buttons. */
  readonly touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  private touching = false;
  private stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 };
  private look = { id: -1, x: 0, y: 0 };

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
      if (this.active && !this.touch && e.button === 0) this.taps.add('Click');
    });
    addEventListener('mousemove', (e) => {
      if (!this.active || this.touch) return;
      this.yaw -= clamp(e.movementX, -200, 200) * 0.0023;
      this.pitch = clamp(this.pitch + clamp(e.movementY, -200, 200) * 0.002, -0.7, 1.1);
    });
    document.addEventListener('pointerlockchange', () => {
      this.down.clear();
      this.taps.clear();
      this.onLock(this.active);
    });
    if (this.touch) this.listenToFingers();
  }

  /** Left half moves, right half looks. Push the stick all the way to run. */
  private listenToFingers(): void {
    const { stick, look } = this;
    const knob = document.getElementById('stick')!;
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      if (e.clientX < innerWidth / 2 && stick.id < 0) {
        Object.assign(stick, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
        knob.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;--x:0px;--y:0px`;
        knob.hidden = false;
      } else if (look.id < 0) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId === stick.id) {
        const x = e.clientX - stick.x;
        const y = e.clientY - stick.y;
        const over = Math.max(1, Math.hypot(x, y) / STICK);
        stick.dx = x / over / STICK;
        stick.dy = y / over / STICK;
        knob.style.setProperty('--x', `${stick.dx * STICK}px`);
        knob.style.setProperty('--y', `${stick.dy * STICK}px`);
      } else if (e.pointerId === look.id) {
        this.yaw -= (e.clientX - look.x) * 0.006;
        this.pitch = clamp(this.pitch + (e.clientY - look.y) * 0.005, -0.7, 1.1);
        look.x = e.clientX;
        look.y = e.clientY;
      }
    });
    const lift = (e: PointerEvent) => {
      if (e.pointerId === stick.id) this.dropStick();
      if (e.pointerId === look.id) look.id = -1;
    };
    addEventListener('pointerup', lift);
    addEventListener('pointercancel', lift);
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('visibilitychange', () => document.hidden && this.touching && this.unlock());
  }

  private dropStick(): void {
    Object.assign(this.stick, { id: -1, dx: 0, dy: 0 });
    document.getElementById('stick')!.hidden = true;
  }

  /** Makes an element on screen work like a key, for as long as a finger is on it. */
  button(element: HTMLElement, code: () => string): void {
    element.addEventListener('pointerdown', (e) => {
      const key = code();
      if (!this.active || !key) return;
      element.setPointerCapture(e.pointerId);
      this.taps.add(key);
      this.down.add(key);
      const lift = () => this.down.delete(key);
      element.addEventListener('lostpointercapture', lift, { once: true });
    });
  }

  get active(): boolean {
    return this.forced || this.touching || document.pointerLockElement === this.canvas;
  }

  async lock(): Promise<void> {
    if (this.touch) {
      this.touching = true;
      this.onLock(true);
      return;
    }
    // Chrome refuses for about a second after Escape. The pause screen stays up in that case.
    try {
      await this.canvas.requestPointerLock();
    } catch {
      this.onLock(this.active);
    }
  }

  unlock(): void {
    if (this.touching) {
      this.touching = false;
      this.down.clear();
      this.taps.clear();
      this.dropStick();
      this.look.id = -1;
      this.onLock(false);
    }
    if (document.pointerLockElement) document.exitPointerLock();
  }

  read(): Input {
    const on = (...codes: string[]) => codes.some((c) => this.down.has(c));
    const tapped = (code: string) => this.taps.has(code);
    const input = idleInput(this.yaw);
    if (this.active) {
      const ahead = Number(on('KeyW', 'ArrowUp')) - Number(on('KeyS', 'ArrowDown')) - this.stick.dy;
      const side = Number(on('KeyD', 'ArrowRight')) - Number(on('KeyA', 'ArrowLeft')) + this.stick.dx;
      const size = Math.max(1, Math.hypot(ahead, side));
      input.mx = (Math.sin(this.yaw) * ahead - Math.cos(this.yaw) * side) / size;
      input.mz = (Math.cos(this.yaw) * ahead + Math.sin(this.yaw) * side) / size;
      input.sprint = on('ShiftLeft', 'ShiftRight') || Math.hypot(this.stick.dx, this.stick.dy) > 0.95;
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
