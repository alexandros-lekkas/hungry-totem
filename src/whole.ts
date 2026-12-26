/**
 * The whole screen, without the browser's bars. Android can do it at once. An iPhone only does it for a page opened from the home
 * screen (WebKit bug 206854), so there a small guide shows the two steps. An iPad could do it at once too, but then takes quick
 * touches at different heights for typing on a false keyboard: it stops the whole page and asks whether to leave (WebKit,
 * FullscreenTouchSecheuristic.cpp). A match does not survive that, and a page from the home screen is not watched. The round button stays in the menu until
 * the bars are gone. The bigger sign stays until it is put away, and comes back once.
 */
import './whole.css';
import { HOME, leaveNote } from './carry';
import { icon } from './ui';

/** `full`: the browser can do it. `safari`, `chrome`: only by the home screen, the way these two do it on an iPhone. */
export type Way = 'none' | 'full' | 'safari' | 'chrome';
export interface Device {
  ua: string;
  /** Fingers, no mouse. */
  touch: boolean;
  /** Opened from the home screen already. */
  app: boolean;
  /** The browser lets a page fill the screen. */
  can: boolean;
}
const IPHONE = /iPhone|iPod/;
/** An iPad says it is a Mac, but no Mac is played with fingers. */
const IPAD = /iPad|Macintosh/;
/** Browsers inside other apps. They cannot add anything, and most say so by leaving "Safari" or "Version" out. */
const INSIDE = /FBA[NV]|Instagram|Slack|Line\/|Twitter|Snapchat|LinkedIn|Pinterest|TikTok|musical_ly|BytedanceWebview|WhatsApp|Telegram|Discord|MicroMessenger|; wv\)/;

export function wayOf({ ua, touch, app, can }: Device): Way {
  if (!touch || app || INSIDE.test(ua)) return 'none';
  if (!IPHONE.test(ua) && !IPAD.test(ua)) return can ? 'full' : 'none';
  if (/CriOS\//.test(ua)) return 'chrome';
  return /Version\/\d.*Safari\//.test(ua) && !/(FxiOS|EdgiOS|OPiOS|OPT|OPX|GSA|DuckDuckGo|Ddg|YaBrowser|Focus|Coast)\//.test(ua) ? 'safari' : 'none';
}
/** Safari's own number: the one of the system stands still since iOS 26. */
export const versionOf = (ua: string) => Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0);

export interface Moment {
  way: Way;
  /** Android has offered to put it on the home screen. */
  installs: boolean;
  /** Big enough that the bars hardly matter. */
  tablet: boolean;
  /** They came by a friend's link. */
  invited: boolean;
  /** A match has been played to its end here. */
  played: boolean;
  /** How often the sign was put away, when last, and now, in milliseconds. */
  shut: number;
  last: number;
  now: number;
}
const REST = 5 * 86400e3;
/** Whether the bigger sign may hang in the menu now. Nobody asks during a match. */
export function offers({ way, installs, tablet, invited, played, shut, last, now }: Moment): boolean {
  if (way === 'none' || (way === 'full' && !installs)) return false;
  if (shut >= 2 || (shut === 1 && now - last < REST)) return false;
  // On an iPhone the bars take a third of a phone on its side, so it says so before the first match. Never before a friend's.
  return played || (way !== 'full' && !tablet && !invited);
}

interface InstallEvent extends Event { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> }
const $ = (id: string) => document.getElementById(id)!;
const make = (tag: string, id: string, html = '', className = '') => Object.assign(document.createElement(tag), { id, innerHTML: html, className });

/** The app as it will look among the others. */
const APP = '<span class="app"><img src="/art/icon-180.png" alt="" /></span>';
const drawn = (inside: string) => `<svg viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${inside}</g></svg>`;
/** As Apple draws them, because that is what has to be found. */
const MORE = drawn('<g fill="currentColor" stroke="none"><circle cx="12" cy="24" r="3.6"/><circle cx="24" cy="24" r="3.6"/><circle cx="36" cy="24" r="3.6"/></g>');
/** What took its place in iOS 27. */
const PAGE = drawn('<path d="M9 14h30M9 24h30M9 34h20"/>');
const SHARE = drawn('<path d="M17 18h-4.500v24h23V18H31M24 30V6M16.500 13L24 5.500 31.500 13"/>');
const ADD = drawn('<rect x="7" y="7" width="34" height="34" rx="8"/><path d="M24 16v16M16 24h16"/>');
const DOWN = drawn('<path d="M24 6v34M9 26l15 15 15-15" stroke-width="8"/>');
const ON = '<i class="on" aria-hidden="true"></i>';

const standalone = () => HOME || matchMedia('(display-mode: standalone)').matches || (matchMedia('(display-mode: fullscreen)').matches && !document.fullscreenElement);
/** The guide is on. Written down, because Safari may throw the page away while somebody is on the home screen, and load it anew. */
const GUIDE = 'guide';
const remember = (on: boolean) => { try { on ? sessionStorage.setItem(GUIDE, String(Date.now())) : sessionStorage.removeItem(GUIDE); } catch { /* Then it is only not opened again. */ } };
const wasOpen = () => { try { return Date.now() - Number(sessionStorage.getItem(GUIDE)) < 10 * 60e3; } catch { return false; } };
const number = (key: string) => Number(localStorage.getItem(key)) || 0;

