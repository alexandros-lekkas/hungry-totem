// made.mjs <who> <render folder> [out]: writes the measured joints and eyes into <who>.ts
import { readFileSync, writeFileSync } from 'node:fs'; const [who, dir, out = 'out'] = process.argv.slice(2);
const m = JSON.parse(readFileSync(`${out}/${who}.made.json`, 'utf8')), f = `${dir}/${who}.ts`, s = readFileSync(f, 'utf8');
const say = (o) => JSON.stringify(o).replace(/"(\w+)":/g, ' $1: ').replace(/,(?=[\d-])/g, ', ').replace(/}/g, ' }');
writeFileSync(f, s.replace(/(const MADE.*? = )(?=\{).*;/, (_m, a) => `${a}${say(m)};`));
