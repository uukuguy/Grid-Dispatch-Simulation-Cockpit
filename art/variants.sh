#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export THREADS="${THREADS:-3}"
for name in ${*:-isles valley plains metro works ridge flex}; do
  art/render.sh 1.75 12 "$name"
  convert "art/renders/${name}1.75.png" -quality 87 "web/src/art/${name}.webp"
done

# Standalone transparent machine portraits for non-thermal solar units.
if [ "$#" -eq 0 ]; then
  art/render.sh 1 16 ridge portraits
  art/render.sh 1 16 plains portraits
  for name in Bcsp Bpv; do
    convert "art/renders/$name.png" -quality 91 "web/src/art/$name.webp"
  done
fi
