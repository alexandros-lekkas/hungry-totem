/**
 * Every small picture on the HUD. Things and people are portraits of the game's own models (public/art, see
 * tools/hudthings.mjs). Landmarks and signs are drawn by hand as SVG on a 48 by 48 grid: chunky, rounded, a dark outline.
 */
import { act } from './acts';
import { mapSign } from './map-icons';

const INK = '#0c151d';
const wrap = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="96" height="96" aria-hidden="true"><g stroke="${INK}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" fill="none">${inside}</g></svg>`;
/** One flat shape in the colour of the text around it. */
const plain = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><g stroke="currentColor" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round" fill="none">${inside}</g></svg>`;

const palm = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M22 44c1-10 2-16 1-24h5c0 9 0 16 1 24z" fill="#a8693d"/><path d="M25 21c-2-7-9-10-17-6 5 0 7 2 9 5-6 0-9 4-9 10 3-5 8-8 17-9zM25 21c2-7 9-10 17-6-5 0-7 2-9 5 6 0 9 4 9 10-3-5-8-8-17-9z" fill="#7fa84f"/><path d="M25 21c-5-6-4-12 1-16 4 4 4 10-1 16z" fill="#97bf5e"/></g>`;

/** An ear with a filled hollow and a lobe: drawn in lines alone it looked like a racetrack. */
const EAR = '<g transform="translate(2.200 0)"><path d="M17 20C15.500 10 21.500 4 29 4c9.500 0 15 7 14 16-.8 7-5.500 9.500-8 14-2 3.700-3.200 10-9.500 10-4.700 0-7.500-3.500-6.800-8 .4-2.700 1.200-4.500.6-7.500-.6-3-1.900-5-2.300-8.500z" fill="#f0b48a"/><path d="M23.500 20.500c-1-6 2.200-9.500 6.200-9.500 4.800 0 7.800 3.700 7 8.500-.7 4-4 5.500-5.800 8.500-1.200 2-2 4.500-4 4.500-2.400 0-2.400-2.800-1.600-4.700.7-1.700-.2-2.300-.6-3.300-.4-1.200-1-2.500-1.200-4z" fill="#8c4632" stroke="none"/><path d="M28.500 17c3-1.500 5 .8 3.800 3.200-.8 1.700-2.300 2.500-3 4.300" stroke="#f0b48a" stroke-width="2.600"/></g><path d="M9 14c-3 6-3 13 0 19" stroke-width="8"/><path d="M9 14c-3 6-3 13 0 19" stroke="#ffb25e" stroke-width="4"/>';

