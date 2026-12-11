/**
 * The live avatar's geometry, run for real under node --test.
 *
 * The face used here is Google's own canonical face (MediaPipe's
 * canonical_face_model.obj, Apache-2.0, in fixtures/): the 468 points of the
 * same Face Mesh Lucent's reader returns, laid out flat and straight on by
 * Google's texture coordinates. No face here is made up.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  area2,
  buildRig,
  EYE_LOOPS,
  faceSize,
  INNER_LIPS,
  mouthGap,
  mouthUv,
  OneEuro,
  poseRig,
  RINGS,
  roomAround,
  shapeOf,
  neutralOf,
  bestFit,
  TURN_LIMIT,
  RIGID,
  thinPlate,
  bodyGrid,
  poseBody,
  toPixels,
  turnAmount,
} from "../../../public/live-avatar/mesh.js";

/** Google's canonical face as 468 normalized [x, y, z] points, y down. */
function canonicalFace() {
  const text = readFileSync(fileURLToPath(new URL("./fixtures/canonical_face_model.obj", import.meta.url)), "utf8");
  const v = [], vt = [], uvOf = new Map();
  for (const line of text.split("\n")) {
    const s = line.trim().split(/\s+/);
    if (s[0] === "v") v.push(s.slice(1, 4).map(Number));
    else if (s[0] === "vt") vt.push(s.slice(1, 3).map(Number));
    else if (s[0] === "f") {
      for (const p of s.slice(1)) {
        const [a, b] = p.split("/").map((x) => Number(x) - 1);
        uvOf.set(a, b);
      }
    }
  }
  assert.equal(v.length, 468);
  // Depth in the same units as the texture layout (the model is in centimetres,
  // about 15.7 of them across the layout's width), nearer the camera smaller.
  const span = (Math.max(...v.map((p) => p[0])) - Math.min(...v.map((p) => p[0]))) / (Math.max(...vt.map((t) => t[0])) - Math.min(...vt.map((t) => t[0])));
  return v.map((xyz, i) => {
    const [u, w] = vt[uvOf.get(i)];
    return [u, 1 - w, -xyz[2] / span];
  });
}

/**
 * Google's canonical face as a real head in 3D, every coordinate from the
 * model itself (not the flat texture layout): about 1 across, centred on 0.5,
 * y down, nearer the camera smaller. This is the face to turn.
 */
function canonicalHead() {
  const text = readFileSync(fileURLToPath(new URL("./fixtures/canonical_face_model.obj", import.meta.url)), "utf8");
  const v = [];
  for (const line of text.split("\n")) {
    const s = line.trim().split(/\s+/);
    if (s[0] === "v") v.push(s.slice(1, 4).map(Number));
  }
  const xs = v.map((p) => p[0]);
  const span = Math.max(...xs) - Math.min(...xs);
  return v.map(([x, y, z]) => [0.5 + x / span, 0.5 - y / span, -z / span]);
}

/** A head turned by yaw (left-right) and pitch (nod) radians about its rigid centre, seen straight on. */
function turned(face, yaw, pitch, w, h) {
  const px = face.map(([x, y, z]) => [x * w, y * h, z * w]);
  const c = [0, 0, 0];
  for (const i of RIGID) for (let k = 0; k < 3; k++) c[k] += px[i][k] / RIGID.length;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return px.map(([x, y, z]) => {
    let X = x - c[0], Y = y - c[1], Z = z - c[2];
    [X, Z] = [X * cy + Z * sy, -X * sy + Z * cy];
    [Y, Z] = [Y * cp - Z * sp, Y * sp + Z * cp];
    return [(X + c[0]) / w, (Y + c[1]) / h, (Z + c[2]) / w];
  });
}

/**
 * Points placed in a frame: face fills `size` of the frame, offset by (ox, oy).
 * Depth grows with the face, as the reader's does (it is on the frame width's scale).
 */
function placed(face, size, ox, oy) {
  return face.map(([x, y, z]) => [ox + x * size, oy + y * size, z * size]);
}

