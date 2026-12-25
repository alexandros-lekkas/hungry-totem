// The states a match screen can be in, for tools/overlap.mjs. Each is set up on an open match, from the helpers in helpers.mjs.
const pals = "const [f, g] = t.world().players.filter((q) => q.id && q.role !== 'killer'); const k = t.sim().killer;";
const field = (more = '') => `(() => { const p = t.me(); const o = t.open(0, 0, 5); ${pals} t.put(p, o.x, o.z); t.aim(0, 0.05); ${more} })()`;
const near = (kind, more = '') => field(`const i = t.world().items.find((i) => i.kind === '${kind}'); t.drop(i, o.x, o.z + 1.5); t.aim(0, 0.5); ${more}`);
const boat = (more, far = 4.2) => `(() => { const p = t.me(); ${pals} const b = window.game().boat; const d = t.place('dock'); const l = Math.hypot(b.x - d.x, b.z - d.z); t.put(p, b.x - ((b.x - d.x) / l) * ${far}, b.z - ((b.z - d.z) / l) * ${far}, 0, { y: 1.3 }); t.aim(Math.atan2(b.x - d.x, b.z - d.z), 0.15); ${more} })()`;
// Inside the boat, looking out over the pier.
const aboard = 't.put(p, b.x, b.z, 0, { y: 0.3 }); t.aim(Math.atan2(d.x - b.x, d.z - b.z), 0.05);';
const talk = "t.sim().events.push({ type: 'tip', to: 0, text: `The battery? Look by the ${(t.place('lighthouse') ?? t.place('dock')).name}.`, about: 'battery', place: (t.place('lighthouse') ?? t.place('dock')).name });";
const news = (text) => `t.sim().events.push({ type: 'news', text: ${JSON.stringify(text)} });`;
const all = 't.sim().parts.forEach((i) => (i.holder = -2)); t.world().engine = 1;';
const hold = "i.holder = 0; p.carry = i.id;";
const still = 't.world().killerWait = 0; t.every(() => (k.stun = 1), 50);';
/** name: [role, set up, seconds to settle] */
export const MATCH = {
  walk: ['survivor', field(''), 9],
  news: ['survivor', field(news('Somebody took the propeller out of the boat'))],
  tip: ['survivor', field(talk)],
  both: ['survivor', field(`${news('The Fisherman is awake')} ${talk} p.food = 2; p.hp = 2;`)],
  item: ['survivor', near('coconut')],
  chain: ['survivor', near('fuel can', 'i.stuck = 8;')],
  pull: ['survivor', near('propeller', 'i.stuck = 4;')],
  hide: ['survivor', `(() => { const p = t.me(); const h = window.game().hides.find((h) => h.kind === 'bush'); t.put(p, h.x, h.z - 1.8); t.aim(0, 0.2); })()`],
  hidden: ['survivor', `(() => { const p = t.me(); ${pals} const n = window.game().hides.findIndex((h) => h.kind === 'bush'); const h = window.game().hides[n]; t.put(p, h.x, h.z); p.hiding = n; t.put(k, h.x + 5, h.z + 4, 3); ${still} })()`],
  carry: ['survivor', field(`const i = t.sim().parts.find((i) => i.kind === 'battery'); ${hold} p.food = 1;`)],
  totem: ['survivor', field(`const i = t.sim().totem; ${hold} p.food = 2; ${talk}`)],
  fit: ['survivor', boat(`const i = t.sim().parts.find((i) => i.kind === 'battery'); ${hold}`)],
  engine: ['survivor', boat(`${all} t.world().engine = 0.4; ${aboard}`), 2],
  sail: ['survivor', field(`${all} t.world().sailing = 40; t.world().players.slice(1).forEach((q) => q !== k && t.put(q, window.game().boat.x, window.game().boat.z));`)],
  leave: ['survivor', boat(`${all} t.world().sailing = 40; ${aboard} t.hold('KeyE');`), 0.9],
  swimmer: ['survivor', boat(`${all} t.put(p, b.x + (b.x - d.x) * 0.3, b.z + (b.z - d.z) * 0.3, 0);`)],
  edgename: ['survivor', field(`t.put(f, o.x + 3.4, o.z + 4, 3.1);`)],
  hurt: ['survivor', field(`p.hp = 1; p.food = 1; p.stamina = 40; t.put(k, o.x - 3, o.z - 3, 0.8); ${still}`)],
  chased: ['survivor', field(`p.stamina = 50; t.put(k, o.x + 2, o.z - 4, 0.3); ${still} ${talk}`)],
  faced: ['survivor', field(`t.put(k, o.x + 0.3, o.z + 5, 3.14); ${still} ${talk} ${news('Todd is down')}`)],
  help: ['survivor', field(`t.put(f, o.x, o.z + 1.4, 0, { status: 'down', bleed: 26, hp: 0 }); t.put(g, o.x + 30, o.z + 10, 0, { status: 'down', bleed: 20, hp: 0 }); t.aim(0, 0.5); t.hold('KeyE');`)],
  friend: ['survivor', field(`t.put(f, o.x - 4, o.z + 12, 0, { status: 'down', bleed: 26, hp: 0 }); ${news('Todd is down')}`)],
  snared: ['survivor', field('t.every(() => (p.snared = 2), 5);')],
  down: ['survivor', field(`Object.assign(p, { status: 'down', bleed: 24, hp: 0 }); t.put(f, o.x + 0.6, o.z + 1.2, 3.1); t.put(g, o.x + 40, o.z); t.every(() => (f.hold = 1.6), 5);`)],
  bleeding: ['survivor', field(`Object.assign(p, { status: 'down', bleed: 24, hp: 0 }); t.put(f, o.x - 3, o.z + 9, 3); t.put(g, o.x + 40, o.z);`)],
  ghost: ['survivor', field(`Object.assign(p, { status: 'ghost', hp: 0 }); t.put(k, o.x, o.z + 4, 3.1); ${still} t.put(f, o.x + 3, o.z + 6); t.put(g, o.x + 40, o.z); ${news('The Fisherman is awake')}`)],
  ghostlone: ['survivor', field(`Object.assign(p, { status: 'ghost', hp: 0 }); t.put(f, o.x - 3, o.z + 19, 3); t.put(g, o.x + 40, o.z);`)],
  bloodmoon: ['survivor', field(`t.world().bloodMoon = true; ${talk}`)],
  map: ['survivor', field("t.wide(true);")],
  start: ['survivor:new', field(`${talk}`), 1.2],
  firstitem: ['survivor:new', near('coconut'), 2],
  killerstart: ['killer:new', field(`t.world().killerWait = 11; ${talk}`), 1.2],
  clownprey: ['killer:clown', field(`t.world().killerWait = 0; t.put(f, o.x, o.z + 2.3, 3.1); t.aim(0, 0.12);`)],
  clownhunt: ['killer:clown', field(`t.world().killerWait = 0; t.put(f, o.x, o.z + 9, 3.1);`)],
  hermitprey: ['killer:hermit', field(`t.world().killerWait = 0; t.put(f, o.x, o.z + 2.3, 3.1); t.aim(0, 0.12);`)],
  hermithunt: ['killer:hermit', field(`t.world().killerWait = 0; t.put(f, o.x, o.z + 9, 3.1);`)],
  olditem: ['survivor:old', near('coconut')],
  oldhelp: ['survivor:old', field(`t.put(f, o.x, o.z + 1.4, 0, { status: 'down', bleed: 26, hp: 0 }); t.aim(0, 0.5); t.hold('KeyE');`)],
  oldhook: ['killer:old', field(`t.world().killerWait = 0; t.put(f, o.x, o.z + 7, 3.1); t.aim(0, 0.08);`)],
  ghostalone: ['survivor:new', field(`Object.assign(p, { status: 'ghost', hp: 0 }); t.put(f, o.x + 30, o.z); t.put(g, o.x + 40, o.z);`)],
  aboard: ['survivor', boat(`${all} t.world().sailing = 40; ${aboard} t.put(f, b.x, b.z, 0, { y: 0.3 });`), 1.5],
  lastseconds: ['survivor', field(`${all} t.world().sailing = 9;`), 1.5],
  firstlie: ['traitor:new', field(`t.put(f, o.x + 0.4, o.z + 7, 3.1); document.getElementById('hud').classList.remove('teaching');`), 6],
  // At the bottom of the ravine, in front of its wall, a friend is down on the bank. Places on island 7, by how many play.
  ravine: ['survivor', `(() => { const p = t.me(); ${pals} const [x, z, a, b] = { 4: [83, 9, 75.5, 26.4], 5: [80, -49, 90, -65.2] }[t.world().players.length] ?? [93, -54, 100.7, -71.4]; t.put(p, x, z); t.put(f, a, b, 0, { status: 'down', bleed: 26, hp: 0 }); t.aim(Math.atan2(a - x, b - z), 0); })()`],
  lie: ['traitor', field(`t.put(f, o.x + 0.4, o.z + 5, 3.1);`)],
  traitorwalk: ['traitor', field(`t.sim().parts[0].holder = -2; ${talk}`)],
  steal: ['traitor', boat('t.sim().parts[1].holder = -2;')],
  // The totem's bargain (sim/weight.ts): what it asks, twice, what you owe it, and somebody to tell it to.
  deal: ['survivor', field(`t.put(f, o.x + 1.2, o.z + 6, 3.1); p.hp = 1; ${talk} t.every(() => { p.deal = 1; p.dealTime = 6; }, 20);`)],
  dealboat: ['survivor', field(`t.every(() => { p.deal = 2; p.dealTime = 6; }, 20);`)],
  owes: ['survivor', field(`t.put(f, o.x + 0.4, o.z + 7, 3.1); p.hp = 2; ${talk} p.role = 'traitor'; t.every(() => { p.deal = 3; p.mark = 1; }, 20);`)],
  confess: ['survivor', field(`t.put(f, o.x + 0.2, o.z + 1.7, 3.1); p.role = 'traitor'; t.sim().weight.acts.push({ what: 'told', by: p.id, to: 2, at: 1 }); t.every(() => { p.deal = 4; t.sim().weight.glow[p.id] = 2; }, 20);`)],
  wait: ['killer', field('t.world().killerWait = 11;')],
  hunt: ['killer', field('t.world().killerWait = 0; t.look(1);'), 9],
  prey: ['killer', field(`t.world().killerWait = 0; t.put(f, o.x, o.z + 2.3, 3.1); t.aim(0, 0.12);`)],
  hook: ['killer', field(`t.world().killerWait = 0; t.put(f, o.x, o.z + 7, 3.1); t.aim(0, 0.08);`)],
  noise: ['killer', field(`t.world().killerWait = 0; const ping = (x, z, why) => t.sim().events.push({ type: 'ping', x, z, why }); ping(o.x + 60, o.z + 20, 'cough'); ping(o.x - 40, o.z + 60, 'yell');`)],
  search: ['killer', `(() => { const p = t.me(); t.world().killerWait = 0; const h = window.game().hides.find((h) => h.kind === 'bush'); t.put(p, h.x, h.z - 1.9); t.aim(0, 0.35); })()`],
  cut: ['killer', field(`t.world().killerWait = 0; t.put(f, o.x, o.z + 2.5, 3.1); setTimeout(() => (f.hp = 1), 600);`)],
  killersail: ['killer', field(`t.world().killerWait = 0; ${all} t.world().sailing = 40; const b = window.game().boat; t.aim(Math.atan2(b.x - o.x, b.z - o.z), 0.05); t.sim().events.push({ type: 'ping', x: b.x, z: b.z, why: 'boat' }); ${news('Todd is down')}`)],
};

