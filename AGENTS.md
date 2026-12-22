# Hungry Totem

Browser party game: Three.js, TypeScript, Vite, WebRTC through Trystero. Static files only, no server.

## Layout

- `src/sim/` is the match itself. Pure logic with no rendering, network or clock, so tests can run whole matches. `island.ts` is the map, `game.ts` the rules, `bots.ts` the computer players.
- `src/net/` connects browsers. `lobby.ts` finds friends, `session.ts` runs a match as host or guest, `wire.ts` is the message format.
- `src/render/` draws. `models.ts` builds every model in code, `view.ts` is the scene and camera.
- `src/main.ts` ties menus, clock and matches together. `src/hud.ts` is the overlay.

## Rules

- The host's browser decides everything. Guests send keys and get snapshots 20 times a second. A guest moves its own character at once with the same `movePlayer` and is corrected by the host, so movement code must stay in `movePlayer` and must not use randomness.
- Guests must never be sent the traitor's identity before the match ends. `visibleRole` handles it.
- Every match has its own island, made by `buildIsland(map)` from one number that the host sends to guests. All browsers must build the same one: draw random numbers only from its `rng`, and never sort with a random comparison. Never send guests the match `seed`, which gives the roles away.
- When a message changes shape, bump the number at the end of `APP` in `lobby.ts`, so old tabs do not join new rooms.
- Models and sounds are made in code. Add downloaded assets only with a licence that allows sharing, and credit them in the README.
- As little on-screen text as possible.

## Checking

- `npm test` includes 24 full bot matches. Add `-- --reporter=verbose` to see how often each side wins.
- `tools/look.mjs` plays the live site in Chrome, saves screenshots and joins two browsers in one room.
- `tools/party.mjs` plays two rounds with Chrome and Firefox in one room and checks offline play. `tools/phone.mjs` checks touch on an emulated phone. Run both on a machine with a GPU: software rendering makes players look out of sync.
- Chrome restarts its graphics process about a second after launch, which logs a shader error and a lost context. It is not the game.
- `?test` in the address lets scripts use the keyboard without a mouse lock and exposes `window.game()`.
- Public relays come and go. If joining gets slow, time them again and update `RELAYS`.

`npm run deploy` publishes to hungry-totem.aflekkas.com (Cloudflare Workers static assets, `wrangler.jsonc`).
