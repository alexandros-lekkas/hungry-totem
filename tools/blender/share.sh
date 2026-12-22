#!/bin/bash
# share.sh <folder with menu.png, logo.png, icon.png>: trims the logo, makes the 1200x630 link picture and the icon sizes.
set -e
cd "$1"
[ -f logo.png ] && magick logo.png -trim +repage -resize 1200x logo-trim.png
[ -f menu.png ] && magick menu.png -gravity north -crop 2400x1260+0+20 +repage -resize 1200x630 \( logo-trim.png -resize 440x \) -gravity northwest -geometry +44+170 -composite -quality 88 share.jpg
[ -f icon.png ] && for n in 512 192 180; do magick icon.png -resize ${n}x$n icon-$n.png; done
ls -la share.jpg logo-trim.png icon-*.png