test("rig: the triangles cover the whole still, edge to edge, with nothing overlapping", () => {
  const face = placed(canonicalFace(), 0.6, 0.2, 0.15);
  const w = 1280, h = 960;
  const rig = buildRig(face, w, h);
  let total = 0;
  for (const [a, b, c] of [...rig.faceTris, ...rig.mouthTris]) total += Math.abs(area2(rig.ref, a, b, c)) / 2;
  assert.ok(Math.abs(total - w * h) / (w * h) < 1e-6, `triangles cover ${total} of ${w * h}`);
  assert.equal(rig.ring.length, RINGS.length * 36);
});

test("rig: the inside of the mouth is its own set of triangles, made only of inner-lip points", () => {
  const rig = buildRig(placed(canonicalFace(), 0.6, 0.2, 0.15), 1280, 960);
  const inner = new Set(INNER_LIPS);
  assert.equal(rig.mouthTris.length, 18, "Google's mesh closes the mouth with 18 triangles");
  for (const t of rig.mouthTris) for (const i of t) assert.ok(inner.has(i));
  for (const t of rig.faceTris) assert.ok(!t.every((i) => inner.has(i)));
});

test("pose: the same face, read anywhere in the frame at any size, lands exactly on the still", () => {
  const canon = canonicalFace();
  const rig = buildRig(placed(canon, 0.6, 0.2, 0.15), 1280, 960);
  const live = placed(canon, 0.31, 0.47, 0.05); // smaller and off to one side
  const out = poseRig(rig, live, 640, 480);
  for (let i = 0; i < rig.ref.length; i++) {
    assert.ok(Math.abs(out[2 * i] - rig.ref[i][0]) < 1e-3, `x of point ${i}`);
    assert.ok(Math.abs(out[2 * i + 1] - rig.ref[i][1]) < 1e-3, `y of point ${i}`);
  }
});

test("pose: when the live mouth opens, the still's mouth opens with it, and the edge stays put", () => {
  const canon = canonicalFace();
  const rig = buildRig(placed(canon, 0.6, 0.2, 0.15), 1280, 960);
  const live = placed(canon, 0.6, 0.2, 0.15).map((p) => p.slice());
  // Lower inner lip and the lower lip line drop by 4% of the frame.
  const lower = [14, 87, 178, 88, 95, 317, 402, 318, 324];
  for (const i of lower) live[i][1] += 0.04;
  const out = poseRig(rig, live, 1280, 960);
  const k = rig.size / faceSize(toPixels(live, 1280, 960));
  assert.ok(out[2 * 14 + 1] - rig.ref[14][1] > 0.03 * 960 * k * 0.9, "lower lip did not drop");
  assert.ok(Math.abs(out[2 * 13 + 1] - rig.ref[13][1]) < 0.02 * 960, "upper lip moved too far");
  for (let i = rig.borderStart; i < rig.borderEnd; i++) {
    assert.equal(out[2 * i], Math.fround(rig.ref[i][0]));
    assert.equal(out[2 * i + 1], Math.fround(rig.ref[i][1]));
  }
  assert.ok(mouthGap(toPixels(live, 1280, 960)) > mouthGap(rig.ref));
});

test("pose: the rings carry their share of the outline's movement", () => {
  const canon = canonicalFace();
  const rig = buildRig(placed(canon, 0.6, 0.2, 0.15), 1280, 960);
  const live = placed(canon, 0.6, 0.2, 0.15).map((p) => p.slice());
  live[152][1] += 0.05; // chin down
  const out = poseRig(rig, live, 1280, 960);
  const chinMove = out[2 * 152 + 1] - rig.ref[152][1];
  for (const r of rig.ring.filter((q) => q.oval === 152)) {
    const ringMove = out[2 * r.index + 1] - rig.ref[r.index][1];
    const dxFace = out[2 * 152] - rig.ref[152][0];
    assert.ok(Math.abs(ringMove - chinMove * r.follow) < 1e-3, `ring at ${r.follow}`);
    assert.ok(Math.abs(out[2 * r.index] - rig.ref[r.index][0] - dxFace * r.follow) < 1e-3);
  }
});

test("the canonical face reads as straight on, mouth closed", () => {
  const px = toPixels(placed(canonicalFace(), 0.6, 0.2, 0.15), 1280, 960);
  assert.ok(Math.abs(turnAmount(px)) < 0.05);
  assert.ok(mouthGap(px) < 0.05);
});

