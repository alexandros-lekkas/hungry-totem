/**
 * How the totem's bargain looks (sim/weight.ts). On your own screen: its offer as two pictures, and what you owe it.
 * On anybody: the mark, green in the eyes, then on wet hands, then a flare. It is drawn from `mark` alone, which loyal
 * people get as well, so nothing here can tell more than it.
 */
import { hide, mark } from '../still';
import * as THREE from 'three';
import './weight.css';
import { ownSkin } from './skin';
import { uncut } from './sky';
import { face, pic as icon } from '../hud-icons';
import { IN_BOAT, isPart, type Player, type World } from '../sim/game';
import { capOf, type Deed } from '../settings';
import { icon as button } from '../ui';
import { dist } from '../sim/island';
import { asSeen } from '../sim/gimmick';
import { victim } from '../sim/offer';
import { DEAF, Deal, FLARE, OFFER_TIME, foeOf, isAsked, listener } from '../sim/weight';

// --- The mark -----------------------------------------------------------------------------------------------

const GREEN = [0.45, 1.1, 1.7].map((power) => new THREE.MeshStandardMaterial({ color: '#7fae6d', emissive: '#4dff62', emissiveIntensity: power, roughness: 0.35 }));

/** Eyes, and what the skin's shader needs: where the hands are at rest, and how green they are. */
export class Mark {
  /** Their own skin while the hands are green: bodies of one look share theirs, and nobody may wear another's mark. */
  skin?: THREE.MeshStandardMaterial;
  /** x, y, z of the left hand at rest, and 0 to 1. The right one mirrors it. */
  private readonly wet: THREE.Vector4;
  private plain?: THREE.Material;
  private light?: THREE.Sprite;

  constructor(private root: THREE.Object3D, private eyes: THREE.Object3D, private shared: THREE.MeshStandardMaterial, hand: THREE.Vector3) {
    this.wet = new THREE.Vector4(Math.abs(hand.x), hand.y, hand.z, 0);
  }