const DRAWN = {
  // States
  mask: '<path d="M5 19c7-6 31-6 38 0-1 11-8 15-14 12l-5-4-5 4C13 34 6 30 5 19z" fill="#f3e6ff"/><g fill="#24161a" stroke="none"><ellipse cx="15.5" cy="22" rx="4" ry="3"/><ellipse cx="32.5" cy="22" rx="4" ry="3"/></g>',
  /** A crate in the air, thrown by nobody. */
  hurl: '<path d="M4 20h9M3 30h8M7 40h8" stroke="#d7ebf5" stroke-width="5.5"/><g transform="rotate(-18 30 23)"><path d="M18 11h24v24H18z" fill="#f3bf78"/><path d="M18 18h24M18 28h24M23 11v24M37 11v24" stroke-width="2.2"/></g>',
  ghost: '<path d="M9 42V22a15 15 0 0 1 30 0v20l-5-4-5 4-5-4-5 4-5-4z" fill="#d7ebf5"/><g fill="#0c151d" stroke="none"><ellipse cx="18.5" cy="23" rx="2.8" ry="4"/><ellipse cx="29.5" cy="23" rx="2.8" ry="4"/></g>',
  moon: '<circle cx="24" cy="24" r="18" fill="#e2574a"/><g fill="#b93b38" stroke="none"><circle cx="18" cy="19" r="4.2"/><circle cx="30" cy="28" r="5"/><circle cx="29" cy="14.5" r="2.4"/><circle cx="18" cy="32" r="2.6"/></g><path d="M10 20c1.5-4.5 4-7 8-8.5" stroke="#ffb09c" stroke-width="2.8"/>',
  /** The red moon: his long steps. */
  swift: '<path d="M5 8h11l12 16-12 16H5l12-16z" fill="#e2574a"/><path d="M21 8h11l12 16-12 16H21l12-16z" fill="#ffd772"/>',
  snake: '<path d="M8 39h22c10 0 10-10 1-10H20c-9 0-9-11 0-11h7" stroke-width="10.5"/><path d="M8 39h22c10 0 10-10 1-10H20c-9 0-9-11 0-11h7" stroke="#a97be6" stroke-width="5.4"/><path d="M25 12.5c0-4 4-6 9-6s9 3 9 7-4 7-9 7-9-3-9-8z" fill="#a97be6"/><circle cx="35.5" cy="12" r="2" fill="#fff" stroke="none"/><path d="M43 14l3.5-1.5" stroke="#e0645a" stroke-width="2.2"/>',
  hunter: '<path d="M4 44c0-8 4-13 9-15C10 16 15 5 24 4c9 1 14 12 11 25 5 2 9 7 9 15z" fill="#8c5a40"/><path d="M15 24c0-8 3.5-13 9-13s9 5 9 13c0 5-3.5 8.5-9 8.5S15 29 15 24z" fill="#0a0d12"/><g fill="#fff" stroke="none"><ellipse cx="20" cy="22" rx="2.1" ry="3.2"/><ellipse cx="28" cy="22" rx="2.1" ry="3.2"/></g><path d="M10 40l26-9" stroke="#d9a35a" stroke-width="4"/>',
  // Landmarks
  Campfire: '<path d="M8 41l32-9M40 41L8 32" stroke-width="8.5"/><path d="M8 41l32-9M40 41L8 32" stroke="#a8693d" stroke-width="3.6"/><path d="M24 4c2 7 11 11 11 20 0 6-5 10-11 10s-11-4-11-10c0-4 2-6 4-9 1 3 2 4 4 5 1-6 0-10 3-16z" fill="#f0893b"/><path d="M24 20c1 4 5 5 5 9 0 3-2 5-5 5s-5-2-5-5c0-4 4-5 5-9z" fill="#ffd772" stroke="none"/>',
  'Old Dock': '<path d="M24 14v28M14 21h20" stroke-width="8"/><path d="M6 29c1 9 8 13 18 13s17-4 18-13" stroke-width="8.5"/><circle cx="24" cy="9.5" r="5" stroke-width="7.5"/><g stroke="#efe6d2" stroke-width="3.6"><circle cx="24" cy="9.5" r="5"/><path d="M24 15v27M14 21h20M6 29c1 9 8 13 18 13s17-4 18-13"/></g>',
  Lighthouse: '<path d="M17 17h14l4 26H13z" fill="#f3ead8"/><path d="M15.8 25h16.4l1 6.5H14.8zM14 37.5h20l.8 5.5H13.2z" fill="#d04a3c" stroke="none"/><path d="M17 17h14l4 26H13z"/><rect x="17" y="9" width="14" height="8" fill="#ffd772"/><path d="M15 9l9-6 9 6z" fill="#d04a3c"/><path d="M10 13L4 10M38 13l6-3" stroke="#ffd772" stroke-width="3"/>',
  'Fishing Village': '<path d="M9 22h30v20H9z" fill="#c98a52"/><path d="M4 24L24 7l20 17-4 3L24 14 8 27z" fill="#7d4a33"/><path d="M20 42V31h8v11z" fill="#ffd772"/>',
  Circus: '<path d="M7 22h34l-2 20H9z" fill="#f3ead8"/><path d="M14 22h7l-1 20h-7zM27 22h7l1 20h-7z" fill="#d04a3c" stroke="none"/><path d="M7 22h34l-2 20H9z"/><path d="M24 9c4 6 11 9 20 13H4c9-4 16-7 20-13z" fill="#d04a3c"/><path d="M24 10V3l8 3-8 3" fill="#ffd772"/>',
  'Old Hotel': '<path d="M9 14h30v28H9z" fill="#8a76a8"/><path d="M6 14l5-8h26l5 8z" fill="#5d4c78"/><g fill="#ffd772" stroke-width="1.8"><path d="M14 19h5v6h-5zM21.5 19h5v6h-5zM29 19h5v6h-5zM14 30h5v6h-5zM29 30h5v6h-5z"/></g><path d="M21 42V31h6v11z" fill="#3d2f52" stroke-width="2"/>',
  'Radio Tower': '<path d="M24 15L13 43M24 15l11 28M18 30h12M15 37h18M19 30l14 8M29 30l-14 8" stroke-width="6.5"/><path d="M24 15L13 43M24 15l11 28M18 30h12M15 37h18" stroke="#c3d0d6" stroke-width="2.8"/><circle cx="24" cy="12" r="4" fill="#e2574a"/><path d="M14 5c-3 4-3 10 0 14M34 5c3 4 3 10 0 14" stroke="#efe6d2" stroke-width="3"/>',
  'Cargo Ship': '<path d="M4 27h40l-6 16H11z" fill="#a34a38"/><path d="M11 27V17h13v10z" fill="#e8dfc8"/><path d="M27 27V6h8v21z" fill="#3a4a4c"/><path d="M27 11h8v5h-8z" fill="#e0b458" stroke-width="1.6"/>',
  Observatory: '<path d="M9 27h30v16H9z" fill="#d8d0bc"/><path d="M6 28a18 18 0 0 1 36 0z" fill="#6f8a86"/><path d="M22 21L39 5l5 5-17 16z" fill="#e0b458"/><path d="M20 43V33h8v10z" fill="#3a4a4c" stroke-width="2"/>',
  Ruins: '<path d="M7 16h8v26H7zM33 16h8v26h-8z" fill="#a08a86"/><path d="M4 8h40v9H4z" fill="#b9a49e"/><path d="M4 8h40v4c-4 0-4 4-7 4s-3-3-6-3-3 5-6 5-4-5-8-5-4 3-7 3-3-3-6-3z" fill="#86a043" stroke-width="2"/>',
  'Palm Grove': palm(-1, 0, 1),
  Hospital: '<path d="M6 17h36v25H6z" fill="#dfeae6"/><path d="M4 17l4-8h32l4 8z" fill="#6fa8a0"/><path d="M24 21v14M17 28h14" stroke="#3f8f83" stroke-width="6"/>',
  Volcano: '<path d="M4 42l13-26h14l13 26z" fill="#6e4f55"/><path d="M17 16h14l3 6c-2 3-3 1-4 5s-3 3-4-1-3 4-5 2 0-4-3-4-3 0-4-2z" fill="#f0893b"/><path d="M20 10c-3-1-2-6 2-6 2-3 8-2 7 2 3 0 3 4 0 4" fill="#d9ccc8"/>',
  Swamp: '<path d="M14 40V18M24 40V12M34 40V20" stroke-width="5.5"/><path d="M14 40V18M24 40V12M34 40V20" stroke="#86a043" stroke-width="2.2"/><g fill="#a8693d"><rect x="10.5" y="10" width="7" height="14" rx="3.5"/><rect x="20.5" y="4" width="7" height="14" rx="3.5"/><rect x="30.5" y="12" width="7" height="14" rx="3.5"/></g><path d="M4 40c0-4 9-6 20-6s20 2 20 6-9 5-20 5S4 44 4 40z" fill="#5f8a6a"/>',
  'Beach Club': '<path d="M24 14l6 29" stroke-width="7"/><path d="M24 14l6 29" stroke="#efe6d2" stroke-width="2.8"/><path d="M4 26C4 12 14 4 25 5s19 9 18 19c-4-4-9-4-12 0-4-4-10-3-13 1-4-3-10-3-14 1z" fill="#f0ae4e"/><path d="M18 25c0-9 2-15 6-20 5 5 7 11 7 19-4-4-10-3-13 1z" fill="#f3ead8"/>',
  'Giant Totem': '<path d="M8 44V14c0-6 7-10 16-10s16 4 16 10v30z" fill="#9b8480"/><path d="M8 16C7 7 15 3 24 3s17 4 16 13c-3 3-6-1-9 1s-5-1-8 0-5 2-8 0-4 2-7-1z" fill="#86a043"/><g fill="#1b1a22" stroke-width="2"><circle cx="17" cy="25" r="4"/><circle cx="31" cy="25" r="4"/><path d="M15 38c1-5 17-5 18 0z"/></g>',
  Shipwreck: '<path d="M21 28L15 5" stroke-width="7"/><path d="M21 28L15 5" stroke="#a8693d" stroke-width="2.8"/><path d="M17 8l16 6-12 9z" fill="#dccfb4"/><path d="M4 23l9 4 5-3 5 5 5-4 5 5 9-3-6 14H11z" fill="#8a5636"/><path d="M4 42c4-3 7-3 11 0s7 3 11 0 7-3 11 0 5 2 7 0" stroke="#6fb0cf" stroke-width="3.4"/>',
  Campground: '<path d="M24 9L4 41h40z" fill="#d98a45"/><path d="M24 9l-8 32h16z" fill="#4a2c1c"/><path d="M24 9l-3-5M24 9l3-5" stroke-width="3"/>',
  Temple: '<path d="M4 43h40v-8h-6v-8h-6v-8h-6v-6h-4v6h-6v8h-6v8H4z" fill="#b9a49e"/><path d="M20 43V31h8v12z" fill="#2a2030" stroke-width="2.2"/><path d="M4 35h40v3c-3 0-3 3-6 2s-4-2-7-1M4 35v3c3 2 5 0 8 1" fill="#86a043" stroke="none"/><path d="M4 43h40v-8h-6v-8h-6v-8h-6v-6h-4v6h-6v8h-6v8H4z"/>',
  Chapel: '<path d="M8 25h32v18H8z" fill="#cdbfae"/><path d="M5 27l19-13 19 13z" fill="#6d4a5c"/><path d="M24 14V3M20 7h8" stroke-width="7"/><path d="M24 14V3M20 7h8" stroke="#ffd772" stroke-width="2.8"/><path d="M20 43v-7a4 4 0 0 1 8 0v7z" fill="#4a2c1c"/>',
  Waterfall: '<path d="M4 43V14c0-5 5-8 10-8h20c5 0 10 3 10 8v29z" fill="#6f7f78"/><path d="M16 6h16v33H16z" fill="#7cc4e0"/><path d="M21 10v20M27 14v18" stroke="#e4f6fb" stroke-width="2.6"/><path d="M8 42c0-5 5-6 8-4 2-4 8-4 10-1 4-3 8-1 8 2 4-1 6 1 6 3z" fill="#e4f6fb"/>',
  key: '<g stroke-width="11"><circle cx="14.500" cy="15" r="7.500"/><path d="M20 20.500L41 41M34 34l6-6M27.500 27.500l5-5"/></g><g stroke="#f0ae4e" stroke-width="5.600"><circle cx="14.5" cy="15" r="7.500"/><path d="M20 20.500L41 41M34 34l6-6M27.500 27.500l5-5"/></g><path d="M9.500 14a5.500 5.500 0 0 1 5-4.800" stroke="#ffe1a6" stroke-width="2.200"/>',
  // Tricks
  gift: '<path d="M8 22h32v20H8z" fill="#c9413a"/><path d="M5 14h38v9H5z" fill="#de5a4e"/><path d="M21 14h6v28h-6z" fill="#ffd772" stroke-width="2"/><path d="M24 14C14 14 11 9 14 6s9 1 10 8c1-7 7-11 10-8s0 8-10 8z" fill="#ffd772"/>',
  whisper: '<path d="M6 21C6 12 14 6 24 6s18 6 18 15-8 14-18 14c-2 0-4 0-6-.6L9 42l1.5-10C7.500 29 6 25 6 21z" fill="#a97be6"/><g fill="#0c151d" stroke="none"><circle cx="16" cy="21" r="2.6"/><circle cx="24" cy="21" r="2.6"/><circle cx="32" cy="21" r="2.6"/></g>',
  rowboat: '<path d="M15 28c0-8 4-11 9-11s9 3 9 11z" fill="#c8281e"/><circle cx="24" cy="9" r="6.5" fill="#f2c79a"/><path d="M3 28h42l-8 14H11z" fill="#a9794a"/><path d="M12 40L38 18" stroke-width="5"/>',
  radio: '<path d="M12 16L34 3" stroke-width="3.5"/><path d="M5 16h38v27H5z" fill="#6d7f52"/><circle cx="17" cy="30" r="7" fill="#f3ead8"/><path d="M29 24h9M29 30h9M29 36h9"/>',
  wrench: '<path d="M33 5a11 11 0 0 0-11 15L6 36l6 6 16-16A11 11 0 0 0 43 13l-7 6-6-1-1-6z" fill="#a9b4bd"/>',
  balloon: '<path d="M24 3c10 0 16 7 16 15 0 7-6 12-10 16H18C14 30 8 25 8 18 8 10 14 3 24 3z" fill="#d04a3c"/><path d="M24 3c5 3 7 8 7 15 0 7-2 12-4 16h-6c-2-4-4-9-4-16 0-7 2-12 7-15z" fill="#f3ead8" stroke-width="2.2"/><path d="M18 38h12v7H18z" fill="#a9794a"/>',
  flame: '<path d="M24 4c2 8 12 12 12 23 0 8-5 16-12 16s-12-8-12-16c0-6 3-9 6-13 1 4 2 6 4 7 1-6 0-11 2-17z" fill="#f0893b"/><path d="M24 24c1 4 5 6 5 11 0 4-2 6-5 6s-5-2-5-6c0-4 3-6 5-11z" fill="#ffd772" stroke="none"/>',
  cake: '<path d="M8 27h32v15H8z" fill="#f0a3a6"/><path d="M14 16h20v11H14z" fill="#f6dfc0"/><path d="M8 27h32v4c-3 5-6 5-8 0-2 6-6 6-8 0-2 6-6 6-8 0-2 5-6 5-8 0z" fill="#fff3df" stroke-width="2.2"/><path d="M24 16v-5" stroke-width="5"/><path d="M24 2c3 3 3 7 0 8-3-1-3-5 0-8z" fill="#ffd772" stroke-width="2"/>',
  place: '<path d="M24 44C14 32 9 26 9 19a15 15 0 0 1 30 0c0 7-5 13-15 25z" fill="#efe6d2"/><circle cx="24" cy="19" r="5.5" fill="#0c151d" stroke="none"/>',
  // For the pocket: one line a kind.
  umbrella: '<path d="M24 5C12 5 4 14 3 25c3-3 7-3 10 0 3-4 8-4 11 0 3-4 8-4 11 0 3-3 7-3 10 0C44 14 36 5 24 5z" fill="#d04a3c"/><path d="M24 5c-6 4-10 11-11 20 3-4 8-4 11 0 3-4 8-4 11 0-1-9-5-16-11-20z" fill="#f3ead8"/><path d="M24 25v14c0 6 8 6 8 0"/>',
  walkie: '<g transform="translate(3.5 0)"><path d="M14.500 17V5" stroke-width="9"/><path d="M14.500 17V5" stroke="#aab4bb" stroke-width="3.600"/><path d="M8 15h25v26a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#86a043" stroke-width="3"/><path d="M13.500 20.500h14v8h-14z" fill="#ffe1a6" stroke-width="2.400"/><path d="M14.500 34.500h12M14.500 39.500h12" stroke-width="3"/></g>',
  // My voice goes out of it.
  'walkie on': '<g transform="translate(-6 0)"><path d="M14.500 17V5" stroke-width="9"/><path d="M14.500 17V5" stroke="#aab4bb" stroke-width="3.600"/><path d="M8 15h25v26a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#86a043" stroke-width="3"/><path d="M13.500 20.500h14v8h-14z" fill="#ffe1a6" stroke-width="2.400"/><path d="M14.500 34.500h12M14.500 39.500h12" stroke-width="3"/></g><path d="M33.500 13c3 4 3 10 0 14M40 7.500c6 7 6 18 0 25" stroke-width="8.500"/><path d="M33.500 13c3 4 3 10 0 14M40 7.500c6 7 6 18 0 25" stroke="#ffc65c" stroke-width="4"/>',
  monkey: '<g fill="#7a4a30"><circle cx="11" cy="20" r="5.5"/><circle cx="37" cy="20" r="5.5"/><circle cx="24" cy="21" r="12.5"/></g><path d="M15 23c0-6 6-6 9-3 3-3 9-3 9 3 0 6-4 10-9 10s-9-4-9-10z" fill="#e9b685" stroke-width="2"/><g fill="#0c151d" stroke="none"><circle cx="20" cy="21.500" r="1.900"/><circle cx="28" cy="21.500" r="1.900"/></g><path d="M19.500 27c2.500 3 6.500 3 9 0" stroke-width="2.200"/><path d="M16 11h16l-1.500-8h-13z" fill="#c9413a"/><g fill="#ffd772"><path d="M3 39c0-6 5-9 10-9l6 12c-5 5-16 4-16-3z"/><path d="M45 39c0-6-5-9-10-9l-6 12c5 5 16 4 16-3z"/></g>',
  flare: '<path d="M7.500 40.500L30 18" stroke-width="14.500"/><path d="M7.500 40.500L30 18" stroke="#d8301f" stroke-width="8.600"/><path d="M8.500 32.500l7 7" stroke="#f3ead8" stroke-width="3.200"/><path d="M34.500 1.500l2.200 6 6-2.200-2.200 6 5.500 3.200-5.500 3 2.200 6-6-2.200-2.200 6-3-5.400-6 2.200 2.200-6-5.300-3.600 5.300-3-2.200-6 6 2.200z" fill="#ff9a3c" stroke-width="2.600"/><circle cx="34" cy="14.500" r="4.400" fill="#fff3c4" stroke="none"/>',
  /** A barrel that points at the sky, on its wheel. */
  cannon: '<g transform="rotate(-38 19 29)"><path d="M10 18h26v20H10a10 10 0 0 1 0-20z" fill="#c8402f"/><path d="M34 15h9v26h-9z" fill="#f0c75e"/></g><circle cx="18" cy="35" r="10" fill="#a8693d"/><circle cx="18" cy="35" r="3.600" fill="#f3ead8" stroke-width="2.400"/>',
  // The musket
  hive: '<path d="M24 2v6" stroke-width="7"/><path d="M17 6.500h14a5 5 0 0 1 4.500 7 5.500 5.500 0 0 1 5 9 5.500 5.500 0 0 1 0 10 5.500 5.500 0 0 1-5.500 8.500L24 45.500 13 41a5.500 5.500 0 0 1-5.500-8.500 5.500 5.500 0 0 1 0-10 5.500 5.500 0 0 1 5-9 5 5 0 0 1 4.500-7z" fill="#eda63a"/><path d="M13 14h22M8 23h32M8 32.500h32" stroke-width="2.800"/><circle cx="24" cy="32.500" r="6" fill="#3a2612"/>',
  coin: '<circle cx="24" cy="24" r="18" fill="#e9b44c"/><path d="M13 21h17l-5-6M35 27H18l5 6" fill="none" stroke-width="4"/>',
  drink: '<path d="M13 9l3-5h16l3 5v30l-3 5H16l-3-5z" fill="#35c4b5"/><path d="M13 9l3-5h16l3 5z" fill="#d7ebf5"/><path d="M27.500 12L16 27.500h7L20 40l13-16.500h-7z" fill="#ffe14d" stroke-width="2.600"/>',
  crackers: '<path d="M15 22c0-7 3-10 9-12M33 22c0-7-3-10-9-12" stroke-width="7"/><path d="M15 22c0-7 3-10 9-12M33 22c0-7-3-10-9-12" stroke="#f3ead8" stroke-width="2.600"/><g fill="#d8322b"><path d="M8 19l13 2-3.500 24-13-2z"/><path d="M40 19l-13 2 3.500 24 13-2z"/></g><path d="M7 26l13 2-.8 5.500-13-2zM41 26l-13 2 .8 5.500 13-2z" fill="#ffc65c" stroke-width="2.400"/><path d="M24 1l2.500 5.500L32 9l-5.500 2.500L24 17l-2.500-5.500L16 9l5.500-2.500z" fill="#ff9a3c" stroke-width="2.400"/>',
  musket: '<path d="M22 27L43 6" stroke-width="9"/><path d="M22 27L43 6" stroke="#8d9aa3" stroke-width="4"/><path d="M4 36l15-13 13-7 3 4-9 11-6 1-6 12c-5 1-9-3-10-8z" fill="#a8693d"/><path d="M19 32c1 5 5 6 8 3" stroke-width="2.6"/><path d="M20 21l-3-6 6 1 2 4z" fill="#e0ad55"/>',
  powder: '<path d="M7 9c0 21 13 34 29 34 5 0 6-6 2-8-9-4-13-13-13-26z" fill="#e8d5ae"/><path d="M5 5h22v7H5z" fill="#8a5636"/><path d="M36 35l7 1v7l-7-.500z" fill="#ffd772"/><path d="M13 18c2 9 7 15 14 18" stroke="#b99a68" stroke-width="2.4"/>',
  ball: '<circle cx="24" cy="24" r="18" fill="#aab4bb"/><path d="M14.500 19c2-4.500 5-6.500 9.500-6.500" stroke="#eef3f5" stroke-width="3.4"/>',
  'no ball': '<circle cx="24" cy="24" r="17" stroke-width="9.500"/><circle cx="24" cy="24" r="17" stroke="#8d9aa3" stroke-width="3.8"/>',
  ear: EAR,
  // The boat leaves without you.
  noseat: '<path d="M3 29h42l-7 14.500H10z" fill="#e39a45" stroke-width="2.2"/><path d="M27 29V3" stroke-width="3.6"/><path d="M26 3v23H4z" fill="#fff3dc" stroke-width="2.2"/><path d="M8 46L45 9" stroke-width="5.400"/><path d="M8 46L45 9" stroke="#ff3b2b" stroke-width="3.200"/>',
  noise: EAR,
  // A scream: wide open, and it carries.
  scream: '<path d="M4 24C4 13 10 6 17 6s13 7 13 18-6 18-13 18S4 35 4 24z" fill="#d8574a"/><path d="M9 24c0-7 3-12 8-12s8 5 8 12-3 12-8 12-8-5-8-12z" fill="#3a1016" stroke="none"/><path d="M10.500 17c1.300-3.300 3.500-5 6.500-5s5.200 1.700 6.500 5z" fill="#fff3dc" stroke="none"/><path d="M11 30c3-4 9-4 12 0-1.300 3.800-3.400 6-6 6s-4.700-2.200-6-6z" fill="#f08a86" stroke="none"/><path d="M35 15c3 5.500 3 12.500 0 18M41 9c5 9 5 21 0 30" stroke-width="8"/><path d="M35 15c3 5.500 3 12.500 0 18M41 9c5 9 5 21 0 30" stroke="#ffb25e" stroke-width="4"/>',
} as const;