test("open-mouth still: only the inner-lip texture places change", () => {
  const canon = canonicalFace();
  const rig = buildRig(placed(canon, 0.6, 0.2, 0.15), 1280, 960);
  const open = placed(canon, 0.6, 0.2, 0.15).map((p) => p.slice());
  for (const i of [14, 87, 178, 88, 95, 317, 402, 318, 324]) open[i][1] += 0.05;
  const uv = mouthUv(rig, open, 1280, 960);
  const inner = new Set(INNER_LIPS);
  for (let i = 0; i < uv.length; i++) {
    if (inner.has(i)) continue;
    assert.deepEqual(uv[i], rig.uv[i]);
  }
  assert.ok(uv[14][1] > rig.uv[14][1]);
});

test("One Euro: holds a still value still and follows a move", () => {
  const f = new OneEuro();
  let out;
  for (let t = 0; t <= 1000; t += 33) out = f.filter(Float32Array.of(5, 5), t);
  assert.equal(out[0], 5);
  for (let t = 1033; t <= 2500; t += 33) out = f.filter(Float32Array.of(105, 5), t);
  assert.ok(Math.abs(out[0] - 105) < 0.5, `still at ${out[0]} after the move`);
  assert.equal(out[1], 5);
});

test("rig: the whole picture is covered for a face near a corner too", () => {
  const w = 1280, h = 720;
  const rig = buildRig(placed(canonicalFace(), 0.45, 0.02, 0.5), w, h);
  let total = 0;
  for (const [a, b, c] of [...rig.faceTris, ...rig.mouthTris]) total += Math.abs(area2(rig.ref, a, b, c)) / 2;
  assert.ok(Math.abs(total - w * h) / (w * h) < 1e-6, `triangles cover ${total} of ${w * h}`);
});

test("rig: with iris points, each eye opening is a fan around its own iris", () => {
  // Google's canonical face has no iris points; the reader returns ten more
  // (468 to 477). Here each iris centre is put at the middle of its eye
  // opening, which is where a straight-ahead gaze puts it.
  const canon = canonicalFace();
  const mid = (loop) => [0, 1, 2].map((k) => loop.reduce((s, i) => s + canon[i][k], 0) / loop.length);
  const withIris = canon.concat([mid(EYE_LOOPS[0]), ...Array(4).fill(mid(EYE_LOOPS[0])), mid(EYE_LOOPS[1]), ...Array(4).fill(mid(EYE_LOOPS[1]))]);
  const rig = buildRig(placed(withIris, 0.6, 0.2, 0.15), 1280, 960);
  assert.equal(rig.irises.length, 2);
  for (const { iris, loop } of rig.irises) {
    const fan = rig.faceTris.filter((t) => t[0] === iris);
    assert.equal(fan.length, loop.length);
  }
  let total = 0;
  for (const [a, b, c] of [...rig.faceTris, ...rig.mouthTris]) total += Math.abs(area2(rig.ref, a, b, c)) / 2;
  assert.ok(Math.abs(total - 1280 * 960) / (1280 * 960) < 1e-6);
  // Look left: the iris centre moves in the live reading, and in the still with it.
  const live = placed(withIris, 0.6, 0.2, 0.15).map((p) => p.slice());
  live[468][0] -= 0.004;
  const out = poseRig(rig, live, 1280, 960);
  assert.ok(out[2 * 468] < rig.ref[468][0] - 2);
});

/** Every triangle that turns the other way after posing: a fold in the picture. */
function folds(rig, out) {
  const p = rig.ref.map((_, i) => [out[2 * i], out[2 * i + 1]]);
  let n = 0;
  for (const t of [...rig.faceTris, ...rig.mouthTris]) {
    const a = area2(rig.ref, ...t), b = area2(p, ...t);
    if (Math.abs(a) > 1e-6 && Math.sign(a) !== Math.sign(b)) n++;
  }
  return n;
}