  update(p: Player, dt: number, time: number): void {
    const mark = p.status === 'ghost' ? 0 : p.mark || 0;
    const flare = mark === FLARE;
    this.wet.w += ((mark > 1 ? 1 : 0) - this.wet.w) * (1 - Math.exp(-2.5 * dt));
    if (this.wet.w < 0.004) this.wet.w = 0;
    if (this.wet.w > 0) {
      this.skin ??= ownSkin(this.shared);
      (this.skin.userData.wet as { value: THREE.Vector4 }).value.copy(this.wet);
    } else if (this.skin) {
      this.skin.dispose();
      this.skin = undefined;
    }
    const ball = this.eyes.children[0] as THREE.Mesh | undefined;
    if (ball) {
      this.plain ??= ball.material as THREE.Material;
      ball.material = mark ? GREEN[Math.min(mark, 3) - 1] : this.plain;
    }
    if (flare && !this.light) {
      this.light = new THREE.Sprite(uncut(new THREE.SpriteMaterial({ map: halo(), color: '#4dff62', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 0.8));
      this.light.name = 'flare';
      this.root.add(this.light);
    }
    if (!this.light) return;
    this.light.visible = flare;
    this.light.position.set(0, 1.35, 0);
    this.light.scale.setScalar(2.5 + 0.2 * Math.sin(time * 7));
    this.light.material.opacity = 0.42 + 0.14 * Math.sin(time * 11) * Math.sin(time * 3.1);
  }

  dispose(): void {
    this.light?.material.dispose();
    this.skin?.dispose();
  }
}

let glow: THREE.Texture | undefined;
function halo(): THREE.Texture {
  if (glow) return glow;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff');
  r.addColorStop(0.35, '#777');
  r.addColorStop(1, '#000');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return (glow = new THREE.CanvasTexture(c));
}

// --- Your own screen --------------------------------------------------------------------------------------------

/** How long a traitor who has paid is reminded of the rest, in seconds. */
const REMIND = 6;

export class Bargain {
  private box = document.createElement('div');
  private cache = '';
  /** Until when the paid one is told to keep them here, and how many parts were in the boat then. */
  private told = { until: 0, parts: -1 };

  constructor(private touch: boolean, press: (key: string) => void) {
    this.box.id = 'bargain';
    this.box.innerHTML = '<div class="edge"></div><div class="offer" hidden></div><div class="owes" hidden></div>';
    document.getElementById('hud')!.append(this.box);
    this.box.addEventListener('pointerdown', (e) => {
      const key = (e.target as Element).closest?.<HTMLElement>('[data-key]')?.dataset.key;
      if (key) press(key);
    });
  }

  update(world: World, me: number): void {
    const p = world.players[me];
    const [edge, offer, owes] = this.box.children as unknown as HTMLElement[];
    const playing = !!p && world.phase === 'play' && (!world.lesson || (world.lesson as { chapter?: string }).chapter === 'deal');
    hide(this.box, !playing);
    if (!playing) return;
    // The role may change in the middle of a match now.
    const hud = document.getElementById('hud')!;
    if (hud.dataset.role !== p.role) hud.dataset.role = p.role;
    const asked = isAsked(p.deal);
    mark(edge, 'mark', asked ? 'asked' : p.mark === FLARE ? 'flare' : p.mark > 1 ? 'wet' : '');
    hide(offer, !asked);
    if (asked) {
      // It burns down instead of counting.
      offer.style.setProperty('--left', String(p.dealTime / OFFER_TIME));
      offer.classList.toggle('deaf', p.dealTime > OFFER_TIME - DEAF);
    }
    // Paid is not free: the boat has to stay, or the totem takes the seat.
    const debt = p.role === 'traitor' && !p.caught && (p.deal === Deal.tell || p.deal === Deal.steal || p.deal === Deal.paid);
    const foe = world.players[foeOf(p.deal)];
    const friend = foe ?? (p.deal === Deal.tell ? victim(asSeen(world, me).ears, p) : asked ? world.players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up').sort((a, b) => dist(a, p) - dist(b, p))[0] : undefined);
    const ear = listener(world.players, p);
    // Once paid it is only a reminder: for a moment, and again whenever the boat comes closer to leaving.
    const fitted = world.items.filter((i) => isPart(i) && i.holder === IN_BOAT).length;
    if (p.deal !== Deal.paid) this.told.parts = -1;
    else {
      if (fitted > this.told.parts) this.told.until = world.time + REMIND;
      this.told.parts = fitted;
    }
    hide(owes, !ear && (!debt || (p.deal === Deal.paid && world.time > this.told.until)));
    const pic = (name: string) => `<i>${icon(name)}</i>`;
    const hunt = `${pic(face(world.killerLook))}${icon('next')}${pic(friend ? face(friend.look) : 'people')}`;
    const key = (k: Deed) => (this.touch ? '' : `<kbd>${capOf(k, button)}</kbd>`);
    // The one that F would take.
    const part = world.items.find((i) => isPart(i) && i.holder === IN_BOAT)?.kind ?? 'fuel can';
    const what = asked ? `${p.deal}/${friend?.id}` : `${p.deal}/${friend?.id}/${friend?.look}/${ear?.id}/${part}`;
    if (what === this.cache) return;
    this.cache = what;
    if (asked) {
      const [yes, no, big, calm] = p.deal === Deal.left ? ['Stop the boat', 'Let them go', `${pic('boat')}${icon('lock')}`, pic('boat')] : foe ? ['Get even', 'Forgive', hunt, pic(face(foe.look))] : ['Sell a friend', 'Stay loyal', hunt, pic('people')];
      offer.innerHTML = `<button data-key="KeyF" class="yes">${key('KeyF')}<div>${big}</div><span>${yes}</span><em><b>+</b>${icon('heart')}<b>+</b>${icon('unseen')}</em><s>${pic('boat')}</s></button>`
        + `<button data-key="KeyE" class="no">${key('KeyE')}<div>${calm}</div><span>${no}</span><em><b>+</b>${icon('heart')}</em></button>`;
    }
    owes.innerHTML = ear ? `${key('KeyE')}${pic(face(ear.look))}<span>Confess</span><em>${icon('no heart')}</em>`
      : debt ? (p.deal === Deal.paid ? `${pic('people')}<span>Keep them here</span>`
        : p.deal === Deal.tell ? `${pic(friend ? face(friend.look) : 'people')}<span>${friend ? 'Tell the killer' : 'Find a friend'}</span>` : `<i class="out">${icon('boat')}${icon(part)}</i><span>Steal from boat</span>`) : '';
  }
}
