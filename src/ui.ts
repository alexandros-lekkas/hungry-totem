/**
 * The look shared by the menus and the overlay: pictures and the few parts that need a script. Styles are in ui.css. Pictures sit on a 48 by 48 grid: fat, rounded, a little uneven.
 * Signs take the colour of the letters around them; things have their own colours and a dark edge.
 */

const EDGE = '#24161a';

/** A gear with fat, slightly uneven teeth. */
const gear = (() => {
  const at = (r: number, a: number) => `${(24 + Math.sin(a) * r).toFixed(1)} ${(24 - Math.cos(a) * r).toFixed(1)}`;
  const teeth = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const a = (i / 7) * Math.PI * 2 + (i % 2 ? 0.05 : -0.03);
    return `${i ? 'L' : 'M'}${at(13.4, a - 0.34)}L${at(19.6, a - 0.2)}L${at(19.6, a + 0.2)}L${at(13.4, a + 0.34)}`;
  });
  return `<path fill-rule="evenodd" d="${teeth.join('')}ZM24 17.8a6.2 6.2 0 1 0 .1 0Z" fill="currentColor" stroke-width="3.4"/>`;
})();

const SPEAKER = '<path d="M7 19.5l7-.8 8.5-8.2c1-1 2.5-.3 2.5 1v25c0 1.4-1.5 2-2.5 1L14 29.8l-7-.8z" fill="currentColor" stroke-width="4"/>';
const mouse = (d: string) => `<path d="${d}" fill="currentColor" stroke-width="1.5"/><path d="M24 4.5c8 0 13 5 13 13v13c0 8-5 13-13 13s-13-5-13-13v-13c0-8 5-13 13-13z" stroke-width="4"/>`;

const HAND = '<path d="M14.5 28.5l-1-13c-.2-4.3 5.3-4.3 5.7-.3l.8 6-.3-12.7c0-4.3 6-4.3 6.2 0l.4 12.2 1.2-11c.5-4.2 6-3.6 5.9.6l-.5 11.5 1.7-6.3c1-3.7 5.9-2.7 5.4 1l-2 14.5c-1 7-5.5 11.5-12.5 11.5-6.5 0-9.7-2.7-12.5-7.5L6.5 27c-1.8-3.5 2.5-5.6 4.8-2.8z" fill="currentColor" stroke-width="1.5"/>';