const FLAT = {
  // A horn that blows.
  horn: '<path d="M5 20h9l17-11v30L14 28H5z" fill="currentColor" stroke-width="3"/><path d="M37 16c4 5 4 11 0 16M42 11c6 8 6 18 0 26" stroke-width="3.600"/>',
  turn: '<path d="M9 27a15.500 15.500 0 1 0 5-14.500M14 4v9h9" stroke-width="6"/>',
  wind: '<path d="M9 27a15.500 15.500 0 1 0 5-14.500M14 4v9h9" stroke-width="6"/>',
  // A bell, and a note. And two feet on a plate.
  ring: '<path d="M8 37h32c-5-4-5-9-5-15 0-8-4-13-11-13s-11 5-11 13c0 6 0 11-5 15z" fill="currentColor" stroke-width="2.400"/><path d="M24 4v5" stroke-width="5"/><circle cx="24" cy="41.500" r="4" fill="currentColor" stroke="none"/>',
  play: '<path d="M18 36V10l20-5v26" stroke-width="4.600"/><path d="M18 16l20-5" stroke-width="5"/><ellipse cx="13" cy="37" rx="6.500" ry="5" fill="currentColor" stroke="none"/><ellipse cx="33" cy="32" rx="6.500" ry="5" fill="currentColor" stroke="none"/>',
  weight: '<path d="M6 42h36" stroke-width="5"/><path d="M12 33h24" stroke-width="7"/><path d="M24 4v16M16 13l8 8 8-8" stroke-width="5"/>',
  push: '<path d="M10 36h28" stroke-width="5"/><path d="M24 8v17M16 18l8 8 8-8" stroke-width="5"/>',
  smudge: '<path d="M10 11c9-6 13 5 22-1M8 22c10-6 15 6 28 0M13 33c8-5 12 4 20 0" stroke-width="6.500"/><path d="M36 22v13M20 33v9" stroke-width="4"/>',
  pull: '<path d="M8 9h32M12 9c-1 10 1 17 0 25 8-5 14 4 24-1-1-8 1-15 0-24" /><path d="M24 17v17M17.500 28L24 35l6.500-7" stroke-width="4.400"/>',
  take: '<path d="M15 27V13a3 3 0 0 1 6 0v9-13a3 3 0 0 1 6 0v13-10a3 3 0 0 1 6 0v11-6a3 3 0 0 1 6 0v12c0 8-5 14-13 14-7 0-9-3-12-8l-6-9c-2-4 3-6 5-4z" fill="currentColor" stroke-width="1"/>',
  fist: '<path d="M9 21a6 6 0 0 1 6-6h17a7 7 0 0 1 7 7v7c0 7-5 12-12 12h-7C13 41 9 37 9 31z" fill="currentColor" stroke-width="1"/><g stroke="#13202a" stroke-width="2.6"><path d="M16.5 15.5v9M24 15.5v9M31.5 15.5v9M10 28h15a4 4 0 0 0 0-3.5"/></g>',
  swipe: '<path d="M12 6c-1 14 0 25 5 36M24 5c-1 14 0 26 5 38M36 6c-1 14 0 25 5 36" stroke-width="6.4" transform="rotate(24 24 24) translate(-2.5 0)"/>',
  waves: '<path d="M5 15c5-5 9-5 13 0s8 5 13 0 8-5 12 0M5 27c5-5 9-5 13 0s8 5 13 0 8-5 12 0M5 39c5-5 9-5 13 0s8 5 13 0 8-5 12 0" stroke-width="5"/>',
  claw: '<path d="M30 5v9c10 3 12 12 8 19-5 9-19 9-24-3" stroke-width="5.4"/><path d="M23 5h14" stroke-width="6.5"/>',
  jump: '<path d="M10 23L24 9l14 14M24 10v20M12 41h24"/>',
  breath: '<path d="M5 18h23a6.500 6.500 0 1 0-6.500-6.500M5 28h31a6.500 6.500 0 1 1-6.500 6.500M5 38h13" stroke-width="5"/>',
  drop: '<path d="M24 5v17M15 15l9 9 9-9M7 29v7a5 5 0 0 0 5 5h24a5 5 0 0 0 5-5v-7"/>',
  spark: '<path d="M8 40c10 2 15-3 14-10s3-11 9-11"/><path d="M33 5l2.6 8.4L44 16l-8.4 2.6L33 27l-2.6-8.4L22 16l8.4-2.6z" fill="currentColor" stroke-width="2"/>',
  lantern: '<path d="M17 12a7 7 0 0 1 14 0"/><path d="M13 14h22l3 7H10zM11 37h26v5H11z" fill="currentColor" stroke-width="2.4"/><path d="M14 22v14M34 22v14" stroke-width="3.4"/><path d="M24 24c3 3 4 4 4 6.5a4 4 0 0 1-8 0c0-2.5 1-3.5 4-6.5z" fill="currentColor" stroke="none"/>',
  hide: '<path d="M8 8l32 32M18 13c2-.7 4-1 6-1 13 0 20 12 20 12s-2 4-6.5 7.5M12 17c-5 3-8 7-8 7s7 12 20 12c2.5 0 5-.5 7-1.2"/>',
  eye: '<path d="M4 24s7-12 20-12 20 12 20 12-7 12-20 12S4 24 4 24z"/><circle cx="24" cy="24" r="5.5" fill="currentColor"/>',
  search: '<circle cx="21" cy="21" r="13"/><path d="M31 31l11 11" stroke-width="6.5"/>',
  plus: '<path d="M24 8v32M8 24h32" stroke-width="9"/>',
  tick: '<path d="M9 26l10 10 20-23" stroke-width="8"/>',
  lock: '<path d="M14 22v-6a10 10 0 0 1 20 0v6" stroke-width="5.500"/><path d="M9 22h30v20H9z" fill="currentColor" stroke-width="4"/><path d="M24 29v6" stroke="#13202a" stroke-width="5"/>',
  people: '<circle cx="16" cy="15" r="7" fill="currentColor" stroke-width="2"/><path d="M4 41c0-9 5-14 12-14s12 5 12 14z" fill="currentColor" stroke-width="3"/><circle cx="34" cy="15" r="6" fill="currentColor" stroke-width="2"/><path d="M34 27c6 0 10 5 10 14H34c0-6-1-9-4-12 1-1 2-2 4-2z" fill="currentColor" stroke-width="3"/>',
  free: '<path d="M18 6v7M30 6v7M9 14l-4-4M39 14l4-4M14 42V27a10 10 0 0 1 20 0v15"/>',
  door: '<path d="M27 8H12v32h15M22 24h20M34 15l9 9-9 9"/>',
  pause: '<path d="M16 11v26M32 11v26" stroke-width="8"/>',
  arrow: '<path d="M24 6l15 34-15-8-15 8z" fill="currentColor" stroke-width="2"/>',
  toss: '<path d="M6 38C10 20 22 12 34 14M27 7l9 7-8 8"/><circle cx="8" cy="40" r="4" fill="currentColor"/>',
  map: '<path d="M5 12l12-5 14 5 12-5v29l-12 5-14-5-12 5zM17 7v29M31 12v29" stroke-width="3.6"/>',
  next: '<path d="M8 24h30M27 12l12 12-12 12"/>',
  run: '<path d="M8 12l12 12L8 36M25 12l12 12-12 12"/>',
  mouse: '<path d="M24 4v15H11v-2A13 13 0 0 1 24 4z" fill="currentColor" stroke-width="1"/><rect x="11" y="4" width="26" height="40" rx="13" stroke-width="3.6"/>',
  mouse2: '<path d="M24 4v15h13v-2A13 13 0 0 0 24 4z" fill="currentColor" stroke-width="1"/><rect x="11" y="4" width="26" height="40" rx="13" stroke-width="3.6"/>',
  finger: '<path d="M19 27V10a4 4 0 0 1 8 0v13l9 2a5 5 0 0 1 4 5v3c0 6-4 11-11 11h-3c-5 0-8-3-10-6l-5-8c-2-4 3-6 5-4z" stroke-width="3.6"/>',
} as const;

