/** A stranger points at a sign and is told what it is: one plain line in one fixed place. Mouse, keyboard, controller and finger. */
import './told.css';

const words = new WeakMap<Element, () => string>();
/** What is said of this one, in at most eight words, or `Name|What it does.` Without it a round button says its label. */
export function says(e: HTMLElement, what: string | (() => string)): void {
  words.set(e, typeof what === 'string' ? () => what : what);
  if (typeof what === 'string') e.setAttribute('aria-description', what.split('|').pop()!);
}

function wordsOf(e: Element): string {
  const own = words.get(e)?.();
  if (own !== undefined) return own;
  if (!e.matches('.btn.round, .hush, .been')) return '';
  const label = e.getAttribute('aria-label') ?? '';
  return label && e.matches('.toggle') ? `${label} ${e.getAttribute('aria-pressed') === 'true' ? 'on' : 'off'}` : label;
}

/** The name of the thing first, in the letters of the signs. */
function write(line: HTMLElement, now: string): void {
  const [name, what] = now.split('|');
  if (what === undefined) line.textContent = now;
  else line.replaceChildren(Object.assign(document.createElement('b'), { textContent: name }), ` ${what}`);
}

/** Everything inside `area` is told on `line`. With nothing pointed at it says `rest`. A board with a line of its own inside another area keeps its own. */
export function telling(line: HTMLElement, area: HTMLElement, rest: () => string = () => ''): { show(): void } {
  area.dataset.tells = '';
  let on: Element | undefined;
  let until = 0;
  let watch = 0;
  let said = '';
  const show = () => { const now = (on && wordsOf(on)) || rest(); if (said !== now) write(line, (said = now)); };
  const find = (from: EventTarget | null) => {
    let e = from instanceof Element ? from : null;
    if (e?.closest('[data-tells]') !== area) return undefined;
    while (e && e !== area && !wordsOf(e)) e = e.parentElement;
    return e && e !== area ? e : undefined;
  };
  const point = (to: Element | undefined) => {
    clearTimeout(until);
    clearInterval(watch);
    on = to;
    show();
    // A match begins, or its board closes, with the mouse still there.
    if (to) watch = window.setInterval(() => (to.checkVisibility({ visibilityProperty: true }) ? show() : point(undefined)), 300);
  };
  // After a press another thing may come to lie under the mouse. That one was not pointed at before the mouse moves.
  let rests: [x: number, y: number] | undefined;
  area.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') point(rests && Math.hypot(e.clientX - rests[0], e.clientY - rests[1]) < 4 ? undefined : find(e.target)); });
  area.addEventListener('pointermove', (e) => {
    if (!rests || e.pointerType !== 'mouse' || Math.hypot(e.clientX - rests[0], e.clientY - rests[1]) < 4) return;
    rests = undefined;
    point(find(e.target));
  });
  area.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') point(undefined); });
  area.addEventListener('focusin', (e) => { if ((e.target as Element).matches(':focus-visible')) point(find(e.target)); });
  area.addEventListener('focusout', () => point(undefined));
  // A finger has nothing to point with: what it pressed is said for a moment. What was pressed may say something else by now.
  area.addEventListener('click', (e) => {
    if ((e as PointerEvent).pointerType === 'mouse') rests = [e.clientX, e.clientY];
    setTimeout(() => {
      const to = find(e.target);
      if ((e as PointerEvent).pointerType === 'touch') { point(to); until = window.setTimeout(() => point(undefined), 2500); }
      else show();
    });
  });
  show();
  return { show };
}