const SIGNS = {
  bot: '<path d="M24 5.5v7" stroke-width="4.5"/><path d="M15 13h18a6.5 6.5 0 0 1 6.5 6.5V32a6.5 6.5 0 0 1-6.5 6.5H15A6.5 6.5 0 0 1 8.500 32V19.5A6.5 6.5 0 0 1 15 13z" fill="currentColor" stroke-width="3"/><g fill="#33191a" stroke="none"><circle cx="18" cy="25.5" r="3.8"/><circle cx="30" cy="25.5" r="3.8"/></g>',
  sound: `${SPEAKER}<path d="M33 18c2.7 3.5 2.7 8.5 0 12M39.5 12c5.3 7 5.3 17 0 24"/>`,
  mute: `${SPEAKER}<path d="M34.5 19l9 10M43.5 19l-9 10"/>`,
  copy: '<path d="M12 31.5H10.5a4.5 4.5 0 0 1-4.5-4.5V11A4.5 4.5 0 0 1 10.5 6.5H27A4.5 4.5 0 0 1 31.5 11v1"/><path d="M21.5 19l17-.8a3 3 0 0 1 3 3l-.6 17.3a3 3 0 0 1-3 3l-16.4.3a3 3 0 0 1-3-3v-16.8a3 3 0 0 1 3-3z" fill="currentColor" stroke-width="3"/>',
  share: '<path d="M24 6.5L34.5 18l-6.3.4.4 11h-8.8l-.4-11-6-.2z" fill="currentColor" stroke-width="4"/><path d="M7.5 27.5v10a4 4 0 0 0 4 4h25a4 4 0 0 0 4-4v-10"/>',
  back: '<path d="M15 17.5h14.5a9.8 9.8 0 0 1 0 19.7H15" stroke-width="7"/><path d="M5 17.5L17.5 7.5v20z" fill="currentColor" stroke-width="4"/>',
  left: '<path d="M6.5 24.5L21 10.5l.4 8.6 19-.6.6 11-19.5-.3-.5 8.8z" fill="currentColor" stroke-width="4.5"/>',
  right: '<path d="M41.5 24.5L27 10.5l-.4 8.6-19-.6-.6 11 19.5-.3.5 8.8z" fill="currentColor" stroke-width="4.5"/>',
  close: '<path d="M11 12l26 25M37 11L11 37" stroke-width="8"/>',
  done: '<path d="M8.5 25.5l11 11L40 11.5" stroke-width="8"/>',
  plus: '<path d="M24 8.5l.5 31M8.5 24.5l31-.8" stroke-width="8.5"/>',
  gear,
  invite: '<circle cx="19" cy="14.5" r="7.5" fill="currentColor" stroke-width="3"/><path d="M4.5 40.5c0-9 6-13.5 14.5-13.5 5 0 9 1.5 11.5 5v8.5z" fill="currentColor" stroke-width="4"/><path d="M37 12.5l.3 15M29.8 20.2l14.7-.4" stroke-width="6"/>',
  eye: '<path fill-rule="evenodd" d="M4 24.5C9.5 15 16 11 24 11s15 4 20 13c-5.5 9.5-12 13.5-20 13.5S9 33.5 4 24.5zM24 17a7.3 7.3 0 1 0 .1 0z" fill="currentColor" stroke-width="3"/><circle cx="24.5" cy="24" r="2.8" fill="currentColor" stroke-width="1"/>',
  hide: '<path d="M8 41c-7-3-7-14 1-16 0-9 9-13 14-9 5-6 16-3 16 7 8 1 9 14 2 18z" fill="currentColor" stroke-width="2"/><g fill="#33191a" stroke="none"><ellipse cx="18.500" cy="31" rx="3.600" ry="5"/><ellipse cx="30.500" cy="31" rx="3.600" ry="5"/></g>',
  body: '<circle cx="24" cy="14" r="7.8" fill="currentColor" stroke-width="3"/><path d="M8.5 40.5c0-9 6-13.5 15.5-13.5s15.5 4.5 15.5 13.5z" fill="currentColor" stroke-width="4"/>',
  swap: '<path d="M8.5 21.5C10 12.5 17 8 24.5 8.5c5 .4 8.5 2.7 11 6M39.5 26.5C38 35.5 31 40 23.5 39.5c-5-.4-8.5-2.7-11-6"/><path d="M38 6l.5 11-10.5-1zM10 42l-.5-11 10.5 1z" fill="currentColor" stroke-width="4"/>',
  door: '<path d="M25 7.5L10 9v30.5l15 1.5" stroke-width="5.5"/><path d="M42 24.5L32 14.5l.2 6-10.7-.3v8l10.7.2-.2 6z" fill="currentColor" stroke-width="3.5"/>',
  pause: '<path d="M16 10.5l.5 27M32 10.5l-.5 27" stroke-width="9"/>',
  play: '<path d="M14 9.5l24 14.7-24 14.3z" fill="currentColor" stroke-width="6"/>',
  map: '<path fill-rule="evenodd" d="M6 12.5L17 8l14 4.5L42 8v28L31 40.5 17 36 6 40.5zM16.3 13v18.5l2.4.7V13.8zM29.6 17v18.5l2.4-.8V16.3z" fill="currentColor" stroke-width="3.5"/>',
  lantern: '<path d="M16 12.5c0-10 16-10 16 0" stroke-width="4"/><path d="M12.5 13.5h23l2 6h-27zM11.5 38h25l1 5h-27z" fill="currentColor" stroke-width="3"/><path d="M14.5 21v16M33.5 21v16" stroke-width="4.2"/><path d="M24 22.5c4 4 5 6 5 8.5a5 5 0 0 1-10 0c0-2.5 1-4.5 5-8.5z" fill="currentColor" stroke="none"/>',
  run: '<path d="M9 11.5l12 12.7L9 36.5M25.5 11.5l12 12.7-12 12.3" stroke-width="7.5"/>',
  jump: '<path d="M24 32V8M12 19L24 7l12 12" stroke-width="7"/><path d="M9 42h30" stroke-width="5"/>',
  drop: '<path d="M24 24.5L13.5 14l6.3-.2-.2-8.3h8.8l-.2 8.3 6.3.2z" fill="currentColor" stroke-width="4"/><path d="M5.5 28.5c4-2.5 8-1.5 11 1.5h9.5c4 0 4 5 0 5.2h-6.5 9l9.5-5.7c3.5-2 6 1.5 3.5 4.2L32 43H15.5l-10-4.5z" fill="currentColor" stroke-width="3"/>',
  throw: '<path d="M7 41C8 23 19 13 36 15" stroke-width="6.5"/><path d="M28 5l11 10-10 10" stroke-width="6.5"/>',
  take: HAND,
  fist: '<g fill="currentColor" stroke-width="1.5"><path d="M7.5 15.5a3.8 3.8 0 0 1 7.6 0V25H7.5zM16.7 12.5a3.8 3.8 0 0 1 7.6 0V25h-7.6zM25.9 13a3.8 3.8 0 0 1 7.6 0v12h-7.6zM35.1 16.5a3.5 3.5 0 0 1 7 0V25h-7z"/><path d="M7.5 28h20.5a4 4 0 0 1 0 8H18v2h11c4.5 0 6.5-3 6-7l-1-3h8v3.5C42 38.5 37 43 30.5 43H19C12 43 7.5 39 7.5 32.5z"/></g>',
  hook: '<circle cx="31" cy="8.5" r="4" stroke-width="4.5"/><path d="M31 14v15.5a10 10 0 0 1-20 0V25" stroke-width="6.5"/><path d="M11 13.5l-1.5 14.5 9.5-2.5z" fill="currentColor" stroke-width="3"/>',
  search: '<circle cx="20.5" cy="20.5" r="12.5" stroke-width="6.5"/><path d="M31.5 31.5L41 41" stroke-width="9"/>',
  mic: '<path d="M24 5c4.3 0 7 2.8 7 7v11c0 4.2-2.7 7-7 7s-7-2.8-7-7V12c0-4.2 2.7-7 7-7z" fill="currentColor" stroke-width="2"/><path d="M10.5 22.5c.5 9 6 13.5 13.5 13.5s13-4.5 13.5-13.5M24 37v5.5M16.5 43h15"/>',
  key: '<path fill-rule="evenodd" d="M15 13.5a10.5 10.5 0 1 0 9.8 14.3l4.2-.1v5h5.5v-5.2l3 .1v5.2H43V21l-18.3-.3A10.5 10.5 0 0 0 15 13.5zM14.5 20a4 4 0 1 0 .1 0z" fill="currentColor" stroke-width="2"/>',
  arrow: '<path d="M24 6l14 33.5-14-7.3-14 7.3z" fill="currentColor" stroke-width="4"/>',
  'mouse-left': mouse('M22.7 6v14H12v-3c0-7 4-11 10.7-11z'),
  'mouse-right': mouse('M25.3 6v14H36v-3c0-7-4-11-10.7-11z'),
  look: '<path d="M24 11c-5.500 0-8.500 3.500-8.500 8.500v9c0 5 3 8.500 8.500 8.500s8.500-3.500 8.500-8.500v-9c0-5-3-8.500-8.500-8.500zM24 17.500v4.500" stroke-width="4.200"/><path d="M9 16.500L2.500 24 9 31.500zM39 16.500l6.500 7.500-6.500 7.500z" fill="currentColor" stroke-width="2.500"/>',
  'look-finger': '<path d="M20.500 27.500v-15c0-4.500 6.500-4.500 6.500 0V23l7 1.600c3 .7 4.300 2.500 4 5.500-.5 7-3.500 10.900-9.500 10.900-5 0-7.500-2-9.600-5.300l-4.700-7.700c-1.500-3 2-4.700 4-2.500z" fill="currentColor" stroke-width="2"/><path d="M12 6.500L5 13.500l7 7zM36 6.500l7 7-7 7z" fill="currentColor" stroke-width="2.500"/>',
  whole: '<path d="M7 18V7h11M30 7h11v11M41 30v11H30M18 41H7V30" stroke-width="7"/>',
  view: '<path d="M5 14V6.500h8.500M34.500 6.500H43V14M43 34v7.500h-8.500M13.500 41.500H5V34" stroke-width="4.500"/><circle cx="24" cy="18" r="5.500" fill="currentColor" stroke-width="2"/><path d="M14 35.500c0-6.500 4-9 10-9s10 2.500 10 9z" fill="currentColor" stroke-width="3"/>',
  finger: '<path d="M18 27.5V10c0-5 7.5-5 7.5 0v11.5l9.5 2.2c3.7.9 5.5 3 5.2 6.8-.5 8-4.2 12-11.2 12-6 0-9-2-11.5-6l-6-9.5c-2-3.7 2.5-6 5-3z" fill="currentColor" stroke-width="2"/>',
  people: '<circle cx="17" cy="15" r="6.5" fill="currentColor" stroke-width="3"/><path d="M4.5 38.5c0-8 5-12 12.5-12s12.5 4 12.5 12z" fill="currentColor" stroke-width="4"/><path d="M31.5 9.5a6.5 6.5 0 0 1 0 11.5M36 27.5c5 1.5 7.5 5 7.5 11"/>',
} as const;

