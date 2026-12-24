/** What phones do to a page that is a game: a keyboard over the field one types in, sizes that change late, and a way back that leaves. */
import './phone.css';
import { HOME } from './carry';
import { cleanCode } from './net/lobby';
import { FRAME } from './render/camera';

/** A room code out of whatever was pasted: the code itself, or the whole link a friend sent. */
export function codeIn(text: string): string {
  const linked = /#([a-z]{5})\b/i.exec(text)?.[1];
  return cleanCode(linked ?? text);
}

/** The step before: what the back button or gesture does. False when the page may go. */
export type Back = () => boolean;

/**
 * One entry of our own in the history, so that going back asks us first instead of leaving a match. From an iPhone's home
 * screen there is nothing to go back to, and an entry would only make room for a swipe.
 */
export function mindBack(back: Back): void {
  if (HOME) return;
  const guard = () => {
    if (history.state?.guard) return;
    // The page under it has no code, or going back would look like a friend's link.
    const here = location.href;
    history.replaceState({ under: true }, '', location.pathname + location.search);
    history.pushState({ guard: true }, '', here);
  };
  let was = '';
  // Browsers skip an entry nobody touched the page for.
  addEventListener('pointerup', () => { guard(); was = location.href; }, { capture: true });
  addEventListener('popstate', (e) => {
    if (!e.state?.under) return;
    if (back()) {
      history.replaceState({ under: true }, '', location.pathname + location.search);
      history.pushState({ guard: true }, '', was || location.href);
    } else history.back();
  });
}

export function watchPhone(): void {
  const root = document.documentElement;
  const view = window.visualViewport;
  let [w, h] = [innerWidth, innerHeight];
  // On a low screen the body would fill half the height, upright half the width: the camera stands further back.
  const frame = () => {
    const small = document.body.classList.contains('fingers') && Math.min(innerWidth, innerHeight) < 460;
    const low = !small || innerWidth < innerHeight ? 0 : Math.min(1, (460 - innerHeight) / 100);
    // The narrower it is, the more: all of it on a phone, nothing on a square.
    const slim = !small ? 0 : Math.max(0, Math.min(1, (1 - innerWidth / innerHeight) / 0.35));
    Object.assign(FRAME, { back: 1 + 0.25 * low + 0.14 * slim, up: 0.16 * low + 0.28 * slim, wide: 10 * slim, high: 0.08 * slim, tall: slim });
  };
  addEventListener('resize', () => { [w, h] = [innerWidth, innerHeight]; frame(); });
  frame();
  // Safari may give the right size only a moment after a turn, or after coming back.
  const again = () => {
    if (innerWidth !== w || innerHeight !== h) dispatchEvent(new Event('resize'));
  };
  const soon = () => [60, 350, 1000].forEach((ms) => setTimeout(again, ms));
  addEventListener('orientationchange', soon);
  addEventListener('pageshow', soon);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(); });

  /** The keyboard lies over the page and does not make it smaller. What is typed in goes above it. */
  const keyboard = () => {
    const field = document.activeElement?.matches('input:not([type=radio], [type=range])') ?? false;
    const up = field && !!view && view.scale < 1.05 && view.height < innerHeight - 90;
    document.body.classList.toggle('typing', up);
    if (up) {
      root.style.setProperty('--seen', `${Math.round(view.height)}px`);
      root.style.setProperty('--from', `${Math.round(view.offsetTop)}px`);
    } else if (!field && (scrollX || scrollY)) scrollTo(0, 0);
    again();
  };
  view?.addEventListener('resize', keyboard);
  view?.addEventListener('scroll', keyboard);
  document.addEventListener('focusin', keyboard);
  document.addEventListener('focusout', () => setTimeout(keyboard, 60));
}
