/** wear(shot): the same shot with a finer stone head: same joints, same size, more stone. head.js runs in the page, head.bin is the shape (gzip). */
import { fileURLToPath } from 'node:url';
const PAGE = fileURLToPath(new URL('./head.js', import.meta.url));
export const wear = (shot) => ({ ...shot, setup: `async () => { const said = await (${shot.setup})(); await (await import('/@fs${PAGE}')).dress(); return said; }` });