/** One soft light patch and one soft shade: the same on every thing. */
const lit = (d: string) => `<path d="${d}" fill="#fff" fill-opacity=".34" stroke="none"/>`;
const shade = (d: string) => `<path d="${d}" fill="#2b0f1c" fill-opacity=".26" stroke="none"/>`;
const HEART = 'M24 41.5C13 34 5.5 27 5.5 18.3 5.5 7.5 18.5 4.5 24 13c5.5-8.5 18.5-5.5 18.5 5.3 0 8.7-7.5 15.7-18.5 23.2z';

const THINGS = {
  health: `<path d="${HEART}" fill="#d9483b"/>${shade('M24 41.5c11-7.5 18.5-14.5 18.5-23.2 0-3.5-1.3-6.1-3.3-7.8C40 24 32 33 18.5 37.6z')}${lit('M10 19.5c-.7-6 3-9 7-8.8-3.5 1.3-5 4.3-4.6 9-.3 1.6-2.2 1.4-2.4-.2z')}`,
  stamina: `<path d="M13 7.5l13.5-1 1 13c1 3.5 4 5.5 9.5 6.5 5 1 7 4 6.5 9.5H7.5C7 27 13 21 13 7.5z" fill="#d99a3a"/><path d="M6.5 35h37.3l-.6 6H7.5z" fill="#5a3a30"/>${shade('M27 19.5c1 3.5 4.5 5.5 10 6.5 4.5 1 6.7 4 6.3 8.5H29c1-5-3-6.5-3-15z')}<path d="M20.5 17.5l7-1M20 23l8.5-1.5" stroke="#fbe8c3" stroke-width="3.2"/>${lit('M15.7 10l3.5-.3c.5 6-.6 11-3 14.3-2 .3-2.4-.7-1.8-2 1.2-3 1.5-7 1.3-12z')}`,
  fuel: `<path d="M29 16.5L35.5 6l7.5 4-6 11.5z" fill="#e9b04a"/><path d="M9.5 15.5l5-6.5H28l9.5 10.5V39a4 4 0 0 1-4 4h-21a4 4 0 0 1-4-4V18z" fill="#c9443a"/><path d="M15.5 16.5l2.5-3.5h7.5l3 3.5z" fill="#5a2024" stroke-width="2.6"/>${shade('M29 10.5l8.5 9.5V39a4 4 0 0 1-4 4h-6c4-8 4-20 1.5-32.5z')}<path d="M16 24.5l13.5 12.5M29.5 24.5L16 37" stroke="#f0c9a0" stroke-width="3.6"/>${lit('M10.8 21c0-1.5 2.5-1.5 2.5 0v9c0 1.5-2.5 1.5-2.5 0z')}`,
  battery: `<path d="M11 8h8v7h-8zM29 8h8v7h-8z" fill="#c8bcb0"/><path d="M5.5 14.5h37v8h-37z" fill="#e9b04a"/><path d="M7 22h34v17.5a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3z" fill="#4d5a78"/>${shade('M35 14.5h7.5v7.8H41v17.2a3 3 0 0 1-3 3h-7c4-7 4.5-17 4-28z')}<path d="M26.5 24.5l-7 8h4.5l-2 7.5 8-9.5h-5z" fill="#ffd978" stroke-width="2"/>${lit('M8.5 17c0-1 7.5-1 7.5 0s-7.5 1.5-7.5 0z')}`,
  propeller: `<path d="M24 23C14 21 10 13 14.5 7S28 5 27.5 21z" fill="#d8a44c"/><path d="M25 22c5-9 14-12 18-6s-1 14-17 11z" fill="#c78f3c"/><path d="M26 25c6 7.5 6.5 16-.5 18s-13-6-4-19z" fill="#d8a44c"/><path d="M22 25.5C14 33 6 33.5 4.5 27S11 17.5 24 22z" fill="#b57d33"/>${lit('M16.5 10c1.5-2.7 4-2.5 5-1-2.5.5-3.3 2-3.5 4.5-.2 1.7-2.7-.8-1.5-3.5z')}<circle cx="24.5" cy="24" r="6" fill="#6b4a3c"/><circle cx="23.5" cy="22.5" r="1.8" fill="#c89a78" stroke="none"/>`,
  boat: `<path d="M22 27V6" stroke-width="7"/><path d="M22 27V6" stroke="#a5704a" stroke-width="2.6"/><path d="M25.5 7.5C34 11 38 17 38.5 24.5H25.5z" fill="#f0e0bd"/><path d="M18.5 11C13 14.5 10.5 19 10 24.5h8.5z" fill="#d9c49a"/><path d="M4.5 26.5c13 3 26 3 39 0-1 9-5 14.5-10 14.5h-18C10 41 5.5 35.5 4.5 26.5z" fill="#a34a34"/>${shade('M43.5 26.5c-1 9-5 14.5-10 14.5h-9c7-2 11-7 12.5-13.3z')}<path d="M8 32.5c11 2.3 21 2.3 32 0" stroke="#f0e0bd" stroke-width="2.6"/>`,
  coconut: `<path d="M24 5.5c11 0 19 7.5 19 18.5S35 42.5 24 42.5 5 35 5 24 13 5.5 24 5.5z" fill="#7d4f38"/>${shade('M36 9.5c4.5 3.5 7 8.5 7 14.5 0 11-8 18.5-19 18.5-4 0-7.5-1-10.5-2.7C32 38 38 26 36 9.5z')}<g fill="${EDGE}" stroke="none"><ellipse cx="18.5" cy="17" rx="2.9" ry="3.5"/><ellipse cx="28.5" cy="15.5" rx="2.9" ry="3.5"/><ellipse cx="25" cy="24" rx="3.3" ry="3.9"/></g>${lit('M9.5 21c.5-5 3-8.5 6.5-10.3 1.8-.6 2.5 1 1 2.1-3 2-4.3 4.7-4.8 8.3-.4 1.7-2.8 1.5-2.7-.1z')}`,
  fish: `<path d="M34 24l9.5-10.5c1.5 7 1.5 14 0 21z" fill="#4d7690"/><path d="M19 12.5c4-6 10-6 13-3.5l-1 6z" fill="#4d7690"/><path d="M4.5 25C9 15.5 16 11.5 23.5 11.5 31 11.5 36 17 39 24c-3 7.5-8.5 13-16 13S9 33.5 4.5 25z" fill="#79a7ba"/>${shade('M39 24c-3 7.5-8.5 13-16 13-6 0-11-2-15-7 13 3 23 1 31-6z')}<path d="M19.5 14.5c3.5 6 3.5 13 0 20" stroke-width="2.6"/><circle cx="12.7" cy="22.5" r="2.5" fill="${EDGE}" stroke="none"/><path d="M27 21c1.5 2 1.5 5 0 7M32 21c1.3 2 1.3 4.3 0 6" stroke-width="2.4"/>`,
  bandage: `<path d="M8 17c0-6 7-9.5 15-9.5S38 11 38 17v15c0 6-7 9.5-15 9.5S8 38 8 32z" fill="#efe0c2"/><path d="M36.5 34.5l7.5 4-3 5-13-2.5z" fill="#e0cba4"/>${shade('M38 17v15c0 6-7 9.5-15 9.5-2 0-4-.2-5.7-.7C28 38 31 30 31 22z')}<ellipse cx="23" cy="17" rx="15" ry="9" fill="#f8edd6"/><ellipse cx="23" cy="17" rx="5.5" ry="3.2" fill="#b99c78"/><path d="M12 30.5h9M16.5 26v9" stroke="#d9483b" stroke-width="4.5"/>`,
  light: `<path d="M16 12c0-10 16-10 16 0" stroke-width="7"/><path d="M16 12c0-10 16-10 16 0" stroke="#9a7a62" stroke-width="2.6"/><path d="M12.5 20h23l1 18h-25z" fill="#ffd978"/><path d="M24 22.5c4 4 5 6 5 8.5a5 5 0 0 1-10 0c0-2.5 1-4.5 5-8.5z" fill="#fff6d2" stroke="#ef9a3a" stroke-width="2.4"/><path d="M12.5 12h23l3 8h-29zM10.5 37.5h27l1.5 5.5h-30z" fill="#6b4a3c"/><path d="M13 20.5l-.7 17M35 20.5l.7 17" stroke-width="3.6"/>${lit('M14.5 14h8l-.5 2h-8.5z')}`,
  totem: `<path d="M8 43.5l-1.5-28C7 8 15 4.5 24 4.5S41 8 41.5 15.5l-1.5 28z" fill="#8f7c80"/>${shade('M41.5 15.5l-1.5 28H27c7-9 8.5-22 7-37 4.5 1.7 7.2 4.7 7.5 9z')}<path d="M6.5 17C6 8.5 14 4 24 4s18.5 4.5 17.5 13c-1.5 4-5 3.8-6.5.5-2 5-6 4.5-7.5 0-2 3.5-6 3.5-7.5-.2-1.5 5.7-6 5.7-7.5 1-1.5 2.7-5 2.5-6-1.3z" fill="#7f9147"/>${lit('M11.5 12c2-3 5-4.3 8.5-4.8 1.5 0 1.5 1.5 0 2-3 .6-5 1.8-6.5 4-1 1-2.7 0-2-1.2z')}<g fill="${EDGE}" stroke="none"><ellipse cx="16.5" cy="26" rx="4" ry="4.5"/><ellipse cx="31.5" cy="26" rx="4" ry="4.5"/><path d="M13.5 39.5c1-6.5 20-6.5 21 0z"/></g><path d="M18 36.5h3.5v3H18zM26 36h3.5v3.5H26z" fill="#efe0c2" stroke="none"/>`,
  // The killer's, whichever of them it will be.
  mask: `<path d="M24 3.5c11 0 17.500 6.500 17.500 17 0 13-7 24-17.500 24S6.500 33.500 6.500 20.500c0-10.500 6.500-17 17.500-17z" fill="#efe0c2"/>${shade('M41.500 20.500c0 13-7 24-17.500 24-2 0-4-.4-5.700-1.200C31 38 36 24 32.500 5.600c5.800 2.500 9 7.700 9 14.900z')}<g fill="${EDGE}" stroke="none"><path d="M10.500 17.500l11.500 5.800c-.6 5-9.800 5.500-11.500-5.800zM37.500 17.500L26 23.300c.6 5 9.800 5.500 11.500-5.800z"/><path d="M13.500 31.500l4 1.800 3-1.300 3.500 1.800 3.500-1.800 3 1.300 4-1.800c-1.500 5.700-5.500 8.700-10.500 8.700s-9-3-10.500-8.700z"/></g><path d="M20 5.500l4 8 4-8z" fill="#b8352c" stroke="none"/>`,
  dice: `<path d="M24 4l17 8.500v20L24 44 7 32.500v-20z" fill="#efe0c2"/>${shade('M24 21.500l17-9v20L24 44z')}<path d="M7.500 13L24 21.500 40.500 13M24 21.500V43" stroke-width="2.600"/><g fill="${EDGE}" stroke="none"><ellipse cx="24" cy="12.800" rx="3.600" ry="2.200"/><ellipse cx="12.500" cy="22.500" rx="2.200" ry="3"/><ellipse cx="18.500" cy="33" rx="2.200" ry="3"/><ellipse cx="29.500" cy="25.500" rx="2" ry="2.800"/><ellipse cx="32.700" cy="29" rx="2" ry="2.800"/><ellipse cx="36" cy="32" rx="2" ry="2.800"/></g>`,
} as const;