/** Things that exist on the island look like themselves. */
const THINGS: Record<string, string> = {
  'fuel can': 'fuel', battery: 'battery', propeller: 'propeller', coconut: 'coconut', fish: 'fish', bandage: 'bandage',
  totem: 'totem', 'angry totem': 'totem-angry', 'shifty totem': 'totem-lies', 'angry shifty totem': 'totem-angry-lies', snare: 'snare', heart: 'heart', lost: 'lost', hook: 'hook',
  // Hollow, for what is still missing (tools/hudholes.py).
  'no fuel can': 'fuel-none', 'no battery': 'battery-none', 'no propeller': 'propeller-none', 'no heart': 'heart-none', 'no oil': 'oil-none',
  // Places that two people have to take: anybody. Whoever takes one has a head of their own, `head-0` to `head-7`.
  'no one': 'head-4-none', 'no other': 'head-0-none', oil: 'oil',
};
export const LOOKS = 8;
for (let i = 0; i < LOOKS; i++) THINGS[`head-${i}`] = `head-${i}`;
/** Somebody's head by itself, as a thing among things. */
export const head = (look: number) => `head-${((look % LOOKS) + LOOKS) % LOOKS}`;
/** People are named by their look, `face-0` to `face-7`, or by which killer they are. */
export const face = (look: number | string) => `face-${typeof look === 'number' ? ((look % LOOKS) + LOOKS) % LOOKS : look}`;
/** Names come from other browsers too, and these end up in markup. */
const FACE = /^face-[a-z0-9]{1,20}$/;
const MAPPED = { boat: 1, riddle: 1 };
const has = (list: object, name: string) => Object.hasOwn(list, name);
const file = (name: string) => (name === 'acts' ? '/art/acts-4.webp' : has(THINGS, name) ? `/art/thing-${THINGS[name]}.webp` : FACE.test(name) ? `/art/${name}.webp` : undefined);