test("pose: tilting the head up to 30 degrees either way folds no triangle", () => {
  const canon = canonicalFace();
  const w = 1280, h = 960;
  const still = placed(canon, 0.6, 0.2, 0.15);
  const rig = buildRig(still, w, h);
  const [cx, cy] = rig.center;
  for (const deg of [-30, -20, -10, 10, 20, 30]) {
    const a = (deg * Math.PI) / 180;
    const live = still.map(([x, y, z]) => {
      const X = x * w - cx, Y = y * h - cy;
      return [(cx + X * Math.cos(a) - Y * Math.sin(a)) / w, (cy + X * Math.sin(a) + Y * Math.cos(a)) / h, z];
    });
    const out = poseRig(rig, live, w, h);
    assert.equal(folds(rig, out), 0, `${deg} degrees`);
    // The face itself turns the whole way.
    const eye = Math.atan2(out[2 * 263 + 1] - out[2 * 33 + 1], out[2 * 263] - out[2 * 33]);
    assert.ok(Math.abs(eye - rig.angle - a) < 1e-3);
  }
});

test("rig: a face close to the left or top edge still covers the picture exactly, with nothing folded", () => {
  const canon = canonicalFace();
  for (const [size, ox, oy] of [[0.45, 0.02, 0.5], [0.5, 0.25, 0.003], [0.7, 0.15, 0.15]]) {
    const still = placed(canon, size, ox, oy);
    assert.equal(roomAround(still, 1280, 960), null);
    const rig = buildRig(still, 1280, 960);
    let total = 0;
    for (const [a, b, c] of [...rig.faceTris, ...rig.mouthTris]) total += Math.abs(area2(rig.ref, a, b, c)) / 2;
    assert.ok(Math.abs(total - 1280 * 960) / (1280 * 960) < 1e-6, `${size},${ox},${oy}: ${total}`);
    // Ring points in order along each line from the centre: outline, near ring, far ring, edge.
    for (let j = 0; j < 36; j++) {
      const r = (i) => Math.hypot(rig.ref[i][0] - rig.center[0], rig.ref[i][1] - rig.center[1]);
      const oval = rig.ring[j].oval;
      assert.ok(r(oval) < r(rig.ring[j].index) && r(rig.ring[j].index) < r(rig.ring[36 + j].index));
      assert.ok(r(rig.ring[36 + j].index) <= r(rig.borderStart + j) + 1e-9);
    }
  }
});

test("rig: a face that reaches the edge of the picture is refused, with the reason", () => {
  const still = placed(canonicalFace(), 0.5, 0.005, 0.2);
  assert.match(roomAround(still, 1280, 960), /reaches the edge/);
  assert.throws(() => buildRig(still, 1280, 960), /reaches the edge/);
});

test("pose: a 478-point still read live without iris points keeps each iris in its moving eye", () => {
  const canon = canonicalFace();
  const mid = (loop) => [0, 1, 2].map((k) => loop.reduce((s, i) => s + canon[i][k], 0) / loop.length);
  const withIris = canon.concat([...Array(5).fill(mid(EYE_LOOPS[0])), ...Array(5).fill(mid(EYE_LOOPS[1]))]);
  const rig = buildRig(placed(withIris, 0.6, 0.2, 0.15), 1280, 960);
  const live = placed(canon, 0.6, 0.2, 0.15).map((p) => p.slice()); // 468 points only
  for (const i of EYE_LOOPS[0]) live[i][1] += 0.01; // that eye's opening moves down
  const out = poseRig(rig, live, 1280, 960);
  const moved = rig.irises.find(({ loop }) => loop === EYE_LOOPS[0]);
  assert.ok(moved, "no iris found in the first eye");
  assert.ok(out[2 * moved.iris + 1] - rig.ref[moved.iris][1] > 3, "the iris stayed behind");
});

/** The canonical face with its proportions changed, as a different person or lens would give. */
function otherFace(canon) {
  return canon.map(([x, y, z]) => [0.5 + (x - 0.5) * 0.9, 0.5 + (y - 0.5) * 1.08 + 0.02 * (x - 0.5) ** 2, z]);
}

