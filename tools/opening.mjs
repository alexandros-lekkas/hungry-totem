// The first seconds of a match: when do the totem's words come, and where are the parts then?  node tools/opening.mjs <build> <dir>
import { mkdirSync } from 'node:fs'; import { createRequire } from 'node:module'; import { serve } from './serve.mjs';
const { chromium } = await import('playwright').catch(() => createRequire('/usr/local/lib/node_modules/')('playwright'));
const [dist, out, before] = process.argv.slice(2); mkdirSync(out, { recursive: true }); const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1120, height: 700 } }); page.setDefaultTimeout(90000);
// Somebody who knows the keys: a hint would have the screen instead of the totem.
await page.addInitScript(() => localStorage.setItem('learned', '["move","run","map","throw","food","heavy"]'));
await page.goto(`${url}/?test&map=7&seed=3`); await page.waitForFunction(() => window.game && document.body.dataset.stage); await page.waitForTimeout(600);
await page.evaluate(() => { document.querySelector('#practice').click(); document.querySelector('[data-role=survivor]').click(); });
await page.waitForFunction(() => window.game().session?.world.phase === 'reveal' && window.game().view.ready);
await page.evaluate(() => { window.game().session.game.world.time = 0; });
await page.waitForFunction(() => window.game().session.world.phase === 'play');
if (before) await page.addStyleTag({ content: '#hud:not(.opening) #tip { transition-delay: 0s !important; }' });
await page.evaluate(() => { const t0 = performance.now(); window.log = []; setTimeout(() => window.game().session.game.events.push({ type: 'tip', to: 0, text: 'The battery? Look by the Lighthouse.', about: 'battery', place: 'Lighthouse' }), 2000);
  const step = () => { const tip = document.getElementById('tip'), goal = document.getElementById('goal'), r = goal.getBoundingClientRect(), q = tip.getBoundingClientRect(), o = tip.hidden || getComputedStyle(tip).display === 'none' ? 0 : +getComputedStyle(tip).opacity; window.log.push([Math.round(performance.now() - t0), Math.round(r.left), Math.round(r.right), Math.round(q.left), +o.toFixed(2)]); if (performance.now() - t0 < 9000) requestAnimationFrame(step); }; step(); });
for (let i = 0; i < 40; i++) { await page.screenshot({ path: `${out}/${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: 1120, height: 220 } }); await page.waitForTimeout(120); }
await page.waitForTimeout(3000); const log = await page.evaluate(() => window.log); let hit = 0, said = 0; for (const [, , right, left, o] of log) { if (o > 0.05) said++; if (o > 0.05 && left < right && left > 0) hit++; }
console.log(`${log.length} frames, the totem seen in ${said}, ${hit} with the totem on the parts`); let was = ''; for (const l of log) { const k = l.slice(1).join(); if (k !== was) console.log(l.join(' ')); was = k; }
await browser.close(); process.exit(0);
