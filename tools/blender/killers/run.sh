#!/bin/bash
# run.sh <clown|hermit> : sculpts a killer in Blender and puts him in the game: src/people/<who>.bin, and joints and eyes in src/render/<who>.ts.
# ONLY=1 skips Blender and uses the last shapes. Work files go to $OUT (default ~/.local/share/totem-climb/blender/out).
set -e; cd "$(dirname "$0")"; G=$(realpath ../../..); who=$1; export OUT=${OUT:-$HOME/.local/share/totem-climb/blender/out}; mkdir -p "$OUT"
case $who in clown) many=29500; export SIZE=1.06;; hermit) many=42000; export SIZE=1.08;; *) echo "clown or hermit"; exit 1;; esac
[ -n "$ONLY" ] || ~/.local/share/totem-climb/cpu-turn blender -b --factory-startup -t 5 -P "$who.py" | grep "$who"
node finish.mjs "$G" "$who" "$OUT/$who.json" "$OUT/$who.bin" $many
cp "$OUT/$who.bin" "$G/src/people/"; node made.mjs "$who" "$G/src/render" "$OUT"
