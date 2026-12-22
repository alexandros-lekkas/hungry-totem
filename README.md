# Hungry Totem

An online party game for up to eight people. **[Play it](https://hungry-totem.aflekkas.com)**

You are stuck on an island at night, and it is a different island every round. One player is the killer. Everyone else has to find a fuel can, a battery and a propeller, fix the boat and leave. In games of five or more, one of them may secretly be a traitor.

Somewhere on the island is a cursed totem. Pick it up and it tells you things. Feed it and it lies less. Starve it and it screams, and everyone hears where you are.

## Playing

Click **Host a game** and send friends the invite link. Bots fill a match up to five players. **Practice** is just you and bots. Play with a keyboard and mouse, or by touch on a phone. After one visit, Practice also works offline.

There is no game server. Browsers find each other through public [Nostr](https://nostr.com) relays, then connect directly over WebRTC. The host's browser runs the match, so it ends if the host leaves. Some strict office, school and mobile networks block direct connections.

## Working on it

```sh
npm install
npm run dev
npm test
```

`npm run deploy` tests, builds and publishes to Cloudflare. See [AGENTS.md](AGENTS.md) for how the code fits together.

## Credits

Based on the game design of *Escape! Curse of the Totem* by [adavid05](https://github.com/adavid05), rebuilt from scratch with permission. None of the original's models or sounds are used: everything here is made in code.

[Three.js](https://threejs.org) and [Trystero](https://github.com/dmotz/trystero) (MIT), [Lilita One](https://fonts.google.com/specimen/Lilita+One) by Juan Montoreano (OFL), [Cabin](https://fonts.google.com/specimen/Cabin) by Impallari Type (OFL). `Totem Cut` in `src/ui/` is [Skranji](https://fonts.google.com/specimen/Skranji) by Font Diner, cut down and renamed, under the [same OFL licence](src/ui/totem-cut-LICENSE.txt). Code is [MIT](LICENSE).
