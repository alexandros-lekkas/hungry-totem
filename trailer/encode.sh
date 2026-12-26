#!/usr/bin/env bash
# Encode each scene separately so every cut starts with a keyframe.
set -euo pipefail
cd "$(dirname "$0")"
python3 cut.py cut
: > out/encoded.txt
while read -r _ path; do
  shot=${path//\'/}
  base=${shot%.mkv}
  ffmpeg -nostdin -y -v error -i "out/$shot" -an -c:v libx264 -preset medium -crf 17 \
    -maxrate 15M -bufsize 22M -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
    -pix_fmt yuv420p -g 120 -video_track_timescale 15360 "out/$base.mp4"
  printf "file '%s.mp4'\n" "$base" >> out/encoded.txt
done < out/segments.txt
ffmpeg -v error -y -f concat -safe 0 -i out/encoded.txt -i out/full.wav -map 0:v -map 1:a \
  -c:v copy -c:a aac -b:a 256k -shortest -movflags +faststart -map_metadata -1 -fflags +bitexact out/master.mp4
video=(-v error -y -i out/master.mp4 -map_metadata -1 -map 0:v -c:v libx264 -preset slow
  -profile:v high -threads 5 -b:v 4020k -passlogfile out/pass)
ffmpeg "${video[@]}" -pass 1 -an -f null -
ffmpeg "${video[@]}" -pass 2 -map 0:a -c:a copy -movflags +faststart -fflags +bitexact out/trailer.mp4
