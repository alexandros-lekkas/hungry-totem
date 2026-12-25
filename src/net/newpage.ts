/** After a release some pages are still the version before. This finds out whether the server has another one than mine. */

/** Friends on different versions would build different islands. The name of the built file changes with every version. */
export const BUILD = import.meta.env.PROD ? import.meta.url.split('/').pop()! : 'dev';

const TRIED = 'renewed';
const tried = (): string[] => {
  try { return JSON.parse(sessionStorage.getItem(TRIED) ?? '[]') as string[]; } catch { return []; }
};

/** The script of the page the server hands out now, when that is not mine. Not one I went for before: then a reload does not help. */
export async function otherPage(mine = BUILD): Promise<string | undefined> {
  try {
    const page = await (await fetch('/', { cache: 'no-store' })).text();
    const script = /\/assets\/(index-[\w-]+\.js)/.exec(page)?.[1];
    if (!script || script === mine || tried().includes(script)) return undefined;
    // Right after a release the page can be there before its script.
    return (await fetch(`/assets/${script}`, { cache: 'reload' })).ok ? script : undefined;
  } catch {
    return undefined;
  }
}

/** The address keeps the code of the room, so the new page goes straight back into it. */
export function goTo(script: string): void {
  try {
    sessionStorage.setItem(TRIED, JSON.stringify([...tried(), script]));
  } catch {
    // Without a memory it could go round and round.
    return;
  }
  location.reload();
}

/** Whether a match is being played, which nobody may be taken out of. */
export const busy = { now: () => false, /** The same, and also while one is about to begin. */ soon: () => false };
let looking = false;
/** One of my own files is not on the server. When that is because of a release, the new page has files of its own. If not, whoever asked goes on asking. */
export async function lost(): Promise<void> {
  if (looking || busy.now()) return;
  looking = true;
  const script = await otherPage();
  looking = false;
  if (script && !busy.now()) goTo(script);
}
// For the physics engine, whose loader is written by vite.config.ts.
Object.assign(globalThis, { lostFile: lost });
