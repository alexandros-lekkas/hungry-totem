<div align="center">

<a href="https://hungry-totem.aflekkas.com"><img src="public/art/share.jpg" alt="Hungry Totem: three friends with lanterns, a giant stone totem and the killer behind them" width="100%"></a>

### Fix the boat. Feed the totem. Don't trust your friends.

**[▶ Play it in your browser](https://hungry-totem.aflekkas.com)**

Free, for up to eight people, on a computer or a phone. Nothing to install.

<a href="trailer/film/hungry-totem-trailer.mp4"><img src=".github/media/trailer.jpg" alt="Watch the Hungry Totem trailer" width="640"></a>

</div>

<table>
  <tr>
    <td width="33%"><img src=".github/media/run.gif" alt="Two survivors running through the jungle with lanterns"></td>
    <td width="33%"><img src=".github/media/chase.gif" alt="The Fisherman catching up with a survivor"></td>
    <td width="33%"><img src=".github/media/killer.gif" alt="The Clown hunting two survivors"></td>
  </tr>
  <tr>
    <td align="center">Run</td>
    <td align="center">He is right behind you</td>
    <td align="center">Or be him</td>
  </tr>
</table>

## The night

You are stuck on an island, and it is a different island every round. Somewhere on it are a **fuel can**, a **battery** and a **propeller**. Put them in the boat and get out.

One of you is the **killer**. In bigger games, another may secretly be a **traitor**.

Then there is the **totem**. Carry it and it tells you things. Feed it and it lies less. Starve it and it screams, and everybody hears where you are.

<div align="center">

<img src="public/art/face-0.webp" width="11%" alt=""><img src="public/art/face-1.webp" width="11%" alt=""><img src="public/art/face-2.webp" width="11%" alt=""><img src="public/art/face-3.webp" width="11%" alt=""><img src="public/art/face-4.webp" width="11%" alt=""><img src="public/art/face-5.webp" width="11%" alt=""><img src="public/art/face-6.webp" width="11%" alt=""><img src="public/art/face-7.webp" width="11%" alt="">

<img src="public/art/face-fisherman.webp" width="16%" alt="The Fisherman"><img src="public/art/face-clown.webp" width="16%" alt="The Clown"><img src="public/art/face-hermit.webp" width="16%" alt="The Hermit">

<img src=".github/media/emotes.gif" alt="All eight survivors showing their emotes" width="90%">

</div>

## Play with friends

1. Press **Play**, then **Invite**, and send the link.
2. Computer players fill up small groups.
3. Turn on your microphone: people hear you when they are close. So does the killer.

You can leave and come back in the middle of a match. If the host leaves, a friend's browser takes over. **Practice** is you against the computer, and works offline after one visit.

## How it works

There is no game server. Browsers find each other through public [Nostr](https://nostr.com) relays and then connect directly over WebRTC; the host's browser runs the match. Some strict office, school and mobile networks block that.

Every island is built from a single number, and every browser builds exactly the same one. The characters, the island and all sounds are made in code, with [Three.js](https://threejs.org) and TypeScript.

```sh
npm install
npm run dev
npm test
```

Everyday work is pushed to `staging`, tested and put on a staging site. `main` is what is live. [AGENTS.md](AGENTS.md) explains how the code fits together.

## What the game remembers and sends

To find out where it is slow, dull or broken, the game sends a small log to its own site: the browser and graphics card, stops and errors, which screen you were on and which buttons and settings you touched (so we see where people give up), and what happened in a match (who by seat number, never by name, picked up what, where and when, and how it ended). It does not send names, anything you type, room codes, voices, or anything that would know you again, and your address is not stored. Friends in your room can have your voice and name in the clips they save, unless you turn off "Voice and name in clips" in the settings; until they save one it is only in the memory of their browser, and never on ours. It is kept for about three months. How often you have been here, and which screen you left on, is kept in your own browser. If the log is blocked, the game plays the same.

## Credits

Based on *Escape! Curse of the Totem*, a game designed by [adavid05](https://github.com/adavid05), rebuilt from scratch with permission and with none of the original's models or sounds.

[Three.js](https://threejs.org), [Trystero](https://github.com/dmotz/trystero) and [noble-secp256k1](https://github.com/paulmillr/noble-secp256k1) (MIT), [Rapier](https://rapier.rs) (Apache 2.0). Their licences go out with the game in `public/licences.txt`. [Cabin](https://fonts.google.com/specimen/Cabin) by Impallari Type and [Lilita One](https://fonts.google.com/specimen/Lilita+One) by Juan Montoreano (OFL). The letters on the boards are our own, painted by `tools/board/letters.py`.

Code is [MIT](LICENSE).
