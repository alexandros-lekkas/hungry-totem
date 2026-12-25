#!/bin/bash
# title.sh: the title breaks out of the stone (Blender 5), then its pictures for the film. BLENDER=/path/to/blender if it is not on the path.
cd "$(dirname "$0")" || exit 1; out=../out/title
python3 rise.py shape $out
for how in '' --shut; do "${BLENDER:-blender}" -b -P rise.py -- $out --at 1 --px "${PX:-1920}" --samples "${SAMPLES:-96}" $how < /dev/null; done
python3 title.py
