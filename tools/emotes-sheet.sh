#!/bin/bash
# The pictures on the emote wheel, cut from the cells that `node tools/emotes.mjs --sheet --out DIR` leaves in DIR.
#   tools/emotes-sheet.sh DIR   writes public/art/emotes.webp
set -e
dir=$1; temp=$(mktemp -d)
# Left, top and size of each cut, for cells of 300: wave point come hush thumb shiver sit dance, hook bow thump.
cuts=("0 40 240" "68 45 210" "50 35 225" "60 58 220" "60 10 240" "75 40 235" "25 25 270" "60 28 262" "50 20 250" "0 0 300" "45 25 265")
for i in "${!cuts[@]}"; do
  read -r x y s <<< "${cuts[$i]}"
  convert "$dir/cell-$i.png" -resize 1200x1200 -crop $((s * 4))x$((s * 4))+$((x * 4))+$((y * 4)) +repage -resize 176x176 -modulate 122,112 -brightness-contrast 4x8 -unsharp 0x1 "$temp/$(printf %02d "$i").png"
done
# Come: an arrow back to the one who calls.
convert "$temp/02.png" -fill none -stroke '#24161a' -strokewidth 17 -draw "stroke-linecap round stroke-linejoin round path 'M 28,150 C 60,172 110,170 136,146'" -draw "stroke-linecap round stroke-linejoin round path 'M 112,142 L 139,143 L 137,168'" \
  -stroke '#ffcf7a' -strokewidth 9 -draw "stroke-linecap round stroke-linejoin round path 'M 28,150 C 60,172 110,170 136,146'" -draw "stroke-linecap round stroke-linejoin round path 'M 112,142 L 139,143 L 137,168'" "$temp/02.png"
convert "$temp"/[01]?.png +append "$temp/sheet.png"
ffmpeg -y -v error -i "$temp/sheet.png" -c:v libwebp -quality 82 public/art/emotes.webp
convert "$temp/sheet.png" "$dir/wheel.png"
rm -r "$temp"
ls -la public/art/emotes.webp
