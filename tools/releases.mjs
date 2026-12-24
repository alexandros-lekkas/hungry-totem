/**
 * Tags and release pages on GitHub for every version in src/news.ts, with its points and pictures.
 *   node tools/releases.mjs                shows what is missing and does nothing
 *   node tools/releases.mjs 0.37           the same for one version, with its whole text
 *   node tools/releases.mjs --texts <folder>   writes the text of every version into a folder, to read
 *   node tools/releases.mjs --for-real     makes what is missing, the oldest first
 *   node tools/releases.mjs --for-real --again [0.37]   writes the texts of those that are there anew as well
 * Whoever releases runs it as soon as a new version is on main, so that "View release" in the game leads somewhere. Needs `gh`, signed in.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { NEWS, REPOSITORY, changes, release } from '../src/news.ts';

const given = process.argv.slice(2), at = given.indexOf('--texts'), [, folder] = at < 0 ? [] : given.splice(at, 2);
if (at >= 0 && (!folder || given.includes('--for-real'))) { console.error('--texts <folder>, and only that'); process.exit(2); }
const flags = given.filter((a) => a.startsWith('--')), only = given.filter((a) => !a.startsWith('--'));
const [real, again] = [flags.includes('--for-real'), flags.includes('--again')];
const wrong = [...flags.filter((f) => !['--for-real', '--again', '--dry'].includes(f)), ...only.filter((v) => !NEWS.some((n) => n.name === v))];
if (wrong.length || (real && flags.includes('--dry'))) { console.error(`I do not know ${wrong.join(', ') || 'whether to do it: --dry and --for-real'}`); process.exit(2); }
const run = (what, args, input) => execFileSync(what, args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const works = (what, args) => { try { run(what, args); return true; } catch { return false; } };

const repo = REPOSITORY.replace('https://github.com/', '');
// Straight from GitHub: what is on main there, and which pages it has.
const main = run('gh', ['api', `repos/${repo}/commits/main`, '--jq', '.sha']);
const there = new Set(run('gh', ['release', 'list', '--repo', repo, '--limit', '1000', '--json', 'tagName', '--jq', '.[].tagName']).split('\n').filter(Boolean));
if (!works('git', ['cat-file', '-e', `${main}^{commit}`])) { console.error('This copy does not know what is on main. First: git fetch origin main'); process.exit(1); }

/** Pictures by the commit they are in, so that they stay when one is changed later. */
const text = (news) => [
  news.points.map((p) => `- ${p}`).join('\n'),
  news.pictures.map((p) => `<img src="https://raw.githubusercontent.com/${repo}/${main}/public/news/${p}.webp" width="640" alt="">`).join('\n\n'),
  `[Every change](${changes(news)})`,
].filter(Boolean).join('\n\n') + '\n';

if (folder) {
  mkdirSync(folder, { recursive: true });
  for (const news of NEWS) writeFileSync(`${folder}/${news.name}.md`, text(news));
  console.log(`${NEWS.length} texts in ${folder}`);
  process.exit(0);
}
let failed = 0;
for (const news of [...NEWS].reverse()) {
  if (only.length && !only.includes(news.name)) continue;
  const tag = release(news).split('/').pop(), has = there.has(tag);
  if (has && !again) { if (only.length) console.log(`${tag}  is there`); continue; }
  let commit = '';
  try { commit = run('git', ['rev-parse', '--verify', `${news.to}^{commit}`]); } catch { /* said below */ }
  const missing = news.pictures.filter((p) => !works('git', ['cat-file', '-e', `${main}:public/news/${p}.webp`]));
  const why = !commit || !works('git', ['merge-base', '--is-ancestor', commit, main]) ? `${news.to} is not on main yet` : missing.length ? `not on main yet: ${missing.join(', ')}` : '';
  if (why) { failed++; console.log(`${tag}  NOT POSSIBLE: ${why}`); continue; }
  const args = has
    ? ['release', 'edit', tag, '--repo', repo, '--title', news.name, '--notes-file', '-']
    : ['release', 'create', tag, '--repo', repo, '--target', commit, '--title', news.name, '--notes-file', '-', `--latest=${news === NEWS[0]}`];
  console.log(`${tag}  ${real ? '' : 'would run: '}gh ${args.join(' ')}`);
  if (only.length || real === false && news === NEWS[0]) console.log(text(news).replace(/^/gm, '    '));
  if (!real) continue;
  try { run('gh', args, text(news)); } catch (e) { failed++; console.log(`${tag}  FAILED: ${String(e.stderr || e).trim()}`); }
}
if (!real) console.log('Nothing was done. With --for-real it is.');
process.exit(failed ? 1 : 0);
