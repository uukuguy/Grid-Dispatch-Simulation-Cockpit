#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export THREADS=${THREADS:-3}
for name in valley plains metro; do
  art/render.sh 1.75 9 "$name"
  convert "art/renders/${name}1.75.png" -quality 87 "web/src/art/${name}.webp"
done
