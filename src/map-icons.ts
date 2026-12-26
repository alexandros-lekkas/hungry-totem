/**
 * The signs on the paper map, drawn by one hand for that map only: a 24 by 24 grid, few shapes, flat tones of the island.
 * Landmarks are quiet. What matters now (the boat, parts, a fallen friend) is in strong colour.
 */
import { hasIcon, icon } from './hud-icons';

const INK = '#38261d';
const PAPER = '#f2e4c1';
const [RUST, OCHRE, STONE] = ['#ad5a43', '#cf9c55', '#bdad8f'];
const [GOLD, RED] = ['#f0a63c', '#c8281e'];

type Signs = Record<string, string>;
const wrap = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.5 -1.5 27 27" width="108" height="108" aria-hidden="true"><g stroke-linejoin="round" stroke-linecap="round" fill="none">${inside}</g></svg>`;

// --- Landmarks: flat colours, one thick line round the whole thing ---------------------------------------------------
type Bit = readonly [string, string];
/** One outline round all the shapes together: lines inside would only make mud at this size. */
const paint = (...bits: Bit[]) => `<g stroke="${INK}" stroke-width="3.6" fill="${INK}">${bits.map(([, d]) => `<path d="${d}"/>`).join('')}</g>${bits.map(([tone, d]) => `<path d="${d}" fill="${tone}"/>`).join('')}`;
const [CREAM, WOOD, DEEP, SEA, LEAF, FIRE, LAMP] = ['#ece0c2', '#96694a', '#5a3d2f', '#6f99a0', '#7d9150', '#da8a47', '#eccb7a'];
const line = (d: string, w: number) => `<path d="${d}" stroke="${INK}" stroke-width="${w}"/>`;