export type SignName = keyof typeof SIGNS;
export type ThingName = keyof typeof THINGS;
export type IconName = SignName | ThingName;
export const SIGN_NAMES = Object.keys(SIGNS) as SignName[];
export const THING_NAMES = Object.keys(THINGS) as ThingName[];

/** Signs written with the same brush as the letters (tools/board/letters.py). */
const PAINTED: Partial<Record<IconName, string>> = { left: '\ue000', right: '\ue001', sound: '\ue002', mic: '\ue003', invite: '\ue004', done: '\ue005' };

/** A picture as markup. It is as tall as `--icon`, or 1.35 times the letters beside it. */
export function icon(name: IconName): string {
  if (PAINTED[name]) return `<i class="ui-icon painted" aria-hidden="true">${PAINTED[name]}</i>`;
  const thing = name in THINGS;
  const inside = thing ? THINGS[name as ThingName] : SIGNS[name as SignName];
  return `<svg class="ui-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="${thing ? EDGE : 'currentColor'}" stroke-width="${thing ? 3.6 : 5.4}" stroke-linejoin="round" stroke-linecap="round">${inside}</g></svg>`;
}

// --- Parts that need a script ------------------------------------------------------------------------------

/**
 * A room code on one plank. With an `<input>` inside `box` people type on it: the input stays the real
 * one, so pasting, forms and `input` events work as always. Without one it shows a code. Call `show` after setting the value by hand.
 */