/** In the page, once: what the states above lean on. */
export const stage = () => {
  const { session, idleInput, controls } = window.game();
  const timers = [];
  const role = session.world.players[0].role;
  const quiet = () => { session.bots.think = (p) => idleInput(p.aim); const s = t.sim().story; s?.next.clear(); };
  t.me = () => t.world().players[0];
  t.look = () => undefined;
  t.drop = (i, x, z) => t.sim().putDown(i, { x, z, y: Math.max(0, window.game().land(x, z)) });
  t.every = (f, ms) => timers.push(setInterval(f, ms));
  t.hold = (key) => controls.down.add(key);
  t.wide = (on) => { if (controls.touch) { if (on === document.getElementById('atlas').hidden) for (const kind of ['pointerdown', 'pointerup']) document.getElementById(on ? 'chart' : 'atlas').dispatchEvent(new PointerEvent(kind, { bubbles: true })); } else controls.down[on ? 'add' : 'delete']('Tab'); };
  t.clear = () => {
    timers.splice(0).forEach(clearInterval);
    t.wide(false);
    controls.down.clear();
    const c = t.place('camp');
    const w = t.world();
    Object.assign(w, { killerWait: 600, engine: 0, sailing: 0, phase: 'play', bloodMoon: false, time: 60 });
    w.players[0].role = role;
    w.players.forEach((p, n) => t.put(p, c.x + 60 + n * 2, c.z + 60, 0, { status: 'up', deal: 0, dealTime: 0, mark: 0, grace: 0, hp: 3, food: 0, carry: -1, grip: -1, heldBy: -1, stun: 0, limp: 0, snared: 0, trick: 0, hold: 0, bleed: 0, stamina: 100, tired: false }));
    w.items.forEach((i, n) => { if (i.holder !== -3) t.drop(i, c.x + 30 + n * 2, c.z + 75); });
    // The totem and the island keep to themselves, so that a state holds only what it asks for.
    t.every(() => { w.time = 60; t.sim().story?.quiet.fill(1e9); }, 200);
    quiet();
    document.querySelectorAll('.burst, .lie').forEach((e) => e.remove());
  };
};

