/**
 * The files of the best moments, made quietly: their sound while the results are read, their pictures while the moment is on
 * the screen. Nothing on the screen waits for it, and nothing is shown a second time.
 */
import type { Sound } from '../audio';
import type { Role } from '../sim/game';
import { quality } from '../render/quality';
import { breathe } from '../render/warm';
import { CARD, Clip, Toll, listen, sized, tuned, way, type Cut, type Tune } from './clip';
import type { Heard } from './mp4';
import { Piece, type Look } from './cut';
import type { Clips } from './reel';
import { endCard } from './signs';
import { failed } from './spared';
import { mixed, type Place } from './talk';

/** What it needs of the screen. */
export interface Stage {
  screen: HTMLCanvasElement;
  sound: Sound;
  roles(): Role[];
  /** What friends say in it. */
  said?(piece: Piece): Place[];
  /** Work in small pieces, and none of it once the match is forgotten. */
  slices(): () => Promise<void>;
  /** The picture stays as it is, whatever is drawn behind it. */
  hold(piece: Piece): void;
  /** Seconds into the moment on the screen. */
  at(): number;
  begin(piece: Piece): void;
  /** Draws the held moment at `u`, without a sound. */
  draw(piece: Piece, u: number, dt: number): Look;
  /** The names as friends may see them. */
  signs(pen: CanvasRenderingContext2D, piece: Piece, u: number, look: Look): void;
}

const STEP = 1 / 30;
/** Coarser than this a film would only stutter. */
const COARSE = 1 / 14;
const FEW = 4;
/** An encoder that failed so often is not asked again: the picture comes at once. */
const ENOUGH = 2;
/** Whoever touched Share waits no longer for the rest to be drawn, ms, and it should be there well before. The picture comes instead (reel.ts). */
const WORTH = 1500;
const SOON = 1200;
const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

export class Quiet implements Clips {
  /** The rest of a moment is being drawn: the screen stands still. */
  busy = false;
  private heard = new Map<Piece, Promise<Tune | undefined>>();
  /** The same with voices. */
  private loud = new Map<Piece, Promise<Heard | undefined>>();
  private loudly = new Map<Piece, Heard>();
  private files = new Map<Piece, Promise<Cut | undefined>>();
  private done = new Map<Piece, Cut>();
  /** The one that is being taken, and those that only need their end. */
  private clip?: { of: Piece; clip: Clip; away: number };
  private ending = new Map<Piece, Clip>();
  /** How this browser writes a film of this shape. */
  private how?: { shape: string; way?: VideoEncoderConfig };
  private bad = 0;
  private toll = new Toll();
  /** The moment for which none is made while somebody watches, because the screen felt it. Share draws it. */
  private spared?: Piece;
  /** It was the film that slowed the screen: no more of them in this match. */
  private stopped = false;
  private on?: Piece;
  /** For the log: how its sound is written, and why there was no film. */
  private sounds = 'none';
  private why = 'late';

  /** Counts how often somebody left the film, and the matches: whatever waited meanwhile sees that it is no longer wanted. */
  private turn = 0;
  private match = 0;
  /** Counts how often the page was away. A locked phone may take the encoder with it, which says nothing against the encoder. */
  private away = 0;

