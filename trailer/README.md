# Hungry Totem trailer

[Watch the film](film/hungry-totem-trailer.mp4) · [Download the higher bitrate master](https://github.com/alexandros-lekkas/hungry-totem/releases/tag/trailer)

Both copies are 1080p at 60 fps. The 20 shots last 88 seconds.

## Make the film

Use a full Git clone on Linux with Chrome, a Vulkan GPU, Node 24, Python 3.11+, FFmpeg with libx264, Bash, tar and patch. Allow tens of GB for pictures. From the repository root, with a Python virtual environment active, run

```sh
npm ci
npm install --no-save --package-lock=false playwright
python3 -m pip install numpy scipy soundfile pillow
cd trailer
python3 cut.py check
python3 shoot.py
bash sound.sh
bash encode.sh
```

The results are `out/master.mp4` and `out/trailer.mp4`. For one take use `python3 shoot.py DR`, then `python3 cut.py frames DR` to check every frame. The cut reads `order.json` in order. Each row gives the shot ID, game variant, first frame and duration at 24 fps, captions, kind and action. Caption fades use seconds. Sound cues in `marks.json` use the same 24 fps count as the edit.

The PNG lettering is ready to use. To carve it again, run `bash words/words.sh` with Blender 5 and ImageMagick 7. The end card combines letters from those pictures with a second view of the game on the monitor.

## Which game is on screen?

`prepare.py` extracts public commits into `out/` and applies the filming changes in `variants/`. The full hashes are in [versions.json](variants/versions.json). Some islands predate the later climbing builds.

| Shots | Nearest public source | Filming changes |
| --- | --- | --- |
| S6 | 0.39 + 33 commits, `5c17945ea` | Unchanged game, scripted boat and recorded poses |
| Q2, Q4f, Q4p, Q5, Q7, Q8, Q9, Q10 | 0.40 + 18, `338c15d1d` | Trial terrain, movement, musket and arm poses. Q5 and Q8 adjust the battery grip, Q4p the propeller grip |
| SW, Q3, DR, PL, Q6, TR, Q11 | 0.43.1 + 1, `114c5c81f` | Original island flyover, new arms from frame 345. Revised gait and grips in play, rope animation for TR and Q6 |
| BD, T, END | 0.44 + 2, `f8332d37c` | New arms, custom title lighting and computer scene |
| LG | 0.44 + 14, `03a3ace03` | Trial ledge movement, poses and rendering |

Camera motion, lights and actions live in `shots/`. Bot decisions, eye movements, particle effects, lobby timing and GPU rendering can vary. A new render will differ from the finished film.

## Sound and credits

The original score in `sound/score.py` uses individual notes from Versilian Studios’ [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) and [Versilian Community Sample Library](https://github.com/sgossner/VCSL), both [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The fetch script checks all 344 recordings against `sound/samples.txt`. The effects and wordless character sounds come from the game at `114c5c81f` and synthesis in the mix. There is no recorded dialogue.

The game, film code and original artwork are [MIT licensed](../LICENSE).
