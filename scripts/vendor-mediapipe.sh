#!/bin/zsh
# Vendor Google's MediaPipe reader files into public/mediapipe so Lucent never
# fetches them from the internet at runtime.
#
# Run once by hand when the @mediapipe/tasks-vision version changes. It needs
# the network only while it runs. What it writes is committed to the repo.
#
#   WASM runtime  : copied from node_modules/@mediapipe/tasks-vision/wasm
#                   (the npm package Google publishes, Apache-2.0)
#   JS module     : vision_bundle.mjs from the same package, so a plain page
#                   (public/live-avatar) can load the reader with no build step
#   Models        : downloaded from Google's model bucket, version 1, float16
#   LICENSE       : MediaPipe's Apache-2.0 text from google-ai-edge/mediapipe
#
# Pose is the lite model (about 5.5 MB): the reader needs the shoulders, not a
# full-body fit, and the lite model leaves room in the frame budget.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PKG="$ROOT/node_modules/@mediapipe/tasks-vision"
DEST="$ROOT/public/mediapipe"

if [[ ! -f "$PKG/package.json" ]]; then
  echo "node_modules/@mediapipe/tasks-vision is missing. Run npm ci first." >&2
  exit 1
fi
VERSION="$(node -p "require('$PKG/package.json').version")"

FACE_URL="https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
HAND_URL="https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
POSE_URL="https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"
LICENSE_URL="https://raw.githubusercontent.com/google-ai-edge/mediapipe/master/LICENSE"

# Downloads land in a fresh empty folder first, then move into the repo.
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "$FACE_URL" -o "$TMP/face_landmarker.task"
curl -fsSL "$HAND_URL" -o "$TMP/hand_landmarker.task"
curl -fsSL "$POSE_URL" -o "$TMP/pose_landmarker_lite.task"
curl -fsSL "$LICENSE_URL" -o "$TMP/LICENSE"

rm -rf "$DEST"
mkdir -p "$DEST/wasm" "$DEST/models"
cp "$PKG/vision_bundle.mjs" "$DEST/vision_bundle.mjs"
# The classic (non-module) loader and its no-SIMD twin. FilesetResolver picks
# one by testing the browser for WebAssembly SIMD.
for f in vision_wasm_internal.js vision_wasm_internal.wasm vision_wasm_nosimd_internal.js vision_wasm_nosimd_internal.wasm; do
  cp "$PKG/wasm/$f" "$DEST/wasm/$f"
done
mv "$TMP/face_landmarker.task" "$TMP/hand_landmarker.task" "$TMP/pose_landmarker_lite.task" "$DEST/models/"
mv "$TMP/LICENSE" "$DEST/LICENSE"

cat > "$DEST/NOTICE.md" <<EOF
# MediaPipe files in Lucent

These files are Google's, used unchanged under the Apache License 2.0 (see LICENSE in this folder).

- wasm/ — from the npm package @mediapipe/tasks-vision $VERSION (author mediapipe@google.com, license Apache-2.0).
- vision_bundle.mjs — the same package's JavaScript module, unchanged, for pages that load the reader without a build step (public/live-avatar).
- models/face_landmarker.task — $FACE_URL
  Bundle: BlazeFace short-range face detector, Face Mesh V2 (478 landmarks), Blendshape V2 (52 scores).
- models/hand_landmarker.task — $HAND_URL
  Bundle: palm detector and hand landmark model (21 landmarks per hand).
- models/pose_landmarker_lite.task — $POSE_URL
  Bundle: pose detector and the lite pose landmark model (33 landmarks, each with a visibility score).
- LICENSE — $LICENSE_URL

MediaPipe: https://github.com/google-ai-edge/mediapipe
Model cards: https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker, .../hand_landmarker and .../pose_landmarker

Lucent loads all of these from its own origin (/mediapipe/...). Nothing is fetched from Google at runtime.
Re-create with: scripts/vendor-mediapipe.sh
EOF

( cd "$DEST" && shasum -a 256 vision_bundle.mjs wasm/* models/* LICENSE > SHA256SUMS )
echo "Vendored @mediapipe/tasks-vision $VERSION into $DEST"
cat "$DEST/SHA256SUMS"
du -sh "$DEST"