/** Whether there is a picture of it. */
export const hasIcon = (name: string) => has(THINGS, name) || has(FLAT, name) || has(DRAWN, name) || has(MAPPED, name);
/** The picture as markup. Unknown names get a map pin, so a new landmark still shows. */
export function icon(name: string): string {
  // The boat is where everything goes: one sign for it, on the map, in the tray and over the water.
  // What keeps a cage shut looks the same behind its bars as over the house.
  if (has(MAPPED, name)) return mapSign(name);
  const src = file(name);
  if (src) return has(THINGS, name) ? `<img src="${src}" alt=""/>` : `<span class="person" style="background-image:url(${src})"></span>`;
  return has(FLAT, name) ? plain(FLAT[name as keyof typeof FLAT]) : wrap(has(DRAWN, name) ? DRAWN[name as keyof typeof DRAWN] : DRAWN.place);
}

/** One thing has one picture everywhere: the solid one from the signs in the world, and only what has none there is drawn flat. */
export const pic = (name: string): string => act(name) ?? icon(name);

const pictures = new Map<string, HTMLImageElement>();
/** The same picture for drawing on a canvas. It may take a moment to be ready. */
export function picture(name: string): HTMLImageElement {
  let image = pictures.get(name);
  if (!image) {
    image = new Image();
    image.src = file(name) ?? `data:image/svg+xml,${encodeURIComponent(icon(name))}`;
    pictures.set(name, image);
  }
  return image;
}
/** Fetch them before the match, so none appears late. */
export const fetchIcons = () => [...Object.keys(THINGS), ...Array.from({ length: LOOKS }, (_, i) => face(i)), 'acts'].forEach(picture);
