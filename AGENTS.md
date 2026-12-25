# Hungry Totem

Browser party game: Three.js, TypeScript, Vite, WebRTC through Trystero. Static files only, no server.

## Layout

- `src/sim/` is the match itself. Pure logic with no rendering, network or clock, so tests can run whole matches. `island.ts` is the map, `game.ts` the rules, `bots.ts` the computer players.
- The map in `src/sim/`: `terrain.ts` is coast, hills and ravine, `roads.ts` the roads, `landmarks.ts` the big places and `nooks.ts` the small ones, all built with the pieces in `site.ts`. `island.ts` puts them together. Use `exact.ts` for sin, cos and the like: `Math.sin` differs between browsers.
- `src/sim/school/` is How to play: one file for each chapter, all of the shape in `chapter.ts`. A step ends only when it is done, never by a clock, and only the door ends a chapter. `src/tutorial.ts` draws them, `src/school.ts` is the screen to choose one. No match and no room starts one by itself.
- `src/net/` connects browsers. `lobby.ts` finds friends, `session.ts` runs a match as host or guest, `wire.ts` is the message format.
- `src/render/` draws. `models.ts` builds every model in code, `view.ts` is the scene and camera.
- `src/voice.ts` is proximity voice chat. The speaker's browser decides who gets the sound; its rules must never look at roles.
- `src/loading.ts` is what you see while a match loads. `src/ui.css` is the look of all menus: boards from `tools/blender/boards.py`, letters from `tools/board/letters.py`, how it is made in `docs/hill-climb/board.md`.
- `src/main.ts` ties menus, clock and matches together. `src/hud.ts` is the overlay.

## Rules

- The host's browser decides everything. Guests send keys and get snapshots 20 times a second. A guest moves its own character at once with the same `movePlayer` and is corrected by the host, so movement code must stay in `movePlayer` and must not use randomness.
- Guests must never be sent the traitor's identity before the match ends. `visibleRole` handles it.
- Every match has its own island, made by `buildIsland(map)` from one number that the host sends to guests. All browsers must build the same one: draw random numbers only from its `rng`, and never sort with a random comparison. Never send guests the match `seed`, which gives the roles away.
- Leave the number at the end of `APP` in `link.ts` as it is, also when rules or messages change. `BUILD` already keeps different versions out of one match, and the old page then gets the new one by itself. With another number the two never find each other, and nobody is told why. Only a new shape of `hello`, `old` or the proof needs it.
- Models and sounds are made in code. Add downloaded assets only with a licence that allows sharing, and credit them in the README.
- As little on-screen text as possible.

## Checking

- `npm test` runs before every deploy, so it must be quick and never fail by luck: same numbers every time (`sameLuck()` for whatever uses `crypto`), no limits in real seconds, and `started()` from `test/play.ts` instead of playing the opening. More islands, more matches and how often each side wins are in `npm run test:long` (`LONG` in `test/play.ts`): run it after changing the map, the rules or the bots.
- After changing the map, `node tools/islands.mjs check --count 340` looks for faults on many islands, `same` compares Node, Chrome and Firefox, and `sheet` draws many maps in one picture.
- `tools/look.mjs` plays the live site in Chrome, saves screenshots and joins two browsers in one room.
- `tools/party.mjs` plays two rounds with Chrome and Firefox in one room and checks offline play. `tools/phone.mjs` checks touch on an emulated phone. `tools/boards.mjs` changes every setting on both boards by touch, without a graphics card. Run both on a machine with a GPU: software rendering makes players look out of sync.
- Chrome restarts its graphics process about a second after launch, which logs a shader error and a lost context. It is not the game.
- `?test` in the address lets scripts use the keyboard without a mouse lock and exposes `window.game()`.
- Public relays come and go. If joining gets slow, time them again and update `RELAYS`.

## Going live

- Two branches. **`staging`** takes every normal push: checked and put on staging-hungry-totem.aflekkas.com, which has a log store of its own. **`main`** is live at hungry-totem.aflekkas.com and only ever moves forward to a commit that is on `staging` and passed there. `.github/workflows/deploy.yml` checks types, builds, tests, deploys to Cloudflare Workers (`wrangler.jsonc`, `deploy/worker.js`) and looks at the page, for both. A failed check stops it.
- Normal push: `npm run push -- [name] "<message>"` puts the working tree, or a version saved under `refs/climb/`, on `staging` without touching your branch or files. The repository is public, so it leaves out `docs/hill-climb` and refuses private paths.
- Go live: `npm run release` moves `main` to the newest commit of `staging`, `npm run release -- <commit>` to an older one. It refuses a commit whose checks have not passed.
- After a push with a new version in `src/news.ts`, `node tools/releases.mjs` shows and `--for-real` makes its tag and release page, where "View release" in the game leads.
- To go back, revert the commit on `staging` and release that. `npx wrangler rollback` is quicker, but cannot go back to before 22 December 2026, when the log store was added.
- `public/playlog.js` sends each device's graphics card, stops and errors to `/log`, and `src/diary.ts` adds the story of each match. `LOG_KEY=... npm run logs` shows the visits, `npm run logs -- matches` the matches, `-- match <number>` one match with its map, `-- week` the sums, `-- giveups` where people give up (from the screens in `src/where.ts`). `--build`, `--phones` and `--computers` take only some visits. Never put a name, a room code, anything typed or somebody else's hidden role into a line. Anybody can send there, so `deploy/worker.js` limits it and `deploy/clean.js` lists every field it takes: a new field goes there too. `node tools/flood.mjs` attacks a copy on your own machine.
