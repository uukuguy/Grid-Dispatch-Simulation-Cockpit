#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p art/renders
blender -b -t "${THREADS:-4}" --python-exit-code 1 -P art/harbor.py -- "$@" >art/renders/render.log 2>&1 || { tail -40 art/renders/render.log; exit 1; }
tail -5 art/renders/render.log
