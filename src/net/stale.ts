/**
 * Relays keep what they are sent for a minute and hand it to whoever asks again. A page that leaves a room and comes back
 * into it would answer offers from before, whose senders have long given them up, and turn new ones down meanwhile.
 * The library asks `oldSignal` about everything it hears (vite.config.ts).
 */
const MOST = 3000;
/** Every message, and in which of my joinings it came first. The same one comes through several relays. */
const heard = new Map<string, number>();
let joining = 0;

/** I enter a room. What I heard before counts no more. */
export function freshStart(): void {
  joining++;
  if (heard.size > MOST) for (const id of [...heard.keys()].slice(0, heard.size - MOST)) heard.delete(id);
}

let slept = false;
/**
 * This page was away. Its friends have sent offers to its name meanwhile that are dead by now. It would answer those and turn down
 * the new ones, for up to a minute. So it comes back under a new name, as after a reload. The library asks at every joining.
 */
export function wokeUp(): void { slept = true; }
(globalThis as { slept?: () => boolean }).slept = () => {
  const was = slept;
  slept = false;
  return was;
};

(globalThis as { oldSignal?: (event: { id?: unknown; content?: unknown }) => boolean }).oldSignal = ({ id, content }) => {
  // "I am here" is as true as before.
  if (typeof id !== 'string' || typeof content !== 'string' || !/"(offer|answer|candidate)":/.test(content)) return false;
  const first = heard.get(id);
  if (first === undefined) heard.set(id, joining);
  if (heard.size > 4 * MOST) heard.delete(heard.keys().next().value!);
  return first !== undefined && first < joining;
};
