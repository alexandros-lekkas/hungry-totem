/**
 * The way back into the room for the app on a phone's home screen. In a browser the address keeps the code. The app begins at the
 * start again when the phone threw it out of memory, which happens while somebody writes a message to the friends who wait in there.
 */
const HELD = 'held room';
/** Friends do not wait longer than this. */
const BACK = 5 * 60 * 1000;

const installed = () => (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches || (matchMedia('(display-mode: fullscreen)').matches && !document.fullscreenElement);

/** Notes the room each time the app goes out of sight, and forgets it when it is seen again. */
export function holdRoom(room: () => string | undefined): void {
  if (!installed()) return;
  document.addEventListener('visibilitychange', () => {
    const code = document.hidden ? room() : undefined;
    if (code) localStorage.setItem(HELD, JSON.stringify({ code, at: Date.now() }));
    else localStorage.removeItem(HELD);
  });
}

/** The room this app was in when it was thrown out just now, or nothing. */
export function heldRoom(): string {
  if (!installed()) return '';
  try {
    const { code, at } = JSON.parse(localStorage.getItem(HELD) ?? '{}');
    localStorage.removeItem(HELD);
    return /^[A-Z]{5}$/.test(code) && Math.abs(Date.now() - at) < BACK ? code : '';
  } catch {
    return '';
  }
}