test("square up: at rest, a portrait keeps its own face exactly, whatever his live face looks like", () => {
  const canon = canonicalFace();
  const rig = buildRig(placed(canon, 0.3, 0.35, 0.3), 1280, 960); // a portrait: face small in a wide shot
  const rest = placed(otherFace(canon), 0.4, 0.1, 0.2); // his live face, another shape, elsewhere in the frame
  const neutral = neutralOf(rest, 1280, 720);
  const out = poseRig(rig, rest, 1280, 720, undefined, neutral);
  for (let i = 0; i < rig.ref.length; i++) {
    assert.ok(Math.abs(out[2 * i] - rig.ref[i][0]) < 1e-3 && Math.abs(out[2 * i + 1] - rig.ref[i][1]) < 1e-3, `point ${i}`);
  }
});

test("square up: when he moves, tilts, leans in and talks, the portrait follows with nothing folded", () => {
  const canon = canonicalFace();
  const w = 1280, h = 960;
  const rig = buildRig(placed(canon, 0.3, 0.35, 0.3), w, h);
  const restN = placed(otherFace(canon), 0.4, 0.3, 0.2);
  const neutral = neutralOf(restN, 1280, 720);
  // The jaw drops: every point below the upper inner lip moves down together.
  const lipY = restN[13][1];
  const lower = restN.map((p, i) => i).filter((i) => restN[i][1] > lipY + 1e-4);
  for (const [deg, dx, dy, grow] of [[0, 0.1, 0, 1], [15, -0.08, 0.05, 1.1], [-25, 0.12, -0.06, 0.9], [20, 0, 0.1, 1.2]]) {
    const a = (deg * Math.PI) / 180;
    const pc = [0.5 * 0.4 + 0.3, 0.55 * 0.4 + 0.2];
    const live = restN.map(([x, y, z], i) => {
      let X = (x - pc[0]) * 1280, Y = (y - pc[1]) * 720 + (lower.includes(i) ? 18 : 0);
      [X, Y] = [X * Math.cos(a) - Y * Math.sin(a), X * Math.sin(a) + Y * Math.cos(a)];
      return [(pc[0] * 1280 + dx * 1280 + X * grow) / 1280, (pc[1] * 720 + dy * 720 + Y * grow) / 720, z];
    });
    const out = poseRig(rig, live, 1280, 720, undefined, neutral);
    assert.equal(folds(rig, out), 0, `${deg} degrees, moved ${dx},${dy}, grown ${grow}`);
    // The portrait's face moved the way his did.
    const cx = rig.ref[1][0], ox = out[2], dir = Math.sign(dx);
    if (dir) assert.equal(Math.sign(ox - cx), dir);
    // And its mouth opened.
    assert.ok(out[2 * 14 + 1] - out[2 * 13 + 1] > rig.ref[14][1] - rig.ref[13][1] + 2);
  }
});

test("the upper lip rises only a little when the mouth opens, measured from under the nose", () => {
  const canon = canonicalFace();
  const rig = buildRig(placed(canon, 0.3, 0.35, 0.3), 1280, 960);
  const rest = placed(canon, 0.4, 0.3, 0.2);
  const neutral = neutralOf(rest, 1280, 720);
  const live = rest.map((p) => p.slice());
  live[13][1] -= 0.01; // the reader lifts the upper inner lip
  const out = poseRig(rig, live, 1280, 720, undefined, neutral);
  const full = (0.01 * 720 * rig.size) / neutral.size; // what a full rise would be in the portrait
  const rise = rig.ref[13][1] - out[2 * 13 + 1];
  assert.ok(rise > 0 && Math.abs(rise - full * 0.35) < full * 0.05, `rose ${rise}, a full rise is ${full}`);
});

test("thin-plate spline: passes through every pinned point, and pins in place leave everything in place", () => {
  const src = [[100, 80], [400, 120], [250, 300], [60, 420], [500, 460], [320, 40]];
  const dst = src.map(([x, y], i) => [x + (i % 2 ? 15 : -9), y + (i % 3) * 7]);
  const f = thinPlate(src, dst);
  src.forEach((p, i) => {
    const [x, y] = f(p[0], p[1]);
    assert.ok(Math.abs(x - dst[i][0]) < 1e-6 && Math.abs(y - dst[i][1]) < 1e-6, `pin ${i}`);
  });
  const g = thinPlate(src, src);
  for (const [x, y] of [[10, 10], [333, 222], [480, 90]]) {
    const [a, b] = g(x, y);
    assert.ok(Math.abs(a - x) < 1e-6 && Math.abs(b - y) < 1e-6);
  }
});