export class Whole {
  readonly way: Way;
  private install?: InstallEvent;
  private button = make('button', 'whole', icon('whole'), 'btn round') as HTMLButtonElement;
  private sign = make('div', 'offer', `<button class="take" aria-label="Add to Home Screen">${APP}<b>${icon('plus')}</b></button><button class="shut" aria-label="Close">${icon('close')}</button>`, 'hang');
  private guide?: HTMLElement;
  private invited = false;

  constructor(touch: boolean, private ua = navigator.userAgent) {
    this.way = wayOf({ ua, touch, app: standalone(), can: !!document.fullscreenEnabled });
    // iOS paints the bar with the clock like what is fixed to the top of the page, and white without (WebKit, fixedContainerEdges).
    if (HOME) document.body.append(make('i', 'rim'));
    this.button.ariaLabel = 'Full screen';
    this.button.onclick = () => this.open();
    this.sign.hidden = true;
    const [take, shut] = this.sign.querySelectorAll('button');
    take.onclick = () => this.take();
    shut.onclick = () => this.shut();
    // Chrome asks by itself otherwise, in the middle of whatever is on.
    addEventListener('beforeinstallprompt', (e) => {
      if (!touch) return;
      e.preventDefault();
      this.install = e as InstallEvent;
      this.show();
    });
    addEventListener('appinstalled', () => { this.install = undefined; this.show(); });
    document.addEventListener('fullscreenchange', () => this.show());
    if (this.way === 'none') return;
    $('hush').after(this.button);
    $('menu').append(this.sign);
    // Before the guide: some know the way without it.
    if (this.way !== 'full') firstPicture();
    this.show();
    if (this.way !== 'full' && wasOpen()) this.teach(true);
  }

  /** The menu is up: `invited` by a link, and has not been in that match yet. */
  menu(invited: boolean): void {
    this.invited = invited;
    this.show();
  }
  /** A match has come to its end. */
  played(): void {
    localStorage.setItem('ended', '1');
    this.show();
  }

  private show(): void {
    this.button.hidden = this.way === 'none' || !!document.fullscreenElement;
    this.sign.hidden = !offers({ way: this.way, installs: !!this.install, tablet: !IPHONE.test(this.ua), invited: this.invited, played: !!number('ended'), shut: number('wholeShut'), last: number('wholeLast'), now: Date.now() });
  }

  /** The way this browser has, right now. */
  open(): void {
    if (this.way === 'safari' || this.way === 'chrome') return this.teach(true);
    if (this.way !== 'full') return;
    const go = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    go.catch(() => undefined);
  }

  /** Closes the guide. False when it was not open. */
  back(): boolean {
    if (!this.guide || this.guide.hidden) return false;
    this.teach(false);
    return true;
  }

  private take(): void {
    const { install } = this;
    // Whoever wants it keeps the sign: only its X puts it away.
    if (!install) return this.teach(true);
    this.install = undefined;
    void install.prompt().catch(() => undefined);
    // Whoever says yes is not asked again.
    void install.userChoice.then(({ outcome }) => { if (outcome === 'accepted') localStorage.setItem('wholeShut', '2'); else this.shut(); });
  }
  private shut(): void {
    localStorage.setItem('wholeShut', String(number('wholeShut') + 1));
    localStorage.setItem('wholeLast', String(Date.now()));
    this.show();
  }

  /** Two steps, in pictures. */
  private teach(open: boolean): void {
    remember(open);
    if (!open) return void (this.guide!.hidden = true);
    leaveNote();
    if (!this.guide) {
      // On an iPad the button stands in the bar, whatever the version.
      const version = IPHONE.test(this.ua) ? versionOf(this.ua) : 0;
      // Since iOS 26 the button hides behind three dots, since iOS 27 behind three lines, or not, as people have set it. Before, it stood in the bar.
      const dots = this.way === 'safari' && version >= 26;
      this.guide = make('div', 'guide', `<div class="board">${APP}<ol><li>${dots ? `<span class="key-ios small">${version >= 27 ? PAGE : MORE}</span>${ON}` : ''}<span class="key-ios">${SHARE}</span><span class="share-label">Share</span></li><li><span class="row-ios">Add to Home Screen${ADD}</span></li></ol></div><button class="btn round" aria-label="Back">${icon('back')}</button>`, 'screen');
      // There its place is known: below, or at the top right of a phone on its side.
      if (this.way === 'safari' && version && version < 26) this.guide.append(make('i', '', DOWN, 'here'));
      this.guide.setAttribute('role', 'dialog');
      this.guide.ariaLabel = 'Add to Home Screen';
      // Only its button: people tap beside it on their way to Safari's own.
      this.guide.querySelector('button')!.onclick = () => this.teach(false);
      document.body.append(this.guide);
    }
    this.guide.hidden = false;
  }
}

/** How many pixels wide iPhones are, and for each a picture of its whole screen: the icon in the middle of the night. */
export const START = [750, 828, 1125, 1170, 1179, 1206, 1242, 1260, 1284, 1290, 1320];
/**
 * An iPhone shows an empty page while an app starts, unless it is given a picture of exactly its own size when it is added. It has
 * to be a file: since iOS 17.6 one drawn here is not taken (WebKit bug 280262). Only this phone's own is named, because iOS 27
 * measures the height wrong when it has to choose (bug 326500).
 */
function firstPicture(): void {
  const wide = Math.round(Math.min(screen.width, screen.height) * devicePixelRatio);
  if (START.includes(wide)) document.head.append(Object.assign(document.createElement('link'), { rel: 'apple-touch-startup-image', media: '(orientation: portrait)', href: `/art/start-${wide}.png` }));
}
