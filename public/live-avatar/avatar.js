/**
 * Everett's live avatar. He starts it, talks the way he talks, and a still of
 * his own face moves with him: mouth, eyes, brows, head, live. His voice is
 * his own voice, carried with the picture when he records.
 *
 * It reads his face through Lucent: the reader is Google's MediaPipe Face
 * Landmarker loaded from Lucent's own vendored files (/mediapipe), the same
 * files and the same settings as Lucent's reader (src/lib/reader/engine.ts):
 * VIDEO mode, the graphics card first and the processor if the card will not
 * start, and the page says which one ran. Nothing is fetched from the
 * internet and nothing leaves this machine.
 *
 * The geometry is in mesh.js; this file is the camera, the reader, the stills,
 * the drawing (WebGL) and the recording.
 */
import { bodyGrid, bodyPixels, buildRig, INNER_LIPS, mouthGap, poseBody, mouthUv, OneEuro, neutralOf, poseRig, roomAround, toPixels, turnAmount } from "./mesh.js";

const BASE = "/mediapipe";
const FILES = {
  bundle: `${BASE}/vision_bundle.mjs`,
  wasmLoader: `${BASE}/wasm/vision_wasm_internal.js`,
  wasmBinary: `${BASE}/wasm/vision_wasm_internal.wasm`,
  faceModel: `${BASE}/models/face_landmarker.task`,
  poseModel: `${BASE}/models/pose_landmarker_lite.task`,
};
// A still is drawn at most this wide or tall: plenty for a face, and light on the iMac's 4 GB card.
const STILL_MAX = 1280;
// Straight on: the nose within this share of half the eye span from the middle.
const STRAIGHT_ON = 0.18;
// Mouth closed for the face still, open for the mouth still (gap over eye span).
const CLOSED = 0.06;
const OPEN = 0.12;
// A portrait may be turned a little more than a camera still.
const PORTRAIT_TURN = 0.35;

const $ = (id) => document.getElementById(id);
const el = {
  start: $("start"), takeFace: $("takeFace"), takeMouth: $("takeMouth"), portrait: $("portrait"),
  keep: $("keep"), square: $("square"), forget: $("forget"), view: $("view"), record: $("record"), mirror: $("mirror"), hear: $("hear"),
  stage: $("stage"), cam: $("cam"), canvas: $("avatar"), camEmpty: $("camEmpty"), avEmpty: $("avEmpty"),
  delegate: $("delegate"), faceSeen: $("faceSeen"), fps: $("fps"), ms: $("ms"), mouthState: $("mouthState"), bodyState: $("bodyState"), say: $("say"),
};
const say = (text) => {
  el.say.textContent = text;
  if (!el.avEmpty.hidden) el.avEmpty.textContent = text;
};

// ---------------------------------------------------------------------------
// The reader, from Lucent's own files.
// ---------------------------------------------------------------------------

async function missingFiles() {
  const missing = [];
  for (const url of Object.values(FILES)) {
    try {
      const res = await fetch(url, { method: "HEAD" });
      const type = res.headers.get("content-type") || "";
      if (!res.ok) missing.push(`${url} answered HTTP ${res.status}`);
      else if (type.includes("text/html")) missing.push(`${url} answered a page, not the file`);
    } catch (err) {
      missing.push(`${url} could not be fetched: ${err.message || err}`);
    }
  }
  return missing;
}

let reader = null; // { landmarker, pose, delegate, poseDelegate, poseReason }
let lastTs = 0;

async function openReader() {
  const missing = await missingFiles();
  if (missing.length) throw new Error(`Lucent's reader files are missing: ${missing.join("; ")}`);
  const vision = await import(FILES.bundle);
  const fileset = await vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
  const make = async (create) => {
    const errors = [];
    for (const delegate of ["GPU", "CPU"]) {
      try {
        return { task: await create(delegate), delegate };
      } catch (err) {
        errors.push(`${delegate}: ${err.message || err}`);
      }
    }
    return { task: null, delegate: null, reason: errors.join("; ") };
  };
  const face = await make((delegate) => vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: FILES.faceModel, delegate },
    runningMode: "VIDEO",
    numFaces: 1,
  }));
  if (!face.task) throw new Error(`the face reader did not start (${face.reason})`);
  // The body: Lucent's own lite pose model, the same one Lucent's reader runs.
  const pose = await make((delegate) => vision.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: FILES.poseModel, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
  }));
  return { landmarker: face.task, delegate: face.delegate, pose: pose.task, poseDelegate: pose.delegate, poseReason: pose.reason || null };
}

