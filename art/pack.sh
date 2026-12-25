#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p web/src/art
for asset in art/renders/B*.png; do
  convert "$asset" -quality 92 "web/src/art/$(basename "$asset" .png).webp"
done
convert "art/renders/harbor${1:-2.5}.png" -quality 93 web/src/art/harbor.webp