/** In the page: every sign on the match screen, what covers what, what is said twice, and how much hangs in the middle. */
export const lookMatch = () => {
  const NAMES = { '.slot': 'part', '.face': 'friend', '#map': 'map', '#here': 'place', '#redmoon': 'moon', '#state > *, #state .seats': 'state', '#news': 'news', '#tip': 'talk', '#hearts i': 'heart', '#bag img': 'food', '#trick > div': 'trick', '#stamina': 'breath', '#hint': 'hint',
    '#marks .mark:not(.heart) > div': 'mark', '#marks .mark > small': 'metres', '#signs .cue > div': 'sign', '#signs .cue kbd': 'key', '#signs .cue em': 'badge', '#signs .cue u': 'lack', '#signs .cue p > *': 'more', '#cross.hold > svg': 'helped', '#prowl .prey > div': 'cut', '#prowl .tell > div': 'tell',
    '#thumbs button': 'button', '#thumbs .stick': 'stick', '#night .thing > div': 'lesson', '#night .offer button': 'offer', '#bargain button': 'card', '#bargain .owes': 'owes', '#night .skip': 'skip', '#mic': 'mic', '#awaited': 'awaited', '#emotes button': 'emote', '#speaking > i': 'speaks', '#tags > *': 'name', '#react:not(.wait) > div': 'my face', '#prowl > .hush[data-word="true"]': 'hush', '#hud .how > svg': 'finger', '#night .late': 'late' };
  const seen = (e) => {
    if (!e.checkVisibility({ visibilityProperty: true })) return false;
    for (let o = e; o && o.id !== 'hud' && o !== document.body; o = o.parentElement) if (Number(getComputedStyle(o).opacity) < 0.12) return false;
    return !e.closest('.off');
  };
  const list = [];
  for (const [css, kind] of Object.entries(NAMES)) for (const e of document.querySelectorAll(css)) {
    if (!seen(e)) continue;
    let r = e.getBoundingClientRect();
    if (kind === 'metres' || kind === 'place' || kind === 'news') { const range = document.createRange(); range.selectNodeContents(e); r = range.getBoundingClientRect(); }
    if (kind === 'stick') r = { left: r.left - 60, right: r.left + 60, top: r.top - 60, bottom: r.top + 60, width: 120, height: 120 };
    if (r.width < 3 || r.height < 3) continue;
    list.push({ e, kind, r: { left: r.left, right: r.right, top: r.top, bottom: r.bottom }, round: /part|friend|map|heart|food|trick|mark|sign|badge|lack|button|stick|emote|helped/.test(kind) });
  }
  const bad = [];
  const group = (o) => o.e.closest('.mark, .cue, #goal, #crew, #hearts, #bag, #trick, #state, #tip, #news, #emotes, #prowl, #chart, .offer');
  const label = (o) => `${o.kind}${o.e.getAttribute('aria-label') ? ` ${o.e.getAttribute('aria-label')}` : ''}${['news', 'talk', 'metres', 'place', 'state', 'name'].includes(o.kind) ? ` "${o.e.textContent.slice(0, 14)}"` : ''}`;
  list.forEach((a, i) => {
    const { left, right, top, bottom } = a.r;
    if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) bad.push(`outside: ${label(a)} ${[left, top, right, bottom].map(Math.round)}`);
    for (const b of list.slice(i + 1)) {
      if (a.e.contains(b.e) || b.e.contains(a.e) || (group(a) && group(a) === group(b))) continue;
      const [w, h] = [Math.min(right, b.r.right) - Math.max(left, b.r.left), Math.min(bottom, b.r.bottom) - Math.max(top, b.r.top)];
      if (w <= 3 || h <= 3) continue;
      // It shows what to do with the stick, so it lies on it.
      if ([a.kind, b.kind].sort().join() === 'finger,stick') continue;
      if (a.round && b.round) {
        const d = Math.hypot((left + right - b.r.left - b.r.right) / 2, (top + bottom - b.r.top - b.r.bottom) / 2);
        if (d > (right - left + b.r.right - b.r.left) / 2 - 3) continue;
      }
      if ((w * h) / Math.min((right - left) * (bottom - top), (b.r.right - b.r.left) * (b.r.bottom - b.r.top)) > 0.05) bad.push(`${label(a)} on ${label(b)} ${Math.round(w)}x${Math.round(h)}`);
    }
  });
  // In front of the one who hunts you, or of the one you hunt.
  const { session, view } = window.game();
  const w = session.world;
  const me = w.players[session.me];
  for (const q of w.players) {
    if (q === me || q.status !== 'up' || q.hiding >= 0 || (me.role !== 'killer' && q.role !== 'killer') || Math.hypot(q.x - me.x, q.z - me.z) > 24) continue;
    const [head, feet] = [view.spot(q.x, q.y + (q.role === 'killer' ? 2.3 : 1.75), q.z), view.spot(q.x, q.y + 0.2, q.z)];
    if (head.behind) continue;
    const half = (feet.y - head.y) * 0.24;
    const body = { left: head.x - half, right: head.x + half, top: head.y, bottom: feet.y };
    for (const o of list) {
      const [x, y] = [Math.min(o.r.right, body.right) - Math.max(o.r.left, body.left), Math.min(o.r.bottom, body.bottom) - Math.max(o.r.top, body.top)];
      if (x > 3 && y > 3 && !['breath', 'button', 'stick'].includes(o.kind)) bad.push(`${label(o)} hides ${q.role === 'killer' ? 'the killer' : 'the prey'}`);
    }
  }
  // One sign in the middle: what hangs on one thing counts once.
  const middle = new Set(list.filter(({ r, kind }) => {
    const [x, y] = [(r.left + r.right) / 2 / innerWidth, (r.top + r.bottom) / 2 / innerHeight];
    return x > 0.25 && x < 0.75 && y > 0.25 && y < 0.8 && !['button', 'stick', 'emote', 'metres', 'offer'].includes(kind);
  }).map((o) => group(o) ?? o.e));
  if (middle.size > 1) bad.push(`${middle.size} signs in the middle: ${[...middle].map((e) => e.id || e.className).join(', ')}`);
  // The same picture in two places says the same thing twice.
  const twice = new Map();
  for (const o of list) for (const pic of o.e.matches('img, .person') ? [o.e] : o.e.querySelectorAll('img, .person')) {
    if (!seen(pic)) continue;
    const name = (pic.getAttribute('src') ?? pic.style.backgroundImage).replace(/.*\/|["')]/g, '').replace('-none', '').replace('.webp', '');
    if (!twice.has(name)) twice.set(name, new Set());
    twice.get(name).add(group(o) ?? o.e);
  }
  // The row of parts is the list; the sign on the thing is the key for it. A sign says what it uses up.
  for (const [name, where] of twice) if ([...where].some((e) => e.matches('.cue, .act, .trick'))) for (const e of [...where]) if (['goal', 'bag', 'tip'].includes(e.id)) where.delete(e);
  for (const [name, where] of twice) if (where.size > 1) bad.push(`twice: ${name} in ${[...where].map((e) => e.id || e.className).join(' and ')}`);
  // Small things lost in a corner.
  for (const e of document.querySelectorAll('body *')) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.width < 24 && r.left < 13 && r.left > -12 && r.top < 22 && r.bottom > 12 && seen(e)) bad.push(`corner: ${e.tagName} ${e.id} ${e.getAttribute('class')} in ${e.parentElement.id || e.parentElement.className} ${[r.left, r.top, r.width, r.height].map(Math.round)}`); }
  // Every key or button named on the screen, the thumbs' own buttons apart, and what lies within a head of the aim.
  const press = [...document.querySelectorAll('#hud kbd, #hint > :is(svg, img)')].filter((e) => seen(e) && e.getBoundingClientRect().width > 3 && !e.closest('#thumbs')).map((e) => e.closest('.wasd') ?? e);
  // The dot is not in the middle on an upright phone (src/dot.ts).
  const dot = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dot') || '50') / 100) * innerHeight;
  const aim = list.filter(({ r, kind }) => !['button', 'stick', 'helped', 'emote', 'map'].includes(kind) && Math.hypot(Math.max(r.left - innerWidth / 2, 0, innerWidth / 2 - r.right), Math.max(r.top - dot, 0, dot - r.bottom)) < 34);
  return { press: new Set(press).size, aim: aim.length, bad: [...new Set(bad)], count: list.filter((o) => !['key', 'badge', 'metres', 'button', 'stick', 'mic'].includes(o.kind)).length };
};
