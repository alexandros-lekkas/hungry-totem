#!/bin/bash
# words.sh [name ...]: cuts the words of words.txt into stone and lights them (Blender 5), then takes the letters out for the film. BLENDER=/path/to/blender if it is not on the path.
cd "$(dirname "$0")" || exit 1; out=../out/words; mkdir -p $out
while IFS='|' read -r name seed one two; do
  [ $# -gt 0 ] && [[ " $* " != *" $name "* ]] && continue
  high=122; [ "$name" = url ] && high=61  # the address is one long row
  python3 carve.py shape $out/"$name" 1600x900 "$seed" --h $high "$one" ${two:+"$two"}
  "${BLENDER:-blender}" -b -P carve.py -- $out/"$name" --px "${PX:-1920}" --samples "${SAMPLES:-96}" < /dev/null
done < words.txt
python3 letters.py
