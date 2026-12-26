/** The way into the reel for the rest of the game. While playing there is only the tape. Everything else is fetched after the match. */
import type { Sound } from '../audio';
import type { View } from '../render/view';
import { icon } from '../ui';
import type { Reel } from './reel';
import { failed } from './spared';
import { Tape } from './tape';

export class Door {
  readonly tape = new Tape();
  reel?: Reel;
  /** What friends said, for films. The voice chat gives it, of those who said yes. */
  voices?: Reel['voices'];
  /** Whether somebody said yes: their name may stand in a film too. */
  agrees: (seat: number) => boolean = () => false;
  private turn = 0;
  private code?: Promise<typeof import('./reel') | undefined>;
  private knob = Object.assign(document.createElement('button'), { className: 'btn', id: 'replay', hidden: true });

  constructor(private view: View, private sound: Sound, beside: HTMLElement) {
    this.knob.innerHTML = `${icon('play')}<span>Best moments</span>`;
    this.knob.title = this.knob.ariaLabel = 'Best moments';
    this.knob.onclick = () => void this.reel?.play().catch((e) => failed('best moments', e));
    beside.before(this.knob);
    // Long before it is needed: after a release the server may not have the files of this page any more.
    setTimeout(() => void this.fetch(), 8000);
  }

  /** Without it a match ends as always, only without its best moments. The next match asks again. */
  private fetch() {
    return (this.code ??= import('./reel').catch(() => (this.code = undefined)));
  }

  /** What plays a scene. */
  async projector(): Promise<Reel | undefined> {
    const code = await this.fetch();
    return code && (this.reel ??= Object.assign(new code.Reel(this.view, this.sound, this.tape), { voices: this.voices, may: (seat: number) => seat === this.tape.me || this.agrees(seat) }));
  }

  /** The match is over: see what there is to show. The last seconds are still being told. */
  async offer(wait = 4600): Promise<void> {
    const turn = ++this.turn;
    this.knob.hidden = true;
    const [code] = await Promise.all([this.fetch(), new Promise((done) => setTimeout(done, wait))]);
    if (turn !== this.turn || !code) return;
    const some = await this.look();
    if (turn !== this.turn) return;
    this.knob.hidden = !some;
    if (some) this.reel?.offered();
  }
  /** What there is to show in this match, looked for once. */
  private looked?: Promise<boolean>;
  private look(): Promise<boolean> {
    return (this.looked ??= this.projector().then((reel) => reel?.find() ?? false).catch((e) => { failed('best moments', e); return false; }));
  }
  /** The show has cut its own scenes and goes on by itself: looked for now, the best moments are there with the results. */
  async ahead(alive: () => boolean): Promise<void> {
    for (let n = 0; n < 30 && !this.tape.whole; n++) await new Promise((done) => setTimeout(done, 200));
    if (alive()) await this.look();
  }

  /** True while the reel has the screen. */
  step(now: number): boolean {
    return !!this.reel?.step(now);
  }

  close(): void {
    this.turn++;
    this.knob.hidden = true;
    this.looked = undefined;
    this.reel?.forget();
  }
}
