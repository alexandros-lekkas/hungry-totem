/** What one sees of people who are away: who everybody waits for, a small sign over bodies nobody is in, and the way back. */
import { hide } from './still';
import './away.css';
import type { Lobby } from './net/lobby';
import type { Session } from './net/session';
import { asSeen } from './sim/gimmick';
import { clearLine } from './sim/island';

const GLASS = '<svg viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><path d="M13 6h22M13 42h22M15 7c0 9 7 11 9 17-2 6-9 8-9 17M33 7c0 9-7 11-9 17 2 6 9 8 9 17"/><path d="M19 38h10" /></g></svg>';
/** Seen from this far, in metres. */
const FAR = 30;
/** A line that hiccups is nobody's business. */
const PATIENCE = 0.7;

type Eye = (x: number, y: number, z: number) => { x: number; y: number; behind: boolean };

export class Away {
  private sign = document.createElement('div');
  private heads = document.createElement('div');
  private since = 0;
  private words = '';

  constructor(private see: Eye) {
    this.sign.id = 'awaited';
    this.sign.setAttribute('role', 'status');
    this.sign.hidden = true;
    this.heads.id = 'gone';
    document.body.append(this.heads, this.sign);
  }

  /** Every picture. `session` only while a match is on screen. */
  update(lobby: Lobby | undefined, session: Session | undefined, time: number): void {
    const who = (session && lobby?.awaited) || '';
    if (!who) this.since = time;
    const show = !!who && time - this.since > PATIENCE;
    if (show && who !== this.words) {
      this.sign.innerHTML = GLASS;
      this.sign.append(`Waiting for ${(this.words = who)}`);
    }
    hide(this.sign, !show);
    const away = (session && lobby?.away) || [];
    while (this.heads.children.length > away.length) this.heads.lastChild!.remove();
    if (!session) return;
    // A killer in disguise, or gone from sight, is given away by no sign.
    const { players } = asSeen(session.world, session.me).ears;
    const me = players[session.me];
    away.forEach((seat, i) => {
      const head = (this.heads.children[i] ?? this.heads.appendChild(Object.assign(document.createElement('i'), { innerHTML: GLASS }))) as HTMLElement;
      const p = players[seat];
      const far = p ? Math.hypot(p.x - me.x, p.z - me.z) : FAR;
      const at = p && this.see(p.x, p.y + (p.role === 'killer' ? 3.1 : p.status === 'down' ? 1 : 2.35), p.z);
      // Where somebody hides is not given away, nor who haunts the place.
      const seen = !!at && !at.behind && seat !== session.me && far < FAR && p.hiding < 0 && clearLine(me, p) && (p.status === 'up' || p.status === 'down');
      hide(head, !seen);
      if (seen) head.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%) scale(${Math.max(0.6, 1.1 - far / 40)})`;
    });
  }
}
