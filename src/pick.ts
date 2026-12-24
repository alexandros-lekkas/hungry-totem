/** In the room the host may say who will be the killer. One press after the other goes through everybody and back to the dice, a tap on the ring of a name goes straight there. Only this screen knows. */
import { COMPUTER, type Lobby } from './net/lobby';
import { icon } from './ui';

const $ = (id: string) => document.getElementById(id)!;

/** Whoever comes after this one. Without a computer player (`bots`) it is only people, and at the end the dice again. */
export function after(now: number | undefined, people: number, bots: boolean): number | undefined {
  if (now === COMPUTER) return undefined;
  const next = now === undefined ? 0 : now + 1;
  return next < people ? next : bots ? COMPUTER : undefined;
}

export class Picking {
  private button = $('pick') as HTMLButtonElement;

  constructor(private room: () => Lobby | undefined) {
    this.button.onclick = () => {
      const lobby = room();
      if (lobby) this.set(after(lobby.picked, lobby.who.length, lobby.fits(COMPUTER)));
    };
    $('members').addEventListener('click', (e) => {
      const on = e.target as HTMLElement;
      // The microphone on a name has work of its own.
      const row = on.closest('.hush') ? null : on.closest('li');
      if (row) this.turn([...$('members').children].indexOf(row));
    });
    // On your own name the rest is for writing.
    $('self').addEventListener('click', (e) => {
      const lobby = room();
      if (!lobby?.hosting || !(e.target as HTMLElement).closest('.been')) return;
      e.preventDefault();
      this.turn(lobby.me);
    });
    $('bots').addEventListener('click', () => this.turn(COMPUTER));
  }

  /** The same one again: nobody. */
  private turn(who: number): void {
    this.set(this.room()?.picked === who ? undefined : who);
  }

  private set(who?: number): void {
    this.room()?.pick(who);
    this.show();
  }

  /** Puts the mask into the ring it belongs to. For whoever does not host there is nothing. */
  show(): void {
    const lobby = this.room();
    const mine = !!lobby?.hosting;
    const who = mine ? lobby.picked : undefined;
    this.button.hidden = !mine;
    $('lobby').classList.toggle('choosing', mine);
    this.button.innerHTML = icon(who === undefined ? 'dice' : 'mask');
    this.button.ariaLabel = `Killer: ${who === undefined ? 'surprise' : who === COMPUTER ? 'computer player' : lobby!.who[who].name}`;
    document.querySelectorAll('#menu .culprit').forEach((old) => {
      old.querySelector('svg')?.remove();
      old.classList.remove('culprit');
      if (!old.classList.length) old.remove();
    });
    if (who === undefined) return;
    const name = who === lobby!.me ? $('self') : $('members').children[who];
    // The ring that hangs there already (screens.ts).
    const on = who === COMPUTER ? $('bots').appendChild(document.createElement('i')) : name?.querySelector('.been');
    on?.classList.add('culprit');
    on?.insertAdjacentHTML('beforeend', icon('mask'));
  }
}