/** A body as the pose reader gives it: 33 points; only the ones named here are seen. */
function bodyAt(points) {
  const pts = Array.from({ length: 33 }, () => [0, 0]);
  const seen = new Array(33).fill(0);
  for (const [i, x, y] of points) { pts[i] = [x, y]; seen[i] = 0.99; }
  return { pts, seen };
}

test("body: when his wrist moves, the portrait's wrist moves with it; the face's ring and the edge stay pinned", () => {
  const canon = canonicalFace();
  const w = 1280, h = 960;
  const rig = buildRig(placed(canon, 0.25, 0.375, 0.08), w, h);
  const still = bodyAt([[11, 820, 560], [12, 460, 560], [13, 900, 760], [14, 380, 760], [15, 860, 900], [16, 420, 900]]);
  const rest = bodyAt([[11, 700, 500], [12, 500, 500], [13, 740, 620], [14, 460, 620], [15, 720, 700], [16, 480, 700]]);
  const live = bodyAt([[11, 700, 500], [12, 500, 500], [13, 740, 620], [14, 460, 620], [15, 720, 640], [16, 480, 700]]); // right wrist up 60
  const grid = bodyGrid(w, h);
  const face = Float32Array.from(rig.ref.flat());
  const out = poseBody(rig, face, still, live, rest, grid);
  assert.ok(out, "the body did not move the picture");
  const k = 360 / 200; // the portrait's shoulders over his
  // The grid point nearest the portrait's wrist rises by about the right amount.
  let best = 0, bestD = Infinity;
  grid.pts.forEach(([x, y], i) => { const d = Math.hypot(x - 860, y - 900); if (d < bestD) { bestD = d; best = i; } });
  assert.ok(grid.pts[best][1] - out[2 * best + 1] > 60 * k * 0.5, "the wrist did not rise");
  // The far ring around the face is exactly where the face put it.
  for (const i of rig.farRing) {
    const gi = grid.pts.findIndex(([x, y]) => x === rig.ref[i][0] && y === rig.ref[i][1]);
    if (gi >= 0) assert.ok(Math.abs(out[2 * gi] - face[2 * i]) < 1e-3);
  }
  // Edge points stay on the edge.
  grid.pts.forEach(([x, y], i) => {
    if (x === 0 || x === w) assert.equal(out[2 * i], x);
    if (y === 0 || y === h) assert.equal(out[2 * i + 1], y);
  });
  // With no shoulders seen, the body moves nothing.
  assert.equal(poseBody(rig, face, still, live, bodyAt([[15, 1, 1]]), grid), null);
});

test("best fit: finds a known turn, size and shift exactly", () => {
  const head = canonicalHead().map(([x, y, z]) => [x * 1000, y * 1000, z * 1000]);
  const moved = turned(canonicalHead(), 0.4, -0.2, 1000, 1000).map(([x, y, z]) => [x * 1000 * 1.3 + 40, y * 1000 * 1.3 - 25, z * 1000 * 1.3]);
  const fit = bestFit(head, moved);
  assert.ok(Math.abs(fit.s - 1.3) < 1e-6, `scale ${fit.s}`);
  const angle = 2 * Math.acos(Math.min(1, fit.q[0]));
  assert.ok(angle > 0.4 && angle < 0.6, `turn ${angle}`);
  for (let i = 0; i < head.length; i += 37) {
    const d = head[i].map((v, k) => v - fit.ca[k]);
    const r = fit.R.map((row) => row[0] * d[0] + row[1] * d[1] + row[2] * d[2]);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(fit.cb[k] + fit.s * r[k] - moved[i][k]) < 1e-6, `point ${i}`);
  }
});