export function slots(box: HTMLElement, count = 5): { show(code?: string): void } {
  const input = box.querySelector('input');
  box.classList.add('slots');
  const tiles = Array.from({ length: count }, () => document.createElement('i'));
  for (const t of tiles) t.setAttribute('aria-hidden', 'true');
  box.prepend(...tiles);
  const show = (code = input?.value ?? '') => {
    if (!input) { box.setAttribute('role', 'img'); box.setAttribute('aria-label', [...code].join(' ')); }
    tiles.forEach((t, i) => {
      const letter = code[i] ?? '';
      if (t.textContent !== letter) { t.textContent = letter; t.classList.toggle('new', !!letter); }
      t.classList.toggle('none', !letter);
      t.classList.toggle('at', !!input && i === Math.min(code.length, count - 1));
    });
  };
  input?.addEventListener('input', () => { box.classList.remove('wrong'); show(); });
  input?.addEventListener('invalid', () => box.classList.add('wrong'));
  show();
  return { show };
}

/** Keeps the lit part of a slider behind its knob. Call `show` after setting the value by hand. */
export function range(input: HTMLInputElement): { show(): void } {
  const show = () => {
    const [low, high] = [Number(input.min || 0), Number(input.max || 100)];
    input.style.setProperty('--at', String((Number(input.value) - low) / (high - low)));
  };
  input.addEventListener('input', show);
  show();
  return { show };
}

/** Wag something that was refused. */
export function shake(what: HTMLElement): void {
  what.classList.remove('shake');
  void what.offsetWidth;
  what.classList.add('shake');
}

/** A clear tap beside a board: down and up again there. Not a finger that rolls it, and not one that slips off a button. */
export function beside(box: EventTarget, close: () => void): void {
  let down = false;
  box.addEventListener('pointerdown', (e) => void (down = e.target === box && !(e as PointerEvent).button));
  box.addEventListener('pointercancel', () => void (down = false));
  box.addEventListener('click', (e) => {
    if (down && e.target === box) close();
    down = false;
  });
}

/** A board higher than the window: what goes on below fades out under an arrow, until the end is reached. */
export function deeper(box: HTMLElement): void {
  const sign = Object.assign(document.createElement('div'), { className: 'deeper', hidden: true, innerHTML: '<i></i>' });
  box.append(sign);
  const show = () => void (sign.hidden = box.scrollHeight - box.scrollTop - box.clientHeight < 14);
  box.addEventListener('scroll', show, { passive: true });
  if (!globalThis.ResizeObserver) return;
  const size = new ResizeObserver(show);
  for (const e of [box, ...box.querySelectorAll('.board')]) size.observe(e);
}