/** Read one frame. MediaPipe's VIDEO mode needs strictly rising timestamps. */
function read(source, withBody = true) {
  const next = () => {
    let ts = performance.now();
    if (ts <= lastTs) ts = lastTs + 0.001;
    lastTs = ts;
    return ts;
  };
  const t0 = performance.now();
  const result = reader.landmarker.detectForVideo(source, next());
  const faces = (result.faceLandmarks || []).map((pts) => pts.map((p) => [p.x, p.y, p.z]));
  let bodies = [];
  if (withBody && reader.pose) {
    const pr = reader.pose.detectForVideo(source, next());
    bodies = (pr.landmarks || []).map((pts) => ({
      landmarks: pts.map((p) => [p.x, p.y, p.z]),
      visibility: pts.map((p) => (Number.isFinite(p.visibility) ? p.visibility : 0)),
    }));
  }
  return { faces, bodies, ms: performance.now() - t0 };
}

// ---------------------------------------------------------------------------
// Drawing: the still through the rig's triangles, on the graphics card.
// ---------------------------------------------------------------------------

const gl = el.canvas.getContext("webgl", { depth: true, preserveDrawingBuffer: true, premultipliedAlpha: false, alpha: false, antialias: true });
const VS = `
attribute vec2 aPos; attribute vec2 aUv; attribute float aDepth; uniform vec2 uSize; varying vec2 vUv;
void main() { vUv = aUv; gl_Position = vec4(aPos.x / uSize.x * 2.0 - 1.0, 1.0 - aPos.y / uSize.y * 2.0, clamp(aDepth / (2.0 * uSize.x), -0.99, 0.99), 1.0); }`;
const FS_TEX = `
precision mediump float; uniform sampler2D uTex; varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(uTex, vUv).rgb, 1.0); }`;
// The inside of the mouth before an open-mouth still of his own teeth is taken:
// drawn, not photographed. vUv.x is 1 along the upper inner lip and 0 along the
// lower one, carried across each mouth triangle, so it follows the lips' curve.
// uMouth is the mouth's centre and half its width and height on the canvas.
// A row of upper teeth hangs from the upper lip (never taller than a share of
// the mouth's width), the tongue lies along the bottom, and the back is dark.
const FS_DARK = `
precision mediump float; varying vec2 vUv; uniform vec4 uMouth; uniform vec2 uCanvas;
void main() {
  vec2 p = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);
  float u = (p.x - uMouth.x) / max(uMouth.z, 1.0);
  float open = 2.0 * uMouth.w;
  float fromTop = (1.0 - vUv.x) * open;
  float side = smoothstep(0.55, 1.0, abs(u));
  vec3 back = vec3(0.045, 0.014, 0.016);
  vec3 c = mix(back, vec3(0.20, 0.06, 0.06), side);
  // Tongue: low in the mouth, wide in the middle.
  float tongue = smoothstep(0.42, 0.18, vUv.x) * (1.0 - smoothstep(0.55, 0.85, abs(u)));
  c = mix(c, vec3(0.62, 0.26, 0.27) * (0.75 + 0.25 * (1.0 - vUv.x)), tongue * 0.9);
  // Upper teeth: their height is set by the mouth's width, the gaps by their place.
  float teethH = 0.11 * 2.0 * uMouth.z;
  float teeth = (1.0 - smoothstep(teethH * 0.85, teethH, fromTop)) * (1.0 - smoothstep(0.6, 0.92, abs(u)));
  float k = abs(fract(u * 3.2 + 0.5) - 0.5);
  float gap = smoothstep(0.0, 0.07, k);
  vec3 tooth = vec3(0.90, 0.88, 0.82) * (0.78 + 0.22 * gap) * (1.0 - 0.35 * abs(u));
  c = mix(c, tooth, teeth);
  gl_FragColor = vec4(c, 1.0);
}`;

function program(fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "aPos");
  gl.bindAttribLocation(p, 1, "aUv");
  gl.bindAttribLocation(p, 2, "aDepth");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

