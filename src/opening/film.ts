import './film.css';
/**
 * The film of the island before a match: a few shots that say what the game is. It takes nobody's time: it runs while the others
 * still load and the killer is still held, and any key or tap ends it for whoever pressed it. Where the camera stands is in shots.ts.
 */
import { isPart, type Input, type World } from '../sim/game';
import type { View } from '../render/view';
import { PLAIN } from '../render/quality';
import { icon } from '../hud-icons';
import { Scout, type At, type Plant, type Shot } from './shots';

const $ = (id: string) => document.getElementById(id)!;
const SEEN = 'filmed';
/** With so many seconds left before he is let loose, everybody has their own eyes back. */
const SPARE = 4;
const smooth = (k: number) => k * k * (3 - 2 * k);
const mix = (a: At, b: At, k: number): At => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

export class Opening {
  on = false;
  private shots: Shot[] = [];
  private began = 0;
  private shown = -1;
  private box = $('film');
  /** What ended the film does nothing else: until then at least, and until it is let go. */
  private hush = 0;

  private playing = false;
  /** How far the match sees, in metres. The film sees further from over the sea. */
  private range = 0;
  constructor(private view: View) {}

  /** Finds the shots, while the loading picture still stands. */
  plan(plants: readonly Plant[]): void {
    // A film is never worth a match that does not begin.
    try {
      this.shots = new Scout(plants, PLAIN).all(!!localStorage.getItem(SEEN));
      // Weak machines only fly the last bit: from out at sea the whole island would have to be drawn at once.
      if (PLAIN) for (const s of this.shots) if (s.name === 'island') [s.from, s.to, s.air] = [[mix(...s.from, 0.72), s.from[1]], [mix(...s.to, 0.72), s.to[1]], 0.6];
    } catch (error) {
      this.shots = [];
      console.warn('no film', error);
    }
  }

  begin(): void {
    if (!this.shots.length) return;
    this.on = true;
    this.range = this.view.camera.far;
    this.began = 0;
    this.shown = -1;
    document.body.classList.remove('cut');
    document.body.classList.add('film');
    addEventListener('keydown', this.skip, true);
    addEventListener('pointerdown', this.skip, true);
  }

  private skip = (e: Event): void => {
    if (e instanceof KeyboardEvent && e.repeat) return;
    if (e instanceof KeyboardEvent && e.code === 'KeyV') e.stopImmediatePropagation();
    this.end(this.playing);
    this.hush = performance.now() + 250;
  };

  /** Between the hands and the match: while the film runs you stand still, and the press that ends it is not also a blow or a jump. */
  hold(input: Input): Input {
    if (!this.on && !this.hush) return input;
    const pressed = !!(input.jump || input.use || input.tapUse || input.feed || input.drop || input.lantern || input.act || input.gadget || input.emote || input.grab);
    // A gamepad sends no events of its own.
    if (this.on && (pressed || Math.hypot(input.mx, input.mz) > 0.5)) {
      this.end(this.playing);
      this.hush = performance.now() + 250;
    }
    if (!this.on && !pressed && performance.now() > this.hush) this.hush = 0;
    const calm = { ...input, jump: false, use: false, tapUse: false, feed: false, drop: false, lantern: false, act: false, gadget: false, emote: 0, grab: false };
    return this.on ? { ...calm, mx: 0, mz: 0, sprint: false } : calm;
  }

  /** `cut`: the match runs already, so the card does not come back for a last moment. */
  end(cut = false): void {
    document.body.classList.toggle('cut', cut);
    if (!this.on) return;
    this.on = false;
    this.shots = [];
    this.view.still = undefined;
    this.view.camera.far = this.range;
    this.view.camera.updateProjectionMatrix();
    localStorage.setItem(SEEN, '1');
    document.body.classList.remove('film');
    this.box.className = '';
    removeEventListener('keydown', this.skip, true);
    removeEventListener('pointerdown', this.skip, true);
  }

  /** `now` in seconds. Before every picture. */
  step(now: number, world: World, me: number): void {
    if (!this.on) return;
    this.playing = world.phase === 'play';
    this.began ||= now;
    let t = now - this.began, i = 0;
    while (i < this.shots.length && t >= this.shots[i].sec) t -= this.shots[i++].sec;
    const s = this.shots[i];
    if (!s || world.phase === 'over' || (world.phase === 'play' && world.killerWait < SPARE) || world.players[me].hp < 3) return this.end(this.playing);
    if (i !== this.shown) {
      this.shown = i;
      const [parts, line] = this.box.children;
      line.textContent = s.line;
      // Under the boat what it lacks, hollow as in the corner; then what to look for, never where.
      const kinds = [...new Set(world.items.filter(isPart).map((p) => p.kind))];
      parts.innerHTML = !s.line || (s.name !== 'boat' && s.name !== 'island') ? '' : kinds.map((kind) => icon(s.name === 'boat' ? `no ${kind}` : kind)).join('');
      this.box.className = i % 2 ? 'one' : 'two';
    }
    const k = t / s.sec, wide = this.view.camera.aspect;
    // Upright there is less room at the sides: a wider lens, as far as it still looks straight.
    const fov = wide > 1.2 ? s.fov : s.tall;
    // A shot sets off and arrives gently, but never stands still.
    const at = 0.5 * k + 0.5 * smooth(k);
    const to = mix(...s.to, at), back = wide > 1.2 ? 1 : s.back ?? 1;
    this.view.still = {
      from: mix(to, mix(...s.from, at), back), to, fov, film: s.light, air: s.air, far: s.name === 'island' && !PLAIN, idol: s.idol,
      // They open, look, blink once and are gone.
      eyes: s.eyes && { at: s.eyes, open: Math.min(1, Math.max(0, (t - 0.3) * 5)) * (Math.abs(t - 1.05) < 0.08 ? 0.05 : 1) * Math.min(1, Math.max(0, (s.sec - 0.08 - t) * 12)) },
    };
  }
}
