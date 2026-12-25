/**
 * "I have read it." The pages about who you are stay until you say so, and the match until everybody has: a page tells the host that it is
 * `here` only then. Nothing new is sent for it. On this row stand all the people in the room in the order of their seats, each with their
 * own face, so it says nothing about who plays what.
 */
import './ready.css';
import type { Game, World } from '../sim/game';
import { noWait, rope, stillWaits, type Wait } from '../sim/ready';
import { facePicture } from '../screens';
import { pages } from './pages';

interface Match { readonly match: number; readonly me: number; readonly world: World; readonly watching?: boolean }

const KEPT = 'read';
const who = (world: World, me: number) => `${world.players[me].role} ${world.killerLook}`;
const kept = () => { try { return sessionStorage.getItem(KEPT); } catch { return null; } };

export class Ready {
  /** The pages are up. No key moves anybody. */
  open = false;
  /** I have read them, and wait for the others. */
  pressed = false;
  /** The match has begun, whether I was ready or not. */
  over = () => {};
  /** Just pressed: the moment for what a browser allows only after a key or a tap. */
  go = () => {};
  /** Another host had to guess who is who, and I am somebody else now. */
  turned = () => {};
  private match = 0;
  private as = '';
  private wait: Wait = noWait();
  private at = 0;
  private drawn = '';
  private row = Object.assign(document.createElement('div'), { id: 'ready' });
  private rope = Object.assign(document.createElement('b'), { hidden: true });

  /**
   * True when there is something to read. Whoever comes into a match that already waits is let in as ready, and whoever opens the page anew
   * has read it: both go straight in.
   */
  begin(next: Match, test: boolean): boolean {
    const { world, me, match } = next;
    // The host changed while the island was being built here.
    if (this.open && this.match === match && world.phase === 'reveal') return true;
    this.close();
    const again = kept() === String(match);
    if (test || next.watching || world.phase !== 'reveal' || world.lesson || world.duel || !world.players[me] || world.players[me].here || again) return false;
    try { sessionStorage.setItem(KEPT, String(match)); } catch { /* A private window. */ }
    Object.assign(this, { open: true, pressed: false, match, wait: noWait(), at: performance.now(), drawn: '', as: who(world, me) });
    pages.open(world, me, this.press);
    return true;
  }

  /** I run the match from now on: the time that everybody has waited so far counts. */
  hand({ match, game }: { match: number; game: Pick<Game, 'waited'> }): void {
    if (this.open && match === this.match) game.waited(this.wait);
  }

  press = (): void => {
    if (!this.open || this.pressed) return;
    this.pressed = true;
    pages.sent();
    this.go();
  };

  /** What this page tells the host. `seen`: the island stands and the page is looked at. */
  here(loaded: boolean, seen: boolean): boolean {
    return loaded && (this.open ? this.pressed : seen);
  }

  /** Every picture, also while the island is being built. `still`: everybody waits for somebody who is away, and no time passes. */
  update(world: World, me: number, still = false): void {
    if (!this.open) return;
    const now = performance.now();
    if (!still) stillWaits(this.wait, world.players, (now - this.at) / 1000);
    this.at = now;
    if (world.phase !== 'reveal') {
      this.close();
      return this.over();
    }
    if (this.as !== who(world, me)) {
      this.as = who(world, me);
      this.turned();
      pages.open(world, me, this.press);
      if (this.pressed) pages.sent();
    }
    this.draw(world, me);
  }

  private draw(world: World, me: number): void {
    const place = document.querySelector('[data-ready]') ?? document.getElementById('card')!;
    if (this.row.parentElement !== place) place.append(this.row);
    // My own tick comes at once, not when the host says so.
    const people = world.players.map((p, i) => ({ name: p.name, look: p.look, bot: p.bot, in: p.here || (i === me && this.pressed), me: i === me })).filter((p) => p.me || !p.bot);
    const list = people.length > 1 ? people : [];
    const now = JSON.stringify(list);
    if (now !== this.drawn) {
      this.drawn = now;
      this.row.replaceChildren(...list.map((p) => {
        const one = document.createElement('i');
        one.className = p.in ? 'in' : '';
        one.setAttribute('role', 'img');
        one.setAttribute('aria-label', p.in ? `${p.name}, ready` : p.name);
        one.append(facePicture(p.look));
        return one;
      }), this.rope);
    }
    const left = list.length ? rope(this.wait) : undefined;
    this.rope.hidden = left === undefined;
    if (left !== undefined) this.rope.style.transform = `scaleX(${left.toFixed(3)})`;
  }

  /** Into the match, or back to the menu. */
  close(): void {
    if (!this.open) return;
    this.open = this.pressed = false;
    this.row.remove();
    pages.close();
  }
}
export const ready = new Ready();