const draw = gl ? {
  tex: program(FS_TEX),
  dark: program(FS_DARK),
  pos: gl.createBuffer(),
  depth: gl.createBuffer(),
  uv: gl.createBuffer(),
  uvMouth: gl.createBuffer(),
  faceIdx: gl.createBuffer(),
  mouthIdx: gl.createBuffer(),
  upperLip: gl.createBuffer(),
  gridPos: gl.createBuffer(),
  gridUv: gl.createBuffer(),
  gridIdx: gl.createBuffer(),
  gridCount: 0,
  faceTex: gl.createTexture(),
  mouthTex: gl.createTexture(),
  faceCount: 0,
  mouthCount: 0,
} : null;

function upload(tex, image) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

const flat = (pairs) => Float32Array.from(pairs.flat());

function setRig(rig, image) {
  el.canvas.width = rig.w;
  el.canvas.height = rig.h;
  upload(draw.faceTex, image);
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.pos);
  gl.bufferData(gl.ARRAY_BUFFER, flat(rig.ref), gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.uv);
  gl.bufferData(gl.ARRAY_BUFFER, flat(rig.uv), gl.STATIC_DRAW);
  state.depth = new Float32Array(rig.ref.length);
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.depth);
  gl.bufferData(gl.ARRAY_BUFFER, state.depth, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.uvMouth);
  gl.bufferData(gl.ARRAY_BUFFER, flat(rig.uv), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, draw.faceIdx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(rig.faceTris.flat()), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, draw.mouthIdx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(rig.mouthTris.flat()), gl.STATIC_DRAW);
  // 1 on the upper inner lip, 0 on the lower, a half at the corners.
  const UPPER_INNER = new Set([191, 80, 81, 82, 13, 312, 311, 310, 415]);
  const weight = new Float32Array(rig.ref.length * 2);
  for (let i = 0; i < rig.ref.length; i++) weight[2 * i] = UPPER_INNER.has(i) ? 1 : i === 78 || i === 308 ? 0.5 : 0;
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.upperLip);
  gl.bufferData(gl.ARRAY_BUFFER, weight, gl.STATIC_DRAW);
  draw.faceCount = rig.faceTris.length * 3;
  draw.innerCount = rig.outerStart * 3;
  draw.innerFace = rig.innerFace * 3;
  // The body backdrop: a grid over the whole still, moved by the body points.
  const grid = bodyGrid(rig.w, rig.h);
  state.grid = grid;
  state.gridTargets = Float32Array.from(grid.pts.flat());
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.gridPos);
  gl.bufferData(gl.ARRAY_BUFFER, state.gridTargets, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.gridUv);
  gl.bufferData(gl.ARRAY_BUFFER, flat(grid.uv), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, draw.gridIdx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(grid.tris.flat()), gl.STATIC_DRAW);
  draw.gridCount = grid.tris.length * 3;
  draw.mouthCount = rig.mouthTris.length * 3;
}

function setMouth(uv, image) {
  upload(draw.mouthTex, image);
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.uvMouth);
  gl.bufferData(gl.ARRAY_BUFFER, flat(uv), gl.STATIC_DRAW);
}

function render(rig, targets, withTeeth, gridTargets, depth) {
  gl.viewport(0, 0, rig.w, rig.h);
  gl.clearColor(0.035, 0.035, 0.043, 1);
  gl.clearDepth(1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.disableVertexAttribArray(2);
  gl.vertexAttrib1f(2, 0);
  const useTex = () => {
    gl.useProgram(draw.tex);
    gl.uniform2f(gl.getUniformLocation(draw.tex, "uSize"), rig.w, rig.h);
    gl.uniform1i(gl.getUniformLocation(draw.tex, "uTex"), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, draw.faceTex);
  };
  if (gridTargets) {
    // The body first: the whole still through the grid the body points moved.
    useTex();
    gl.bindBuffer(gl.ARRAY_BUFFER, draw.gridPos);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, gridTargets);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, draw.gridUv);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, draw.gridIdx);
    gl.drawElements(gl.TRIANGLES, draw.gridCount, gl.UNSIGNED_SHORT, 0);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.pos);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, targets);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // Around the face (the rings, and the edge when the body is still): the
  // still, drawn through the live shape, behind the face.
  useTex();
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.uv);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, draw.faceIdx);
  const aroundEnd = gridTargets ? draw.innerCount : draw.faceCount;
  gl.drawElements(gl.TRIANGLES, aroundEnd - draw.innerFace, gl.UNSIGNED_SHORT, draw.innerFace * 2);

  // The inside of the mouth: his own teeth from the open-mouth still, or drawn.
  // It sits behind the face, so a turned head's nose and cheek cover it.
  const p = withTeeth ? draw.tex : draw.dark;
  gl.useProgram(p);
  gl.uniform2f(gl.getUniformLocation(p, "uSize"), rig.w, rig.h);
  if (!withTeeth) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const i of INNER_LIPS) {
      const x = targets[2 * i], y = targets[2 * i + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    gl.uniform4f(gl.getUniformLocation(p, "uMouth"), (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2);
    gl.uniform2f(gl.getUniformLocation(p, "uCanvas"), rig.w, rig.h);
  }
  if (withTeeth) {
    gl.uniform1i(gl.getUniformLocation(p, "uTex"), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, draw.mouthTex);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, withTeeth ? draw.uvMouth : draw.upperLip);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, draw.mouthIdx);
  gl.drawElements(gl.TRIANGLES, draw.mouthCount, gl.UNSIGNED_SHORT, 0);

  // The face itself last, nearest first wins: when the head turns, the nose
  // hides the far cheek instead of the cheek folding over it.
  useTex();
  gl.bindBuffer(gl.ARRAY_BUFFER, draw.uv);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  if (depth) {
    gl.bindBuffer(gl.ARRAY_BUFFER, draw.depth);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, depth);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LESS);
  gl.depthMask(true);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, draw.faceIdx);
  gl.drawElements(gl.TRIANGLES, draw.innerFace, gl.UNSIGNED_SHORT, 0);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.disableVertexAttribArray(2);
}