const places: Signs = {
  Campfire: paint([WOOD, 'M3 17l18 3.5-.7 2.5L2.5 19.5zM21 17L3 20.5l.7 2.5 18-3.5z'], [FIRE, 'M12 1.5c1 4 6 6 6 11a6 5.5 0 0 1-12 0C6 9 10.5 7 12 1.5z'], [LAMP, 'M12 9c.5 2 3 3 3 5a3 3 0 0 1-6 0c0-2 2.5-3 3-5z']),
  Lighthouse: paint([LAMP, 'M14 5.5L24 1.5v9.5l-10-3z'], [CREAM, 'M7.5 9h6l2.5 13H5z'], [RUST, 'M6.7 13h7.6l.8 4.2H5.9z'], [LAMP, 'M7 5h7v4H7z'], [RUST, 'M5.5 5.5L10.5 .8l5 4.7z']),
  'Fishing Village': paint([CREAM, 'M2.5 11H14v9H2.5z'], [RUST, 'M0 12L8.2 3.5 16.5 12z'], [SEA, 'M10 18.5c2.7-4.3 6.7-4.3 9-.6l4-2.9v7l-4-2.9c-2.3 3.7-6.3 3.7-9-.6z'], [CREAM, 'M12.8 17h1.6v1.6h-1.6z']),
  Circus: paint([CREAM, 'M4 12h16l-1 10H5z'], [RUST, 'M7.5 12h3l-.2 10H7.2zM13.5 12h3l.3 10h-3.1z'], [RUST, 'M1.5 13C7 11 10.5 8.5 12 5c1.5 3.5 5 6 10.5 8z'], [LAMP, 'M11.3 5V.5L17 2.5l-4.2 1.8V5z']),
  'Old Hotel': paint([STONE, 'M5.500 4h13v18.500h-13z'], [RUST, 'M3.500 1h17v4.500h-17z'], [LAMP, 'M7.500 7.300h3.300v3.500H7.500zM13.200 7.300h3.300v3.500h-3.300zM7.500 12.600h3.300v3.500H7.500zM13.200 12.600h3.300v3.500h-3.300z'], [DEEP, 'M10 18h4v4.500h-4z']),
  'Radio Tower': `${paint([STONE, 'M9.800 8h4.400L19 22.500H5z'], [RUST, 'M12 1.500a3.700 3.700 0 1 0 .1 0z'])}${line('M9.300 13.300h5.400M7.800 17.800h8.400', 2)}${line('M5.300 .5a7 7 0 0 0 0 9.500M18.700 .5a7 7 0 0 1 0 9.500', 2.600)}`,
  'Cargo Ship': paint([RED, 'M1.5 13h21l-3.500 8.500h-14z'], [CREAM, 'M5 7.500h7V13H5z'], [DEEP, 'M14 3h4v10h-4z'], [SEA, 'M1.500 21c2-1.800 4.500-1.800 7 0s5 1.800 7 0 4.500-1.800 7 0v2h-21z']),
  Observatory: paint([CREAM, 'M4 13h16v9H4z'], [SEA, 'M2.5 14a9.500 9.500 0 0 1 19 0z'], [OCHRE, 'M11 9.500L20.500 .8l2.800 2.800-9.400 9z'], [DEEP, 'M9.700 22v-5h4.600v5z']),
  Ruins: paint([STONE, 'M3 7.5h5.5V19H3zM10.3 12.5l4.2-2V19h-4.2zM16.3 7.5h5V19h-5z'], [CREAM, 'M1.5 3.5H10v4H1.5zM15 4.8l8-1.3v4h-8z'], [STONE, 'M1 18.5h22v3.7H1z']),
  'Palm Grove': paint([WOOD, 'M11 10h2.5c1.5 4 1.5 8 .5 12h-3c1-4 1-8 0-12z'], [LEAF, 'M12 10.5C8 9 5.5 12.5 5 17 3.5 13 5 10 7.5 9 5 8 3 8.5 1 10c1.5-4 5-5 8-3.5C8 4.5 6.5 3.5 5 3c4-1 6.5 1 7 3.5C12.5 4 15 2 19 3c-1.5.5-3 1.5-4 3.5 3-1.5 6.5-.5 8 3.5-2-1.5-4-2-6.5-1C19 10 20.5 13 19 17c-.5-4.5-3-8-7-6.5z']),
  Hospital: paint([CREAM, 'M2.5 5h19v17h-19z'], [SEA, 'M1.5 2.5h21V6h-21z'], [RUST, 'M10.2 8h3.6v3.7h3.7v3.6h-3.7V19h-3.6v-3.7H6.5v-3.6h3.7z']),
  Swamp: paint([LEAF, 'M7 9h2v11H7zM15.5 7h2v13h-2zM1.5 13c3 .8 4.5 3.5 4.5 7H3.5c0-2.8-.6-5-2-7z'], [WOOD, 'M8 1.5c1.5 0 2.3 1 2.3 2.3v6H5.7v-6c0-1.3.8-2.3 2.3-2.3zM16.5 3.5c1.5 0 2.3 1 2.3 2.3v6h-4.6v-6c0-1.3.8-2.3 2.3-2.3z'], [SEA, 'M1.5 19.5c2-1.5 4.5-1.5 6.7 0s4.8 1.5 7 0 4.8-1.5 7.3 0v3h-21z']),
  'Beach Club': paint([CREAM, 'M11 12h2.2v10.5H11z'], [OCHRE, 'M1.5 13.5C1.5 1 22.5 1 22.5 13.5c-2.5-2-4.8-2-7 0-2.3-2-4.7-2-7 0-2.2-2-4.5-2-7 0z'], [CREAM, 'M8.5 13.5c0-4.5 1-8 3.5-9.3 2.5 1.3 3.5 4.8 3.5 9.3-2.3-2-4.7-2-7 0z']),
  'Giant Totem': paint([WOOD, 'M7 4L0 1.5v8.5l3 1.5 4 .5zM17 4l7-2.5v8.5l-3 1.5-4 .5z'], [STONE, 'M6 1.5h12V22.5H6z'], [CREAM, 'M9.2 4a2.6 2.6 0 1 0 .1 0zM14.7 4a2.6 2.6 0 1 0 .1 0z'], [DEEP, 'M9.2 5.5a1.2 1.2 0 1 0 .1 0zM14.7 5.5a1.2 1.2 0 1 0 .1 0zM7.5 15h9v5h-9z'], [RUST, 'M12 9l2.3 4h-4.6z'], [CREAM, 'M8.5 15h2v2.2h-2zM13.5 15h2v2.2h-2z']),
  Shipwreck: paint([DEEP, 'M5.5 2l2-.5L11 14l-2 .5z'], [CREAM, 'M8.5 2.5L18.5 7l-8 4z'], [WOOD, 'M1.5 10.5L7 13l15.5-3.5-3 10h-14z'], [SEA, 'M1.5 19c2-1.8 4.5-1.8 6.7 0s4.8 1.8 7 0 4.8-1.8 7.3 0v3.5h-21z']),
  Campground: paint([OCHRE, 'M12 3L1.5 21.5h21z'], [DEEP, 'M12 10L7.5 21.5h9z']),
  Temple: paint([STONE, 'M1.5 22v-5.5h3V12h3V7.5h2V3h5v4.5h2V12h3v4.5h3V22z'], [CREAM, 'M9.5 3h5v1.7h-5zM7.5 7.5h9v1.6h-9zM4.5 12h15v1.6h-15zM1.5 16.5h21v1.6h-21z'], [DEEP, 'M10 22v-7.5h4V22z']),
  Chapel: paint([CREAM, 'M2 14h20v8H2z'], [RUST, 'M1 15l5-4h12l5 4z'], [CREAM, 'M7.5 22V12h9v10z'], [RUST, 'M6.5 12.5L12 6.5l5.5 6z'], [LAMP, 'M11 7V4.5H9.2v-2H11V.5h2v2h1.8v2H13V7z'], [DEEP, 'M10.2 22v-4.2a1.8 1.8 0 0 1 3.6 0V22z']),
  Volcano: paint([STONE, 'M9 6.5c-3-1.5-1-5.5 1.5-4C12 0 16.5 1 15 4.5c-.5 1.5-3.5 2.5-6 2z'], [DEEP, 'M1 22L8.5 9h7L23 22z'], [FIRE, 'M8.5 9h7l2.5 4.5-2.2-.5-1.3 4-2.5-4-2 3-1.5-3-2.5 1z']),
  Waterfall: paint([STONE, 'M1.5 9.5H7.5c1.4 0 2 .8 2 2.5v7h-8z'], ['#92c3ca', 'M1.5 3.5H9c6 0 8 2.5 8 7.5v8H9.5v-7c0-1.7-.6-2.5-2-2.5h-6z'], [CREAM, 'M11.5 6.8c1.7.7 2.3 1.9 2.3 4v5.2h-1.3v-5.2c0-1.6-.5-2.5-1.6-3zM4.5 22.5c0-3.5 3.8-4.3 5.3-2.3 1.5-2.7 5.7-2.7 7 0 1.7-1.5 5.7-.7 5.7 2.3z']),
};

