# The trailer

A film of about a minute, drawn by the game itself. Nothing in it is a recording of a screen: the game stands still, moves on by exactly one sixtieth of a second, is photographed, and moves on again. So the film looks the same however slow the computer is.

- **Play** is the running game with a player's own camera. People move only by keys a player has.
- **Story** shots are acted scenes in the same game, seen through a film camera with a lens and a shutter.

| | |
|---|---|
| `order.mjs` | the order of the shots, with their seconds and words; also the storyboard |
| `play.mjs` | the play shots |
| `scenes/` | the story shots, one file each |
| `tools/` | cameras, joining, checks |
| `sound/` | the music, as a program, and the mix |
| `poster/` | poster, title and the lettering of the film |
| `film/` | the finished film, once it is finished: takes and order may still change |
| `out/` | everything the tools make; not in the repository |

## Making it again

You need Node 24, Python 3 with `numpy pillow scipy soundfile`, `ffmpeg`, ImageMagick, Google Chrome and a graphics card. Everything runs from the root of the repository. Later versions of the game may move people a little differently: the version the film was made with is the one in which its files last changed (`git log -1 -- trailer/film`).

```sh
npm ci && npm install --no-save playwright && npm run build
```

1. **Play.** `node trailer/tools/play.mjs <shot>` writes 60 pictures a second to `out/play60/<shot>/`. For each, `python3 trailer/tools/to24.py trailer/out/play60/<shot> trailer/out/frames/<shot>` makes the 24 of the film.
2. **Story.** `node trailer/tools/story.mjs <shot> --mode final` writes to `out/frames/<shot>/`. Look at single pictures first: `--at 1.5,2 --size 0.5 --moments 6`.
3. **Title.** `bash trailer/poster/title.sh` (Blender 5) writes `out/frames/title/`.
4. **Order.** `node trailer/order.mjs` checks that every picture is there and writes `out/cut.json`; `--sheet` draws `storyboard.jpg`, `--list` only tells what comes when.
5. **Sound.** See below.
6. **Join.** `node trailer/tools/assemble.mjs trailer/out/cut.json trailer/out/frames trailer/out/film.mp4 trailer/out/sound/mix.wav`
7. **Check.** `truth.py` (is every picture the right one), `dups.py` (does anything stand still), `joins.py` (a sheet of all cuts), all in `tools/`.

The pictures of one film take a few gigabytes and the first full-quality film about 150 MB, so they stay in `out/`. `film/` has the version for watching.

## Sound

```sh
node trailer/sound/fetch.mjs        # recordings of single notes, 1.7 GB
node trailer/sound/effects.mjs      # the game's own sounds, from its code
cd trailer/sound && python3 index.py && python3 tune.py   # how loud and how well tuned each recording is
python3 score.py && python3 mix.py                       # out/sound/mix.wav
```

Both hang on `out/cut.json`, by shot and picture number, so another cut moves the sound with it. `score.py` is the music, played by `band.py` from `themes.py` and `phrases.py`. `mix.py` says which of the game's sounds comes when, `desk.py` is the desk. `marks.json` has the pictures where something happens, `levels.json` how loud the game is in each shot. `node trailer/order.mjs --sound` writes the cut without any picture, enough to work on the sound alone.

## A new story shot

A scene is a file with `{ sec, pre, map, look, looks, seed, role, setup }`; `pre` is time that runs before the shot. `setup` runs in the page. It places people (`t.put`), gives them something to do (`crew.cast`), directs bodies and faces (`act.play`, explained at the top of `tools/act.mjs`) and sets the camera, `window.cam = (s, tall) => ({ from, to, fov, focus, blur })`: `focus` is metres or a point, `blur` how far a point on the horizon spreads: 0.01 for a wide view, 0.03 for people, 0.06 for a face.

The game's own lamps, moon and mist light the scene. `tools/light.mjs` adds a small warm lamp for each face, and gives shots 4 and 7 a finer stone head (`tools/head.js`). One picture is the sum of 24 the game draws, each a little later and from another place in the lens (`tools/adder.mjs`), which is where blur and focus come from.

## Words, title and poster

The words are cut into stone in Blender 5 and only their fire is used. `poster/words.sh` makes them all from `poster/words.txt`; the results are in `poster/words/`. The title breaks out of the same stone: `poster/title.sh`. `BLENDER=` names the program if it is not on the path. `poster/poster.py` puts the posters together from `wide.png`, `tall.png` and `title.png`.

## Credits

- **Music**: written as a program for this film. The instruments are recorded notes from [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) and the [Versilian Community Sample Library](https://github.com/sgossner/VCSL), both by Versilian Studios and in the public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)).
- **Sounds**: the game's own, made in code.
- **Pictures, lettering, poster**: made with the game's own models.

Like the rest of the game, [MIT](../LICENSE).