// ---------------------------------------------------------------------------
// Stills: his face, and his open mouth.
// ---------------------------------------------------------------------------

const state = {
  stream: null,
  rig: null,
  faceStill: null, // { canvas, landmarks }
  mouthStill: null,
  targets: null,
  smoother: new OneEuro(),
  frames: 0,
  fpsSince: performance.now(),
  recorder: null,
  mic: null,
  monitor: null,
  portrait: null, // the portrait's file name, when the avatar's face is a portrait
  neutral: null, // his own live face at rest (neutralOf), so the still moves by what his face does beyond it
  squareNext: false, // square up on the next good frame
  bodyStill: null, // bodyPixels of the still's body
  bodyRest: null, // bodyPixels of his live body when he squared up
  grid: null,
  gridTargets: null,
  bodySmoother: new OneEuro(),
};

/** A frame or picture, drawn at most STILL_MAX on its long side. */
function stillFrom(source, w, h) {
  const k = Math.min(1, STILL_MAX / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
  return c;
}

/** Read one still and say plainly if it will not do. */
function readStill(canvas, want) {
  const { faces, bodies } = read(canvas);
  if (faces.length !== 1) return { error: faces.length ? "More than one face is in the picture." : "No face was found in the picture." };
  const lm = faces[0];
  const px = toPixels(lm, canvas.width, canvas.height);
  const turnLimit = want === "portrait" ? PORTRAIT_TURN : STRAIGHT_ON;
  if (Math.abs(turnAmount(px)) > turnLimit) return { error: "The head is turned. Look straight at the camera and take it again." };
  const gap = mouthGap(px);
  if (want === "closed" && gap > CLOSED) return { error: "The mouth is open. Close your mouth for the face still and take it again." };
  if (want === "open" && gap < OPEN) return { error: "The mouth is not open enough. Open wide enough to show your teeth and take it again." };
  if (want === "closed") {
    const tight = roomAround(lm, canvas.width, canvas.height);
    if (tight) return { error: tight };
  }
  return { landmarks: lm, gap, body: bodies[0] || null };
}

/**
 * A portrait cropped close to the head: give it room by carrying its own edge
 * pixels outward, so the rings around the face have somewhere to sit. The
 * face itself is untouched.
 */
function withRoom(canvas, landmarks) {
  let c = canvas, lm = landmarks;
  for (let i = 0; i < 3 && roomAround(lm, c.width, c.height); i++) {
    const padX = Math.round(c.width * 0.3), padY = Math.round(c.height * 0.3);
    const W = c.width + 2 * padX, H = c.height + 2 * padY;
    const k = Math.min(1, STILL_MAX / Math.max(W, H));
    const out = document.createElement("canvas");
    out.width = Math.round(W * k);
    out.height = Math.round(H * k);
    const g = out.getContext("2d");
    g.scale(k, k);
    g.drawImage(c, padX, padY);
    g.drawImage(c, 0, 0, 1, c.height, 0, padY, padX, c.height);
    g.drawImage(c, c.width - 1, 0, 1, c.height, padX + c.width, padY, padX, c.height);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const top = Math.round(padY * k), bottom = Math.round((padY + c.height) * k);
    g.drawImage(out, 0, top, out.width, 1, 0, 0, out.width, top);
    g.drawImage(out, 0, bottom - 1, out.width, 1, 0, bottom, out.width, out.height - bottom);
    lm = lm.map(([x, y, z]) => [(x * c.width + padX) / W, (y * c.height + padY) / H, z]);
    c = out;
  }
  return { canvas: c, landmarks: lm };
}

/** Use a portrait as the avatar's face, whatever loaded it (the button or the drop folder). */
async function usePortrait(blob, name) {
  if (!reader) {
    say("Loading Lucent's reader…");
    reader = await openReader();
    el.delegate.textContent = reader.delegate === "GPU" ? "graphics card" : "processor";
  }
  const bmp = await createImageBitmap(blob);
  const still = stillFrom(bmp, bmp.width, bmp.height);
  bmp.close();
  const got = readStill(still, "portrait");
  if (got.error) {
    say(`That portrait will not do. ${got.error}`);
    return false;
  }
  const roomy = withRoom(still, got.landmarks);
  const body = reader.pose ? read(roomy.canvas).bodies[0] || null : null;
  useFaceStill(roomy.canvas, roomy.landmarks, body);
  state.portrait = name;
  state.neutral = null;
  state.bodyRest = null;
  state.squareNext = true;
  // A portrait with the mouth open already shows his teeth: use them inside the mouth.
  if (got.gap > CLOSED) useMouthStill(roomy.canvas, roomy.landmarks);
  say(state.stream
    ? `Your portrait is the avatar now (${name}). Look at the camera, mouth closed, and it squares up to your face.`
    : `Your portrait is the avatar now (${name}). Press Start camera and look at it, mouth closed, and it squares up to your face.`);
  return true;
}

/** The drop folder: a portrait saved as portrait.jpg, .jpeg or .png in "Live avatar portrait" in his Pictures. */
async function portraitFromFolder() {
  for (const name of ["portrait.jpg", "portrait.jpeg", "portrait.png", "portrait.JPG", "portrait.PNG"]) {
    try {
      const res = await fetch(`./my-portrait/${name}`, { cache: "no-store" });
      if (res.ok && (res.headers.get("content-type") || "").startsWith("image/")) return { blob: await res.blob(), name };
    } catch {
      // no folder, or nothing in it
    }
  }
  return null;
}

function useFaceStill(canvas, landmarks, body = null) {
  const rig = buildRig(landmarks, canvas.width, canvas.height);
  state.bodyStill = body ? bodyPixels(body, canvas.width, canvas.height) : null;
  state.bodyRest = state.bodyStill; // a camera still is his own body at rest; a portrait waits for squaring up
  state.bodySmoother.reset();
  state.faceStill = { canvas, landmarks };
  state.rig = rig;
  state.targets = Float32Array.from(rig.ref.flat());
  state.smoother.reset();
  // A camera still is his own face at rest; a portrait waits to be squared up to his live face.
  state.neutral = neutralOf(landmarks, canvas.width, canvas.height);
  state.squareNext = false;
  el.square.disabled = false;
  setRig(rig, canvas);
  // A mouth still belongs with the face it was taken with.
  state.mouthStill = null;
  el.mouthState.textContent = "drawn";
  el.avEmpty.hidden = true;
  el.takeMouth.disabled = !state.stream;
  el.keep.disabled = false;
  el.record.disabled = !state.stream;
  render(rig, state.targets, false);
}

function useMouthStill(canvas, landmarks) {
  state.mouthStill = { canvas, landmarks };
  setMouth(mouthUv(state.rig, landmarks, canvas.width, canvas.height), canvas);
  el.mouthState.textContent = "his own teeth";
}

el.takeFace.addEventListener("click", () => {
  if (!reader || !el.cam.videoWidth) return;
  const still = stillFrom(el.cam, el.cam.videoWidth, el.cam.videoHeight);
  const got = readStill(still, "closed");
  if (got.error) return say(got.error);
  useFaceStill(still, got.landmarks, got.body);
  state.portrait = null;
  say("Face taken. Talk, and the avatar moves with you. For your own teeth inside the mouth, press Take my open mouth.");
});

el.takeMouth.addEventListener("click", () => {
  if (!reader || !state.rig || !el.cam.videoWidth) return;
  const still = stillFrom(el.cam, el.cam.videoWidth, el.cam.videoHeight);
  const got = readStill(still, "open");
  if (got.error) return say(got.error);
  useMouthStill(still, got.landmarks);
  say("Open mouth taken. When you open your mouth now, the avatar shows your own teeth.");
});

el.portrait.addEventListener("change", async () => {
  const file = el.portrait.files && el.portrait.files[0];
  el.portrait.value = "";
  if (!file) return;
  try {
    await usePortrait(file, file.name);
  } catch (err) {
    say(`That picture could not be opened: ${err.message || err}`);
  }
});

// ---------------------------------------------------------------------------
// Keeping the stills on this Mac (only when he presses Keep).
// ---------------------------------------------------------------------------

const DB = "lucent-live-avatar";
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("stills");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function store(op, key, value) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction("stills", op === "get" ? "readonly" : "readwrite");
    const s = tx.objectStore("stills");
    const r = op === "get" ? s.get(key) : op === "put" ? s.put(value, key) : s.delete(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
const toBlob = (canvas) => new Promise((res) => canvas.toBlob(res, "image/png"));
async function toCanvas(blob) {
  const bmp = await createImageBitmap(blob);
  const c = stillFrom(bmp, bmp.width, bmp.height);
  bmp.close();
  return c;
}

el.keep.addEventListener("click", async () => {
  if (!state.faceStill) return;
  const pack = async (s) => s && { png: await toBlob(s.canvas), landmarks: s.landmarks };
  await store("put", "face", { ...(await pack(state.faceStill)), portrait: state.portrait });
  if (state.mouthStill) await store("put", "mouth", await pack(state.mouthStill));
  else await store("delete", "mouth");
  el.forget.disabled = false;
  say("Kept on this Mac, in this browser only. Next time it opens with your face ready.");
});

el.forget.addEventListener("click", async () => {
  await store("delete", "face");
  await store("delete", "mouth");
  el.forget.disabled = true;
  say("The kept stills are gone from this Mac. The one on screen stays until you close the page.");
});

async function restore() {
  try {
    const face = await store("get", "face");
    if (!face) return;
    useFaceStill(await toCanvas(face.png), face.landmarks);
    if (face.portrait) {
      state.portrait = face.portrait;
      state.neutral = null;
      state.squareNext = true;
    }
    const mouth = await store("get", "mouth");
    if (mouth) useMouthStill(await toCanvas(mouth.png), mouth.landmarks);
    el.forget.disabled = false;
    say("Your kept face is ready.");
  } catch (err) {
    say(`The kept stills could not be read: ${err.message || err}`);
  }
}

// ---------------------------------------------------------------------------
// The camera and the live loop.
// ---------------------------------------------------------------------------

el.start.addEventListener("click", async () => {
  el.start.disabled = true;
  try {
    if (!gl) throw new Error("this browser gave no WebGL, so the avatar cannot be drawn");
    say("Loading Lucent's reader…");
    if (!reader) {
      reader = await openReader();
      el.delegate.textContent = reader.delegate === "GPU" ? "graphics card" : "processor";
    }
    say("Opening the camera…");
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
    el.cam.srcObject = state.stream;
    await el.cam.play();
    el.camEmpty.hidden = true;
    el.takeFace.disabled = false;
    el.takeMouth.disabled = !state.rig;
    el.record.disabled = !state.rig;
    el.start.textContent = "Camera on";
    if (!state.portrait) {
      const dropped = await portraitFromFolder();
      if (dropped) await usePortrait(dropped.blob, dropped.name);
    }
    if (!state.rig) await restore();
    if (!state.rig) say("Look straight at the camera, mouth closed, and press Take my face, or press Use a portrait.");
    else if (state.portrait) say(`Your portrait is the avatar (${state.portrait}). Look at the camera, mouth closed, and it squares up to your face.`);
    requestAnimationFrame(loop);
  } catch (err) {
    el.start.disabled = false;
    say(`It did not start: ${err.message || err}`);
  }
});

function loop() {
  if (!state.stream) return;
  if (el.cam.readyState >= 2 && el.cam.videoWidth) {
    const { faces, bodies, ms } = read(el.cam, !!state.bodyStill);
    el.ms.textContent = ms.toFixed(1);
    el.faceSeen.textContent = faces.length ? "seen" : "none";
    if (faces.length && state.rig) {
      const vw = el.cam.videoWidth, vh = el.cam.videoHeight;
      if (state.squareNext) {
        // Square up on a frame where he looks at the camera with his mouth closed.
        const px = toPixels(faces[0], vw, vh);
        if (Math.abs(turnAmount(px)) < STRAIGHT_ON && mouthGap(px) < CLOSED) {
          state.neutral = neutralOf(faces[0], vw, vh);
          state.bodyRest = bodies[0] ? bodyPixels(bodies[0], vw, vh) : null;
          state.bodySmoother.reset();
          state.squareNext = false;
          state.smoother.reset();
          say("Squared up to your face. Move, turn and talk, and the avatar moves with you. Press Square up again any time.");
        }
      }
      if (state.neutral) {
        const raw = poseRig(state.rig, faces[0], vw, vh, state.targets, state.neutral, state.depth);
        const steady = state.smoother.filter(raw, performance.now());
        let body = null;
        if (state.bodyStill && state.bodyRest && bodies[0]) {
          try {
            const moved = poseBody(state.rig, steady, state.bodyStill, bodyPixels(bodies[0], vw, vh), state.bodyRest, state.grid, state.gridTargets);
            if (moved) body = state.bodySmoother.filter(moved, performance.now());
          } catch (err) {
            body = null; // body points too close to pin this frame; the face still moves
          }
        }
        el.bodyState.textContent = !reader.pose ? "no reader" : !state.bodyStill ? "not in the still" : body ? "moving" : "still";
        render(state.rig, steady, !!state.mouthStill, body, state.depth);
      }
    }
    state.frames++;
    const now = performance.now();
    if (now - state.fpsSince >= 1000) {
      el.fps.textContent = String(Math.round((state.frames * 1000) / (now - state.fpsSince)));
      state.frames = 0;
      state.fpsSince = now;
    }
  }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
// Views, his voice, and recording.
// ---------------------------------------------------------------------------

el.square.addEventListener("click", () => {
  if (!state.rig) return;
  state.squareNext = true;
  say("Look at the camera with your mouth closed and hold still a moment.");
});

el.view.addEventListener("click", () => {
  const solo = el.stage.classList.toggle("solo");
  el.view.textContent = solo ? "Side by side" : "Avatar only";
});
el.mirror.addEventListener("change", () => el.stage.classList.toggle("mirrored", el.mirror.checked));
el.canvas.addEventListener("dblclick", () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else el.canvas.parentElement.requestFullscreen();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "f" && !e.metaKey && !e.ctrlKey && e.target === document.body) {
    if (document.fullscreenElement) document.exitFullscreen();
    else el.canvas.parentElement.requestFullscreen();
  }
});

async function micStream() {
  if (!state.mic) {
    state.mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
  }
  return state.mic;
}

el.hear.addEventListener("change", async () => {
  try {
    if (el.hear.checked) {
      const ctx = new AudioContext();
      ctx.createMediaStreamSource(await micStream()).connect(ctx.destination);
      state.monitor = ctx;
    } else if (state.monitor) {
      await state.monitor.close();
      state.monitor = null;
    }
  } catch (err) {
    el.hear.checked = false;
    say(`The microphone did not open: ${err.message || err}`);
  }
});

function pickType() {
  for (const t of ["video/mp4;codecs=avc1,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}

el.record.addEventListener("click", async () => {
  if (state.recorder) {
    state.recorder.stop();
    return;
  }
  try {
    const type = pickType();
    if (!type) throw new Error("this browser cannot record video");
    const out = el.canvas.captureStream(30);
    for (const t of (await micStream()).getAudioTracks()) out.addTrack(t);
    const chunks = [];
    const rec = new MediaRecorder(out, { mimeType: type, videoBitsPerSecond: 8_000_000 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: type.split(";")[0] });
      const stamp = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const name = `Everett live avatar ${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(stamp.getDate())} ${pad(stamp.getHours())}${pad(stamp.getMinutes())}.${type.includes("mp4") ? "mp4" : "webm"}`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      state.recorder = null;
      el.record.textContent = "Record with my voice";
      say(`Saved to Downloads: ${name}`);
    };
    rec.start(1000);
    state.recorder = rec;
    el.record.textContent = "Stop recording";
    say("Recording the avatar with your voice.");
  } catch (err) {
    say(`Recording did not start: ${err.message || err}`);
  }
});
