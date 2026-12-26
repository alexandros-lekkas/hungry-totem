import { build } from 'rolldown';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
mkdirSync('snd', {recursive:true});
await build({input:'effects.ts', resolve:{alias:{'@':resolve('../out/effects/src')}}, platform:'node',output:{file:'../out/effects.mjs',format:'esm'}});
execFileSync(process.execPath,['../out/effects.mjs','snd','0','1'],{stdio:'inherit'});