  constructor(private stage: Stage) {
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.away++; });
  }

  /** The sound of each, one after the other. */
  async hear(pieces: Piece[]): Promise<void> {
    this.shape();
    const { match } = this;
    for (const piece of pieces) {
      if (match !== this.match) return;
      await this.sound(piece);
    }
  }

  want(piece: Piece): void {
    if (this.clip && this.clip.of !== piece) this.drop();
    this.shape();
    void this.sound(piece);
    void this.speech(piece);
  }
  /** With `voices`, if they are there: a file says no more than the button did (reel.ts). */
  ready(piece: Piece, voices = false): File | undefined {
    return this.done.get(piece)?.(voices ? this.loudly.get(piece) : undefined);
  }
  /** A film of it with voices could be given now, or after it was played once more for that, as on a slow machine. */
  speaks(piece: Piece): boolean {
    return this.loudly.has(piece) && (this.done.has(piece) || !!this.how?.way);
  }
  async soon(piece: Piece, voices = false): Promise<File | undefined> {
    if (!this.files.has(piece)) await this.rest(piece);
    const ending = this.ending.get(piece);
    if (ending) ending.hurry = true;
    const file = this.files.get(piece);
    const cut = await file;
    // Meanwhile somebody took their yes back, and with it whatever has their name or their voice in it.
    return this.files.get(piece) === file ? cut?.(voices ? this.loudly.get(piece) : undefined) : undefined;
  }
  /** Its pictures are all there: only the file has to be written. */
  coming(piece: Piece): boolean { return this.files.has(piece); }
  /** It is played once more for its film, so nothing is spared this time. False where this browser makes none. */
  afresh(piece: Piece): boolean {
    this.leave();
    if (!this.shape()) return false;
    this.forced = piece;
    return true;
  }
  private forced?: Piece;
  /** Nobody looks at the film any more. Nothing is drawn after this, and what has been seen to its end is still finished. */
  leave(): void {
    this.turn++;
    this.busy = false;
    this.forced = undefined;
    this.drop();
  }
  /** Somebody took their yes back: every file goes, for their name may stand in it, and so does every sound with a voice. */
  anew(): void {
    this.drop();
    for (const clip of this.ending.values()) clip.drop();
    for (const all of [this.ending, this.files, this.done, this.loud, this.loudly]) all.clear();
  }
  /** The match is forgotten. */
  stop(): void {
    this.leave();
    this.match++;
    this.anew();
    this.heard.clear();
    this.toll = new Toll();
    this.bad = 0;
    this.how = undefined;
    this.stopped = false;
    this.spared = this.on = undefined;
  }

  /** For the log: nothing of what is in it. */
  get told(): Record<string, unknown> {
    return { sound: this.sounds, chip: this.how?.way?.hardwareAcceleration === 'prefer-hardware', stopped: this.stopped, why: this.why };
  }

  /** A picture of the moment is on the screen, `u` seconds into it. */
  seen(piece: Piece, u: number, look: Look): void {
    if (this.files.has(piece)) return;
    const how = this.shape();
    if (!how) return this.drop();
    if (!this.busy && this.forced !== piece) {
      if (this.on !== piece) this.toll.fresh();
      this.on = piece;
      this.toll.note(!!this.clip, performance.now());
      const { high, known } = this.toll;
      this.stopped ||= high && known;
      if (this.stopped || this.spared === piece) return;
      if (high) {
        this.spared = piece;
        return this.drop();
      }
    }
    // From its beginning or not at all.
    if (!this.clip && u < 0.25) try { this.clip = { of: piece, clip: new Clip(how), away: this.away }; } catch (e) { return this.broke('a film', e, this.away); }
    if (this.clip?.of !== piece) return;
    if (!this.clip.clip.wants(u)) return;
    const { clip } = this.clip;
    clip.pen.drawImage(this.stage.screen, 0, 0, clip.canvas.width, clip.canvas.height);
    this.stage.signs(clip.pen, piece, u, look);
    clip.take(u);
  }
  /** It was on the screen to its end. */
  over(piece: Piece): void {
    if (this.clip?.of !== piece) return;
    const { clip, away } = this.clip;
    this.forced = undefined;
    // The encoder came after too few of them, so it would only stutter. Share draws it.
    if (clip.taken < piece.long * 9) return this.drop();
    this.clip = undefined;
    this.ending.set(piece, clip);
    const file = this.sound(piece).then(async (tune) => {
      const cut = await clip.end(piece.long, endCard, frame);
      return (heard = tune?.heard) => cut(heard);
    }).then((f) => {
      if (this.files.get(piece) === file) this.done.set(piece, f);
      return f;
    }).catch((e) => {
      // Stopped, because the next match begins.
      if (this.files.get(piece) !== file) return undefined;
      this.files.delete(piece);
      this.broke('the file of a moment', e, away);
      return undefined;
    }).finally(() => { if (this.ending.get(piece) === clip) this.ending.delete(piece); });
    this.files.set(piece, file);
  }

  /** `away`: how often the page had been away when this film was begun. */
  private broke(what: string, e: unknown, away: number): void {
    failed(what, e);
    this.why = 'broken';
    if (away !== this.away || document.hidden) return;
    if (++this.bad >= ENOUGH && this.how) this.how.way = undefined;
  }
  private drop(): void {
    this.clip?.clip.drop();
    this.clip = undefined;
  }

  /** Draws what of it has not been on the screen yet. */
  private async rest(piece: Piece): Promise<void> {
    const { stage } = this;
    const how = this.shape();
    this.why = how ? 'late' : this.bad ? 'broken' : 'no encoder';
    if (!how || this.busy) return;
    // It slowed the screen already: they get the picture at once.
    if (this.stopped) return void (this.why = 'slow');
    this.busy = true;
    const { turn } = this;
    const start = performance.now();
    try {
      stage.hold(piece);
      if (this.clip?.of !== piece) {
        this.drop();
        stage.begin(piece);
      }
      let step = STEP;
      let n = 0;
      // The first few are slow everywhere, so they say nothing about the others.
      let after = 0;
      for (let u = stage.at(); u < piece.long; u += step) {
        this.seen(piece, u, stage.draw(piece, u, step));
        const { clip } = this;
        if (clip?.of === piece && clip.clip.wrong) {
          this.broke('the rest of a moment', clip.clip.wrong, clip.away);
          return this.drop();
        }
        if (clip?.of !== piece || performance.now() - start > WORTH) return this.drop();
        clip.clip.hurry = true;
        await clip.clip.room();
        if (turn !== this.turn) return;
        await breathe();
        // Left meanwhile: one more picture would hold the camera of whatever comes next.
        if (turn !== this.turn) return;
        // As many pictures as there is time for on this machine.
        const gone = performance.now() - start;
        if (++n === FEW) after = gone;
        if (n < FEW * 2) continue;
        const each = (gone - after) / (n - FEW);
        if (gone > 500 && gone + ((piece.long - u) / COARSE) * each > WORTH) {
          this.why = 'slow';
          return this.drop();
        }
        step = Math.min(COARSE, Math.max(STEP, ((piece.long - u) * each) / Math.max(1, SOON - gone)));
      }
      this.over(piece);
    } catch (e) {
      failed('the rest of a moment', e);
      if (turn === this.turn) this.drop();
    } finally { if (turn === this.turn) this.busy = false; }
  }

  /** How to write a film in the shape of the screen, once that is known. */
  private shape(): VideoEncoderConfig | undefined {
    const { width, height } = this.stage.screen;
    const size = sized(width, height, quality.now.pixels < 1 ? 540 : 720);
    const shape = size.join();
    if (this.how?.shape === shape) return this.how.way;
    const how: { shape: string; way?: VideoEncoderConfig } = (this.how = { shape });
    if (this.bad >= ENOUGH) return undefined;
    void way(size).then((w) => { how.way = w; }, () => undefined);
    return undefined;
  }

  /** Its sound with the voices in it. */
  private speech(piece: Piece): Promise<Heard | undefined> {
    let loud = this.loud.get(piece);
    if (!loud) {
      const said = this.stage.said?.(piece) ?? [];
      if (!said.length) return Promise.resolve(undefined);
      loud = this.sound(piece).then(async (tune) => tune?.plain && tuned(await mixed(tune.plain, said))).catch((e) => void failed('the voices of a moment', e));
      this.loud.set(piece, loud);
      void loud.then((h) => { if (h && this.loud.get(piece) === loud) this.loudly.set(piece, h); });
    }
    return loud;
  }
  private sound(piece: Piece): Promise<Tune | undefined> {
    let heard = this.heard.get(piece);
    if (!heard) {
      const pause = this.stage.slices();
      heard = listen(this.stage.sound, piece.long, async (sound, tick) => {
        // One of its own, because the other may be on the screen.
        const twin = new Piece(piece.moment, piece.shots, this.stage.roles());
        twin.rewind();
        for (let u = 0; u < piece.long + CARD; u += STEP) {
          for (const e of twin.set(twin.time(u))) sound.hear(e);
          sound.tick(STEP, twin.world, piece.moment.who[0]);
          await tick(u + STEP);
          await pause();
        }
      })
        // As it is, it takes 0.4 MB a second.
        .then((tune) => tune && (this.stage.said?.(piece).length ? tune : { heard: tune.heard }))
        .catch((e) => void failed('the sound of a moment', e));
      void heard.then((h) => { this.sounds = h?.heard.codec ?? 'none'; });
      this.heard.set(piece, heard);
    }
    return heard;
  }
}
