#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p art/renders
g++ -O3 -std=c++17 -Wall -Wextra art/atlas.cpp -o art/renders/atlas
node -e "for (const a of require('./data/areas.json')) console.log(60+1080*a.x,47+668*a.y)" | \
  art/renders/atlas >art/renders/atlas.ppm
convert art/renders/atlas.ppm -quality 92 web/src/art/atlas.webp
convert web/src/art/atlas.webp -resize 1100x art/renders/atlas.png
