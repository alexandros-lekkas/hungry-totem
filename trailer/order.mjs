/**
 * The film's order, which is also its storyboard. Lengths are in beats of the music, 0.52 s each.
 *   node trailer/order.mjs            checks that every picture is there and writes out/cut.json
 *   node trailer/order.mjs --sheet    and draws storyboard.jpg, one picture a shot
 *   node trailer/order.mjs --sound    writes out/cut.json without any picture, enough for the sound
 *   node trailer/order.mjs --list     only prints the shots and when they begin
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url)), FRAMES = `${HERE}out/frames`, FPS = 24, BEAT = 0.52;
/** The last note rings through this many more pictures. */
const HOLD = 29;
/** Shot, take, the first of the take's pictures that the film shows, beats, what one sees, and: `word` a line of poster/words.txt, `lift` opens a dark picture a little, `crop` shows a part of it (ffmpeg's crop). S: story, scenes/. P: play, play.mjs. */
export const LIST = [
  ['S1', 's1', 14, 4, 'The pier. One runs for their life, the hood right behind.'],
  ['P1', 'p1d', 13, 2, 'The same run as the player, and a leap into the boat.'],
  ['P3', 'p3c', 15, 2, 'Four at the fire, everybody dances differently.', { word: 'night' }],
  ['P4', 'p4c', 9, 3, 'The propeller comes out of the ground and is carried off at a run.'],
  ['P6', 'p6b', 5, 3, 'The last of three drums turns, the gate goes up, there lies the part.'],
  ['P5', 'p5k', 0, 3, 'Down the pier with the battery and into the boat.', { word: 'boat' }],
  ['S2', 's2', 18, 5, 'At the fire they point at each other, one after the other.', { word: 'killer' }],
  ['PK', 'pk6', 9, 2, 'Through the killer’s eyes: two run away, one looks back, the blow lands.'],
  ['P7', 'p7c', 0, 4, 'He comes out of the sea behind the one who carries the battery.', { lift: 1.08 }],
  ['P13', 'p13d', 9, 3, 'In the barrel, while the killer walks past.', { lift: 1.22 }],
  ['P8', 'p8g', 6, 4, 'A coconut in the face of the hood. He takes his time to fall.', { lift: 1.15, crop: 'iw/1.3:ih/1.3:iw*0.12:ih*0.2' }],
  ['S3', 's3', 18, 5, 'The Clown’s double. Poof: two strong men. Which one?'],
  ['P9', 'p9a', 3, 2, 'The hammer comes down where the player just stood.'],
  ['P12', 'm4d', 8, 4, 'A quiet path. The bush beside it has eyes, and stands up.', { lift: 1.25 }],
  ['P10', 'p10o', 10, 4, 'He runs straight at the player. The musket, at the last moment.'],
  ['P11', 'p11e', 28, 3, 'A burning keg rolls to the player’s feet. Too late.'],
  ['S4', 's4', 34, 6, 'The head’s offer. A heart. Green eyes.'],
  ['S5', 's5', 20, 5, 'On the pier: the friend waves, the seller points, the hood rises behind.', { word: 'sale' }],
  ['P19', 'p19e', 66, 4, 'The boat leaves without them, the seller in it.'],
  ['S6', 's6', 14, 5, 'The boat leaves with the seller, green thumb up.'],
  ['P20', 'p20c', 12, 3, 'Left on the pier with the killer, who bows. Then a dance.'],
  ['S7', 's7', 22, 7, 'The head comes up beside the boat and eats the seller.'],
  ['T', 'title', 0, 3, 'The title: shut, burp, embers.'],
  ['P21', 'p21b', 2, 2, 'A dive into the strong man at the fire.', { word: 'friends' }],
  ['P22', 'p22b', 12, 2, 'Down a slope at full speed, one falls over.', { word: 'browser' }],
  ['P23', 'p23a', 3, 3, 'A run and a leap into the water.', { word: 'free' }],
  ['P24', 'p24i', 8, 6, 'Everybody dances, the killer too.', { word: 'url' }],
];
const pad = (n) => String(n).padStart(4, '0'), edge = (beats) => Math.round(beats * BEAT * FPS), has = (n) => process.argv.includes(`--${n}`);
let beats = 0; const shots = [], words = [], missing = [], close = [];
for (const [shot, take, first, n, what, { word, lift, crop } = {}] of LIST) {
  const a = edge(beats), b = edge(beats + n) + (LIST.at(-1)[0] === shot ? HOLD : 0), last = first + b - a - 1, at = +(a / FPS).toFixed(3); beats += n;
  if (has('list')) console.log(at.toFixed(2).padStart(5), ((b - a) / FPS).toFixed(2), shot.padEnd(3), take.padEnd(6), what);
  const have = new Set(existsSync(`${FRAMES}/${take}`) ? readdirSync(`${FRAMES}/${take}`).map(parseFloat) : []), gone = [];
  for (let i = first; i <= last; i++) if (!have.has(i)) gone.push(i);
  if (gone.length) missing.push(`${shot} ${take}: ${have.size ? `without ${gone.length} of its pictures, the first is ${gone[0]}` : 'not drawn'}`);
  if (crop) close.push([take, first, last, crop]);
  // Words change with the picture, not between two. The last ones cut hard, like what is under them.
  if (word) { const hard = ['friends', 'browser', 'free', 'url'].includes(word); words.push({ name: word, from: (a + (hard ? 0 : 3) - 0.25) / FPS, to: (b - 0.75) / FPS, fadeIn: hard ? 0 : 0.15, fadeOut: hard ? 0 : 0.1 }); }
  shots.push({ shot, take: take + (crop ? '-close' : ''), in: first / FPS, sec: (b - a) / FPS, at, pictures: [first, last], ...(lift ? { lift } : {}) });
}
if (has('list')) { console.log(((edge(beats) + HOLD) / FPS).toFixed(2), 's'); process.exit(0); }
if (missing.length && !has('sound')) { console.log(missing.join('\n')); process.exit(1); }
mkdirSync(`${HERE}out`, { recursive: true });
writeFileSync(`${HERE}out/cut.json`, JSON.stringify({ shots, words, fades: [] }, null, 1)); console.log(shots.length, 'shots', ((edge(beats) + HOLD) / FPS).toFixed(2), 's');
if (has('sound')) process.exit(0);
for (const [take, a, b, crop] of close) {
  const to = `${FRAMES}/${take}-close`; rmSync(to, { recursive: true, force: true }); mkdirSync(to);
  execFileSync('ffmpeg', ['-v', 'error', '-start_number', String(a), '-i', `${FRAMES}/${take}/%04d.jpg`, '-frames:v', String(b - a + 1), '-vf', `crop=${crop},scale=1920:1080:flags=lanczos,setsar=1`, '-pix_fmt', 'yuvj444p', '-q:v', '1', '-qmin', '1', '-start_number', String(a), `${to}/%04d.jpg`]);
}
if (has('sheet')) execFileSync('montage', [...shots.flatMap((s) => ['-label', s.shot, `${FRAMES}/${s.take}/${pad(Math.round(s.pictures[0] * 0.4 + s.pictures[1] * 0.6))}.jpg`]), '-tile', '5x', '-geometry', '384x216+6+6', '-background', '#0b0f12', '-fill', '#cfc8b8', '-quality', '86', `${HERE}storyboard.jpg`]);
