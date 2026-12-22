/** The way back into a match one left: the button on the menu, for as long as that match runs. */
import { Lobby, type Member } from './net/lobby';
import { claimKey, isHost, keptMatch, lastRoom } from './net/keep';

export class Comeback {
  private ear?: Lobby;
  private turn = 0;
  private code = '';

  /** `button`: what brings one back. `other`: the big button it takes the first place from. */
  constructor(private button: HTMLElement, private other: HTMLElement, private who: () => Member, private enter: (code: string) => void) {
    button.onclick = () => this.enter(this.code);
  }

  /** On the menu: is there still a match to go back to? It asks the host, and listens until it is over. */
  async listen(): Promise<void> {
    this.stop();
    const { turn } = this;
    const code = lastRoom();
    if (!code) return;
    const key = await claimKey(code);
    if (turn !== this.turn) return;
    this.code = code;
    if (isHost(code, key)) return this.show(!!keptMatch(code, key));
    this.ear = new Lobby(code, false, this.who(), {
      members: (_list, playing) => this.show(playing),
      start: () => undefined,
      closed: () => this.show(false),
    }, undefined, key, undefined, true);
  }

  stop(): void {
    this.turn++;
    this.ear?.close();
    this.ear = undefined;
    this.show(false);
  }

  private show(on: boolean): void {
    this.button.hidden = !on;
    this.other.classList.toggle('main', !on);
  }
}
