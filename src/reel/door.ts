/** The way into the reel for the rest of the game. While playing there is only the tape. Everything else is fetched after the match. */
import type { Sound } from '../audio';
import type { View } from '../render/view';
import { icon } from '../ui';
import type { Reel } from './reel';
import { Tape } from './tape';

export class Door {
  readonly tape = new Tape();
  reel?: Reel;
  private turn = 0;
  private knob = Object.assign(document.createElement('button'), { className: 'btn', id: 'replay', hidden: true });

  constructor(private view: View, private sound: Sound, beside: HTMLElement) {
    this.knob.innerHTML = icon('play') + 'Best moments';
    this.knob.onclick = () => void this.reel?.play();
    beside.before(this.knob);
  }

  /** The match is over: see what there is to show. The last seconds are still being told. */
  async offer(): Promise<void> {
    const turn = ++this.turn;
    this.knob.hidden = true;
    const [{ Reel }] = await Promise.all([import('./reel'), new Promise((done) => setTimeout(done, 4600))]);
    if (turn !== this.turn) return;
    this.reel ??= new Reel(this.view, this.sound, this.tape);
    const some = await this.reel.find();
    if (turn === this.turn) this.knob.hidden = !some;
  }

  /** True while the reel has the screen. */
  step(now: number): boolean {
    return !!this.reel?.step(now);
  }

  close(): void {
    this.turn++;
    this.knob.hidden = true;
    this.reel?.forget();
  }
}
