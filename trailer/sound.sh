#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 cut.py check
python3 prepare.py effects
(cd sound && node fetch.mjs && node effects.mjs)
OPENBLAS_NUM_THREADS=1 python3 sound/sound.py out out/full.wav
