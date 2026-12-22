#!/bin/bash
# publish.sh <folder with renders> [names...]: turns finished renders into public/art/*.webp, each under 250 KB.
set -e
cd "$(dirname "$0")/../.."
from=$1; shift
for n in "$@"; do
  case $n in menu*|logo*|share*|icon*) to=$n;; *) to=load-$n;; esac
  src=$from/$n.png
  if [[ $n = logo ]]; then magick "$src" -trim +repage -resize 1200x "$from/logo-trim.png"; src=$from/logo-trim.png; fi
  for q in 90 86 82 78 74 70 64 58 50; do
    cwebp -quiet -m 6 -sharp_yuv -q $q -alpha_q 90 "$src" -o "$from/$n.webp"
    [ "$(stat -c %s "$from/$n.webp")" -lt 248000 ] && break
  done
  cp "$from/$n.webp" "public/art/$to.webp"
  echo "$to q$q $(stat -c %s "$from/$n.webp")"
done
