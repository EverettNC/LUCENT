# MediaPipe files in Lucent

These files are Google's, used unchanged under the Apache License 2.0 (see LICENSE in this folder).

- wasm/ — from the npm package @mediapipe/tasks-vision 1.1.0 (author mediapipe@google.com, license Apache-2.0).
- vision_bundle.mjs — the same package's JavaScript module, unchanged, for pages that load the reader without a build step (public/live-avatar).
- models/face_landmarker.task — https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
  Bundle: BlazeFace short-range face detector, Face Mesh V2 (478 landmarks), Blendshape V2 (52 scores).
- models/hand_landmarker.task — https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
  Bundle: palm detector and hand landmark model (21 landmarks per hand).
- models/pose_landmarker_lite.task — https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task
  Bundle: pose detector and the lite pose landmark model (33 landmarks, each with a visibility score).
- LICENSE — https://raw.githubusercontent.com/google-ai-edge/mediapipe/master/LICENSE

MediaPipe: https://github.com/google-ai-edge/mediapipe
Model cards: https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker, .../hand_landmarker and .../pose_landmarker

Lucent loads all of these from its own origin (/mediapipe/...). Nothing is fetched from Google at runtime.
Re-create with: scripts/vendor-mediapipe.sh