test("head turns: turning his head turns the portrait's own head the same way, at its own size", () => {
  const w = 1280, h = 960, fw = 1280, fh = 720;
  const head = canonicalHead();
  const rig = buildRig(placed(head, 0.35, 0.33, 0.25), w, h); // the portrait
  const rest = placed(otherFace(head), 0.45, 0.2, 0.1); // his face, another shape, elsewhere
  const neutral = neutralOf(rest, fw, fh);
  for (const [yaw, pitch] of [[0.35, 0], [-0.35, 0], [0, 0.25], [0, -0.25], [0.3, 0.2], [-0.25, -0.15]]) {
    const live = turned(rest, yaw, pitch, fw, fh);
    const depth = new Float32Array(rig.ref.length);
    const out = poseRig(rig, live, fw, fh, undefined, neutral, depth);
    // Where the portrait's own face goes when turned the same way about its own centre.
    const want = turned(placed(head, 0.35, 0.33, 0.25), yaw, pitch, w, h);
    let worst = 0;
    for (let i = 0; i < 468; i++) worst = Math.max(worst, Math.abs(out[2 * i] - want[i][0] * w), Math.abs(out[2 * i + 1] - want[i][1] * h));
    assert.ok(worst < 0.05, `yaw ${yaw} pitch ${pitch}: off by ${worst.toFixed(3)} pixels`);
    // The face does not shrink as the head turns (the old reading measured size across the eyes, which narrows).
    const span = (a, b) => Math.hypot(out[2 * a] - out[2 * b], out[2 * a + 1] - out[2 * b + 1]);
    assert.ok(span(10, 152) > 0.9 * Math.hypot(rig.ref[10][0] - rig.ref[152][0], rig.ref[10][1] - rig.ref[152][1]) || pitch !== 0);
    // The nose tip is nearer the camera than the cheeks at the side, so it hides the far cheek.
    assert.ok(depth[1] < depth[234] && depth[1] < depth[454], `nose depth ${depth[1]}`);
  }
});

test("head turns: past the limit the portrait holds at the limit instead of making up the hidden side", () => {
  const w = 1280, h = 960;
  const head = canonicalHead();
  const rig = buildRig(placed(head, 0.35, 0.33, 0.25), w, h);
  const rest = placed(head, 0.45, 0.2, 0.1);
  const neutral = neutralOf(rest, 1280, 720);
  const out = poseRig(rig, turned(rest, 1.2, 0, 1280, 720), 1280, 720, undefined, neutral);
  const want = turned(placed(head, 0.35, 0.33, 0.25), TURN_LIMIT, 0, w, h);
  let worst = 0;
  for (let i = 0; i < 468; i++) worst = Math.max(worst, Math.abs(out[2 * i] - want[i][0] * w), Math.abs(out[2 * i + 1] - want[i][1] * h));
  assert.ok(worst < 0.05, `off by ${worst}`);
});

test("head turns: talking while turned still opens the portrait's mouth, and the turn stays a turn", () => {
  const w = 1280, h = 960, fw = 1280, fh = 720;
  const head = canonicalHead();
  const rig = buildRig(placed(head, 0.35, 0.33, 0.25), w, h);
  const rest = placed(head, 0.45, 0.2, 0.1);
  const neutral = neutralOf(rest, fw, fh);
  const lipY = rest[13][1];
  const talking = rest.map(([x, y, z]) => [x, y > lipY + 1e-4 ? y + 0.02 : y, z]); // the jaw drops
  const live = turned(talking, 0.3, 0, fw, fh);
  const out = poseRig(rig, live, fw, fh, undefined, neutral);
  const gap = Math.hypot(out[2 * 14] - out[2 * 13], out[2 * 14 + 1] - out[2 * 13 + 1]);
  const restGap = Math.hypot(rig.ref[14][0] - rig.ref[13][0], rig.ref[14][1] - rig.ref[13][1]);
  assert.ok(gap > restGap + 5, `mouth gap ${gap} against ${restGap} at rest`);
  // The nose tip moved the way the head turned, by about what a pure turn moves it.
  const want = turned(placed(head, 0.35, 0.33, 0.25), 0.3, 0, w, h);
  assert.ok(Math.abs(out[2] - want[1][0] * w) < 1, `nose tip x ${out[2]} against ${want[1][0] * w}`);
});