// --- What matters now: the same in all three, in strong colour ------------------------------------------------------------
const coin = (tone: string, inside: string) => `<circle cx="12" cy="12" r="12" fill="${tone}" stroke="${INK}" stroke-width="2"/><g transform="translate(2.9 2.9) scale(.76)">${inside}</g>`;
/** Inside its coin with all four corners. */
const tiles = (shackle: string) => `<g transform="translate(2.400 1.200) scale(.8)"><path d="${shackle}" stroke="${INK}" stroke-width="3.8"/><path d="M-1.300 8h26.600v15.500H-1.300z" fill="${INK}" stroke="${INK}" stroke-width="2"/><path d="M0 9.300h11.200v12.900H0zM12.800 9.300H24v12.900H12.800z" fill="${PAPER}"/><g fill="${INK}"><circle cx="5.600" cy="15.750" r="3.900"/><path d="M18.400 11.400l4.400 8.200h-8.800z"/></g></g>`;
const goals: Signs = {
  boat: coin(GOLD, `<path d="M1 12h22l-3.5 8.5h-15z" fill="${RED}"/><path d="M1 12h22l-3.5 8.5h-15z" stroke="${INK}" stroke-width="2.4"/><path d="M10 12V2l8.5 7.5H10" fill="${PAPER}" stroke="${INK}" stroke-width="2.4"/>`),
  'fuel can': coin(GOLD, `<path d="M5.5 9.5L2 5" stroke="${INK}" stroke-width="4.6"/><path d="M11 5V1.8h7V5" stroke="${INK}" stroke-width="2.6"/><path d="M4 10l5-5h12v17.5H4z" fill="${RED}" stroke="${INK}" stroke-width="2.6"/><path d="M12.5 8.5c2.3 3 3.5 4.8 3.5 6.7a3.5 3.5 0 0 1-7 0c0-1.9 1.2-3.7 3.5-6.7z" fill="${PAPER}"/>`),
  battery: coin(GOLD, `<path d="M5 6V2.5h4V6M15 6V2.5h4V6" fill="${RED}" stroke="${INK}" stroke-width="2.4"/><path d="M1.5 6h21v15h-21z" fill="${PAPER}" stroke="${INK}" stroke-width="2.6"/><path d="M13.5 8L8 14.5h3.5L10.5 19l5.5-6.5h-3.5z" fill="${INK}"/>`),
  propeller: coin(GOLD, `<path d="M12 12C5 9 7 0 12 0s7 9 0 12zM12 12c6.2-4.6 13 1.6 10.4 6S11.3 19.5 12 12zM12 12c.7 7.5-7.8 10.4-10.4 6S5.8 7.4 12 12z" fill="${PAPER}" stroke="${INK}" stroke-width="2.4"/><circle cx="12" cy="12" r="3" fill="${RED}" stroke="${INK}" stroke-width="2"/>`),
  rowboat: coin(GOLD, `<path d="M5.500 14.500c0-5 2.500-7 6.500-7s6.500 2 6.500 7z" fill="${RED}" stroke="${INK}" stroke-width="2.400"/><circle cx="12" cy="3.200" r="4.200" fill="${PAPER}" stroke="${INK}" stroke-width="2.400"/><path d="M0 13.500h24l-5 8H5z" fill="${PAPER}" stroke="${INK}" stroke-width="2.600"/><path d="M3 17h18" stroke="${INK}" stroke-width="1.800"/>`),
  radio: coin(GOLD, `<path d="M6 9L15.500 2" stroke="${INK}" stroke-width="3.400"/><circle cx="16.500" cy="1.300" r="2.300" fill="${RED}" stroke="${INK}" stroke-width="1.800"/><path d="M2 8.500h20v12.500H2z" fill="${PAPER}" stroke="${INK}" stroke-width="2.800"/><circle cx="8" cy="14.700" r="3.800" fill="${INK}"/><path d="M14.200 11.300h5.300v3h-5.300z" fill="${RED}"/><path d="M14.800 17.800h4.200" stroke="${INK}" stroke-width="2.200"/>`),
  balloon: coin(GOLD, `<path d="M12 0c6.200 0 10 4 10 9 0 4-3.500 6.500-6 9H8c-2.500-2.500-6-5-6-9 0-5 3.800-9 10-9z" fill="${RED}" stroke="${INK}" stroke-width="2.4"/><path d="M12 0c3 2 4 5 4 9s-1 6.500-2 9h-4c-1-2.500-2-5-2-9s1-7 4-9z" fill="${PAPER}" stroke="${INK}" stroke-width="1.8"/><path d="M8.500 20.500h7V25h-7z" fill="${INK}"/>`),
  cake: coin(GOLD, `<path d="M2 12h20v9.5H2z" fill="${PAPER}" stroke="${INK}" stroke-width="2.4"/><path d="M2 12h20v3.5c-1.7 2.4-3.3 2.4-5 0-1.7 2.4-3.3 2.4-5 0-1.7 2.4-3.3 2.4-5 0-1.7 2.4-3.3 2.4-5 0z" fill="${RED}" stroke="${INK}" stroke-width="2"/><path d="M12 11.5V6" stroke="${INK}" stroke-width="3.4"/><path d="M12 .5c1.8 2.2 2 5.3 0 5.3s-1.8-3.1 0-5.3z" fill="${RED}" stroke="${INK}" stroke-width="1.6"/>`),
  // A puzzle keeps it shut, no key: tiles with pictures where a keyhole would be. Plain shapes, for they stand for all the houses and are no code.
  riddle: coin(GOLD, tiles('M6.500 8V4.500a5.500 5.500 0 0 1 11 0V8')),
  'solved riddle': coin(STONE, tiles('M6.500 8V2.500a5.500 5.500 0 0 1 10.800-1.600')),
  // Him, as the light under the dome shows him: a hat, and two eyes.
  him: `<circle cx="12" cy="12" r="11.500" fill="#b8281d" stroke="${INK}" stroke-width="2"/><path d="M5 21c0-5 1.500-7 3-8V9h8v4c1.500 1 3 3 3 8z" fill="#1a1210"/><path d="M4 9.500h16M8 9V4.500h8V9" stroke="#1a1210" stroke-width="2.200" fill="#1a1210"/><path d="M9.300 12.500h2M12.700 12.500h2" stroke="#ffd06a" stroke-width="1.900"/>`,
  fallen: `<path d="M12 22C5 16.5 1 12.5 1 7.5 1 1 9 0 12 5.5 15 0 23 1 23 7.5c0 5-4 9-11 14.5z" fill="${RED}" stroke="${PAPER}" stroke-width="4"/><path d="M12 22C5 16.5 1 12.5 1 7.5 1 1 9 0 12 5.5 15 0 23 1 23 7.5c0 5-4 9-11 14.5z" fill="${RED}" stroke="${INK}" stroke-width="2"/><path d="M12 7.5v8M8 11.5h8" stroke="${PAPER}" stroke-width="3"/>`,
  friend: `<g fill="#4f8aa6" stroke="${PAPER}" stroke-width="6.500"><path d="M2.500 22c0-6.500 3.500-9.500 9.500-9.500s9.500 3 9.500 9.500z"/><circle cx="12" cy="6.500" r="5.800"/></g><g fill="#4f8aa6" stroke="${INK}" stroke-width="2.600"><path d="M2.500 22c0-6.500 3.500-9.500 9.500-9.500s9.500 3 9.500 9.500z"/><circle cx="12" cy="6.500" r="5.800"/></g>`,
  ghost: `<path d="M4 22V11a8 8.5 0 0 1 16 0v11l-2.7-2.5L14.7 22 12 19.5 9.3 22l-2.6-2.5z" fill="${PAPER}" stroke="${INK}" stroke-width="2"/><circle cx="9.3" cy="11" r="1.5" fill="${INK}"/><circle cx="14.7" cy="11" r="1.5" fill="${INK}"/>`,
  place: `<path d="M12 22C6 15 3.5 12 3.5 8.5a8.5 8.5 0 0 1 17 0C20.5 12 18 15 12 22z" fill="${PAPER}" stroke="${INK}" stroke-width="2"/><circle cx="12" cy="8.5" r="3" fill="${INK}"/>`,
};

const signs: Signs = { ...places, ...goals };

/** What lies in a place has the picture it has in your pocket (hud-icons.ts). */
const prize = (name: string): string | undefined => (name.startsWith('prize ') && hasIcon(name.slice(6))
  ? coin(LAMP, `<g transform="translate(-1.2 -1.2) scale(.55)">${icon(name.slice(6)).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`) : undefined);

/** The sign as markup, for the totem's bubble. */
export const mapSign = (name: string) => wrap(signs[name] ?? prize(name) ?? signs.place);

/** Drawn once for each size, then only copied. */
const ready = new Map<string, HTMLCanvasElement>();
export function signAt(name: string, size: number, px: number): HTMLCanvasElement | undefined {
  const key = `${name}${size}/${px}`;
  let canvas = ready.get(key);
  if (canvas) return canvas.width ? canvas : undefined;
  canvas = document.createElement('canvas');
  canvas.width = 0;
  ready.set(key, canvas);
  const image = new Image();
  image.onload = () => {
    canvas.width = canvas.height = Math.round(size * px);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  };
  image.src = `data:image/svg+xml,${encodeURIComponent(mapSign(name))}`;
  return undefined;
}
