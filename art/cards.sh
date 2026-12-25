#!/bin/sh
# Build compact UI previews from the same WebP renders as the map.
set -eu
cd "$(dirname "$0")/.."
mkdir -p web/src/art/cards
for source in web/src/art/[a-z]*.webp; do
  convert "$source" -resize 576x384 -strip -quality 87 "web/src/art/cards/$(basename "$source")"
done
