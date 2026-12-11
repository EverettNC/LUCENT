/**
 * The live avatar's geometry. No camera, no WebGL, no browser: plain math, so
 * it runs the same in the page and under `node --test`.
 *
 * What it does: one still of Everett (his face captured once, or a portrait he
 * hands in) is cut into triangles over the 478 points Lucent's reader finds on
 * a face (Google's own face mesh triangles), plus two rings outside the face
 * and the edge of the picture. Each
 * frame, the same 478 points read live from the camera say where every corner
 * of every triangle goes. The still is drawn through those triangles, so the
 * face in it moves the way his face moves right now: mouth, eyes, brows, head.
 *
 * This is PhotoTruth's live mirror (main_avatar.py: MediaPipe points, a photo
 * warped to the live points) carried to triangles on the graphics card so it
 * keeps up in real time on the iMac.
 */

import { FACE_TRIANGLES } from "./face-triangles.js";

// MediaPipe Face Mesh indices. Inner edge of the lips, in order around the mouth.
export const INNER_LIPS = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
// The upper lip (inner edge, then outer edge, corners left out). When a mouth
// opens the jaw does the moving and the upper lip barely rises; the reader
// tends to lift it, which stretches a portrait's lip up into the moustache, so
// its upward movement is carried at UPPER_LIP_RISE.
export const UPPER_LIP = [191, 80, 81, 82, 13, 312, 311, 310, 415, 185, 40, 39, 37, 0, 267, 269, 270, 409];
export const UPPER_LIP_RISE = 0.35;
const UPPER_SET = new Set(UPPER_LIP);
// The point just under the nose, which the upper lip's rise is measured from.
const UNDER_NOSE = 2;
// The outline of the face, in order around it.
export const FACE_OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];
// The two eye openings, each in order around it.
export const EYE_LOOPS = [
  [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
  [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249],
];
// Centres of the two irises (present when the reader returns 478 points).
export const IRIS_CENTERS = [468, 473];
// Outer corners of the eyes: the distance between them sets the face's size.
export const EYE_OUTER = [33, 263];
export const NOSE_TIP = 1;
// Upper and lower inner lip at the middle of the mouth.
export const LIP_MID = [13, 14];

/** How far out the two rings sit around the face outline, and how much of the
 * face's movement each one carries: the near ring follows most of it (hair,
 * ears, jaw line), the far ring a little, the picture's edge none. */
export const RINGS = [
  { scale: 1.35, follow: 0.75, turn: 0.6, slide: 0.95, room: 0.45 },
  { scale: 1.9, follow: 0.3, turn: 0.2, slide: 0.75, room: 0.8 },
];

/** Signed area times two; positive is counter-clockwise on screen (y down). */
export function area2(p, a, b, c) {
  return (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
}

/** Is point q inside the polygon given by indices into p (even-odd rule)? */
export function insideLoop(p, loop, q) {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [xi, yi] = p[loop[i]], [xj, yj] = p[loop[j]];
    if (yi > q[1] !== yj > q[1] && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ---------------------------------------------------------------------------
// The rig: the still's points, the rings, the edge, and the triangles.
// ---------------------------------------------------------------------------

/** Landmarks normalized to the frame (as the reader gives them) to pixels. */
export function toPixels(landmarks, w, h) {
  return landmarks.map((p) => [p[0] * w, p[1] * h]);
}

export function faceCenter(px) {
  let x = 0, y = 0;
  for (const i of FACE_OVAL) {
    x += px[i][0];
    y += px[i][1];
  }
  return [x / FACE_OVAL.length, y / FACE_OVAL.length];
}

/** The tilt of the line between the outer eye corners, in radians. */
export function eyeAngle(px) {
  const [a, b] = EYE_OUTER;
  return Math.atan2(px[b][1] - px[a][1], px[b][0] - px[a][0]);
}

export function faceSize(px) {
  const [a, b] = EYE_OUTER;
  return Math.hypot(px[a][0] - px[b][0], px[a][1] - px[b][1]);
}

/**
 * How far the head is turned, from the nose tip's place between the eye
 * corners: 0 is straight on, about 0.5 is a quarter turn. A still is only
 * taken straight on, or the triangles behind the turned cheek fold over.
 */
export function turnAmount(px) {
  const [a, b] = EYE_OUTER;
  const mid = (px[a][0] + px[b][0]) / 2;
  const half = Math.abs(px[b][0] - px[a][0]) / 2 || 1;
  return (px[NOSE_TIP][0] - mid) / half;
}

/** The gap between the inner lips at the middle of the mouth, over the face's size. */
export function mouthGap(px) {
  const [u, l] = LIP_MID;
  return Math.hypot(px[u][0] - px[l][0], px[u][1] - px[l][1]) / (faceSize(px) || 1);
}

/**
 * Is there room around the face in this still? Every outline point has to be
 * inside the picture with space beyond it, or the rings have nowhere to go.
 * Returns null when there is, or the reason in plain words.
 */
export function roomAround(landmarks, w, h) {
  const face = toPixels(landmarks, w, h);
  const center = faceCenter(face);
  for (const k of FACE_OVAL) {
    const rOval = Math.hypot(face[k][0] - center[0], face[k][1] - center[1]);
    const e = toEdge(center, face[k], w, h);
    if (rOval > 0.92 * Math.hypot(e[0] - center[0], e[1] - center[1])) {
      return "The face reaches the edge of the picture. Keep your whole head in the picture with some space around it.";
    }
  }
  return null;
}

/**
 * Build the rig from one still.
 * @param {Array<[number, number, number]>} landmarks normalized, 468 or 478 of them
 * @param {number} w still's width in pixels
 * @param {number} h still's height in pixels
 */
export function buildRig(landmarks, w, h) {
  if (!landmarks || landmarks.length < 468) throw new Error(`a face needs at least 468 points, got ${landmarks ? landmarks.length : 0}`);
  const tight = roomAround(landmarks, w, h);
  if (tight) throw new Error(tight);
  const face = toPixels(landmarks, w, h);
  const nFace = face.length;
  const center = faceCenter(face);
  const pts = face.map((p) => [p[0], p[1]]);

  // Google's face triangles, split three ways: the inside of the mouth, the
  // eye openings, and the rest of the face.
  const inner = new Set(INNER_LIPS);
  const eyeSets = EYE_LOOPS.map((l) => new Set(l));
  const faceTris = [];
  const mouthTris = [];
  const eyeTris = [[], []];
  for (let t = 0; t < FACE_TRIANGLES.length; t += 3) {
    const tri = [FACE_TRIANGLES[t], FACE_TRIANGLES[t + 1], FACE_TRIANGLES[t + 2]];
    if (tri.every((i) => inner.has(i))) mouthTris.push(tri);
    else if (tri.every((i) => eyeSets[0].has(i))) eyeTris[0].push(tri);
    else if (tri.every((i) => eyeSets[1].has(i))) eyeTris[1].push(tri);
    else faceTris.push(tri);
  }
  // With iris points, each eye opening is a fan around its iris centre, so
  // the iris in the still moves when his eyes move. The iris goes with the eye
  // whose opening holds it; an eye that holds neither keeps Google's triangles.
  const irises = [];
  if (nFace >= 478) {
    EYE_LOOPS.forEach((loop, e) => {
      const iris = IRIS_CENTERS.find((c) => insideLoop(face, loop, face[c]));
      if (iris === undefined) {
        faceTris.push(...eyeTris[e]);
        return;
      }
      irises.push({ iris, loop });
      for (let i = 0; i < loop.length; i++) faceTris.push([iris, loop[i], loop[(i + 1) % loop.length]]);
    });
  } else {
    faceTris.push(...eyeTris[0], ...eyeTris[1]);
  }

  // Up to here every triangle is the face itself; the rest is around it.
  const innerFace = faceTris.length;

  // Two rings outside the outline, then the picture's edge, each with one
  // point per outline point, joined strip by strip. Each ring point remembers
  // which outline point it grew from, so it can carry part of its movement.
  const ring = []; // { index, oval, follow, turn }
  let prev = FACE_OVAL.slice();
  const strip = (a, b) => {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      faceTris.push([a[i], a[j], b[i]], [a[j], b[j], b[i]]);
    }
  };
  // A ring point sits on the line from the face's centre through its outline
  // point, never past the picture's edge: where the picture is tight it moves
  // in toward the outline, so the strips stay in order and never overlap.
  const reach = FACE_OVAL.map((k) => {
    const rOval = Math.hypot(face[k][0] - center[0], face[k][1] - center[1]);
    const e = toEdge(center, face[k], w, h);
    return { rOval, rEdge: Math.hypot(e[0] - center[0], e[1] - center[1]) };
  });
  for (let r = 0; r < RINGS.length; r++) {
    const { scale, follow, turn, slide, room } = RINGS[r];
    const cur = [];
    FACE_OVAL.forEach((k, j) => {
      const { rOval, rEdge } = reach[j];
      const t = Math.min(scale, (rOval + room * (rEdge - rOval)) / (rOval || 1));
      ring.push({ index: pts.length, oval: k, follow, turn, slide });
      cur.push(pts.length);
      pts.push([center[0] + (face[k][0] - center[0]) * t, center[1] + (face[k][1] - center[1]) * t]);
    });
    strip(prev, cur);
    prev = cur;
  }
  // The edge: where a line from the face's centre through each far-ring point
  // meets the edge of the picture. The four corners close the gaps.
  const borderStart = pts.length;
  const edge = prev.map((idx) => {
    const p = toEdge(center, pts[idx], w, h);
    pts.push(p);
    return pts.length - 1;
  });
  // Everything from here on (ring to edge, and the corners) is left out when
  // the body is moving: the body backdrop draws that part instead.
  const outerStart = faceTris.length;
  strip(prev, edge);
  const corners = [[0, 0], [w, 0], [w, h], [0, h]];
  for (let i = 0; i < edge.length; i++) {
    const a = edge[i], b = edge[(i + 1) % edge.length];
    const fan = [];
    for (const c of cornersBetween(pts[a], pts[b], center, corners)) {
      pts.push(c);
      fan.push(pts.length - 1);
    }
    fan.push(b);
    for (let j = 0; j + 1 < fan.length; j++) faceTris.push([a, fan[j], fan[j + 1]]);
  }
  const borderEnd = pts.length;

  return {
    w,
    h,
    nFace,
    ref: pts, // where every point sits in the still, in pixels
    ref3: toPoints3(landmarks, w, h), // the face's own points with depth, for turning it
    uv: pts.map(([x, y]) => [x / w, y / h]),
    center,
    size: faceSize(face),
    angle: eyeAngle(face),
    shape: shapeOfPixels(face),
    ring,
    irises,
    borderStart,
    borderEnd,
    faceTris,
    mouthTris,
    outerStart,
    innerFace,
    farRing: ring.filter((r) => r.follow === RINGS[RINGS.length - 1].follow).map((r) => r.index),
  };
}

/** Where the ray from c through p leaves the w by h picture. */
export function toEdge(c, p, w, h) {
  let dx = p[0] - c[0], dy = p[1] - c[1];
  if (dx === 0 && dy === 0) dy = 1;
  let t = Infinity;
  if (dx > 0) t = Math.min(t, (w - c[0]) / dx);
  if (dx < 0) t = Math.min(t, -c[0] / dx);
  if (dy > 0) t = Math.min(t, (h - c[1]) / dy);
  if (dy < 0) t = Math.min(t, -c[1] / dy);
  return [clamp(c[0] + dx * t, 0, w), clamp(c[1] + dy * t, 0, h)];
}

/** The picture corners swept when turning from a to b around c, in order. */
function cornersBetween(a, b, c, corners) {
  const ang = (q) => Math.atan2(q[1] - c[1], q[0] - c[0]);
  const a0 = ang(a);
  let span = ang(b) - a0;
  // Turn the short way round (consecutive outline points are close in angle).
  while (span <= -Math.PI) span += 2 * Math.PI;
  while (span > Math.PI) span -= 2 * Math.PI;
  const out = [];
  for (const k of corners) {
    let d = ang(k) - a0;
    if (span >= 0) {
      while (d < 0) d += 2 * Math.PI;
      if (d > 0 && d < span) out.push({ k, d });
    } else {
      while (d > 0) d -= 2 * Math.PI;
      if (d < 0 && d > span) out.push({ k, d: -d });
    }
  }
  return out.sort((x, y) => x.d - y.d).map((o) => o.k.slice());
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// ---------------------------------------------------------------------------
// Each frame: the live points say where every corner goes.
// ---------------------------------------------------------------------------

/**
 * A face's shape with its place, size and tilt taken out: each point relative
 * to the face's centre, over the face's size, turned level.
 */
export function shapeOfPixels(px) {
  const center = faceCenter(px);
  const size = faceSize(px) || 1;
  const angle = eyeAngle(px);
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const pts = px.map(([x, y]) => {
    const dx = (x - center[0]) / size, dy = (y - center[1]) / size;
    return [dx * c - dy * s, dx * s + dy * c];
  });
  return { pts, center, size, angle };
}

/** The same for a live reading, normalized landmarks in a fw by fh frame. */
export function shapeOf(landmarks, fw, fh) {
  return shapeOfPixels(toPixels(landmarks, fw, fh));
}

/** How far the head may move the picture, in face sizes, and how much it may grow or shrink. */
export const MOVE_LIMIT = 0.5;
export const SCALE_LIMITS = [0.8, 1.25];
/**
 * How far the portrait turns with his head, in radians (about 40 degrees).
 * One photo shows one side of a face; past this the hidden side would have to
 * be made up, so the portrait holds at the limit while he turns further.
 */
export const TURN_LIMIT = 0.7;

/**
 * Points that keep their place on the skull whatever the face does: forehead,
 * the bridge and length of the nose, the eye corners, cheekbones and temples.
 * The head's turn is read from these alone, so talking, smiling or raising the
 * brows never reads as the head moving. The outline is left out because the
 * reader slides it around the cheek as the head turns.
 */
export const RIGID = [10, 151, 9, 8, 168, 6, 197, 195, 5, 4, 1, 33, 133, 263, 362, 116, 345, 123, 352, 54, 284, 21, 251, 103, 332, 67, 297, 109, 338];

/**
 * Landmarks to points in pixels, with depth. The reader gives depth on the
 * same scale as the frame's width (smaller is nearer the camera).
 */
export function toPoints3(landmarks, w, h) {
  return landmarks.map((p) => [p[0] * w, p[1] * h, (p[2] || 0) * w]);
}

/** Eigenvector of the largest eigenvalue of a symmetric 4 by 4 matrix (Jacobi). */
function topEigen4(m) {
  const a = m.map((r) => r.slice());
  const v = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += a[p][q] * a[p][q];
    if (off < 1e-22) break;
    for (let p = 0; p < 4; p++) {
      for (let q = p + 1; q < 4; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 4; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 4; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 4; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (a[i][i] > a[best][best]) best = i;
  return [v[0][best], v[1][best], v[2][best], v[3][best]];
}

/** A rotation matrix (rows) from a unit quaternion [w, x, y, z]. */
function quatToMatrix([w, x, y, z]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}

/**
 * The turn, size and shift that best carry points a onto points b (Horn's
 * closed form, 1987): b is about s * R * (a - ca) + cb. Returns the rotation
 * as a matrix and as a quaternion, the scale, and both centres.
 */
export function bestFit(a, b) {
  const n = a.length;
  const ca = [0, 0, 0], cb = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    ca[k] += a[i][k] / n;
    cb[k] += b[i][k] / n;
  }
  let sxx = 0, sxy = 0, sxz = 0, syx = 0, syy = 0, syz = 0, szx = 0, szy = 0, szz = 0, ra = 0, rb = 0;
  for (let i = 0; i < n; i++) {
    const ax = a[i][0] - ca[0], ay = a[i][1] - ca[1], az = a[i][2] - ca[2];
    const bx = b[i][0] - cb[0], by = b[i][1] - cb[1], bz = b[i][2] - cb[2];
    sxx += ax * bx; sxy += ax * by; sxz += ax * bz;
    syx += ay * bx; syy += ay * by; syz += ay * bz;
    szx += az * bx; szy += az * by; szz += az * bz;
    ra += ax * ax + ay * ay + az * az;
    rb += bx * bx + by * by + bz * bz;
  }
  const q = topEigen4([
    [sxx + syy + szz, syz - szy, szx - sxz, sxy - syx],
    [syz - szy, sxx - syy - szz, sxy + syx, szx + sxz],
    [szx - sxz, sxy + syx, -sxx + syy - szz, syz + szy],
    [sxy - syx, szx + sxz, syz + szy, -sxx - syy + szz],
  ]);
  if (q[0] < 0) for (let k = 0; k < 4; k++) q[k] = -q[k];
  return { R: quatToMatrix(q), q, s: Math.sqrt(rb / (ra || 1)), ca, cb, rms: Math.sqrt(ra / n) };
}

const mul = (R, v) => [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2], R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2], R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]];
const mulT = (R, v) => [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]];

/** A turn held to at most `limit` radians, about the same axis. */
function limitTurn(q, limit) {
  const angle = 2 * Math.acos(Math.min(1, q[0]));
  if (angle <= limit) return q;
  const s = Math.sin(angle / 2) || 1;
  const h = limit / 2;
  return [Math.cos(h), (q[1] / s) * Math.sin(h), (q[2] / s) * Math.sin(h), (q[3] / s) * Math.sin(h)];
}

/** The rigid points of a 3D face, in order of RIGID. */
const rigidOf = (p3) => RIGID.map((i) => p3[i]);

/**
 * His face at rest, read once when he squares up: every point in 3D pixels of
 * the live frame. The portrait then moves by how his head turns from here and
 * by what his face does beyond it.
 */
export function neutralOf(landmarks, fw, fh) {
  return { p3: toPoints3(landmarks, fw, fh), ...shapeOf(landmarks, fw, fh) };
}

/**
 * Where every point of the rig goes for one live reading.
 *
 * His head's turn is read in 3D from the points that keep their place on the
 * skull, and the portrait's own face is turned the same way, so turning his
 * head turns the portrait's head (the near cheek widens, the far one narrows
 * behind the nose) without taking on the shape of his face. What his face
 * does beyond that turn (mouth, eyes, brows, jaw) is read in his head's own
 * frame and carried onto the portrait at the portrait's size and angle.
 *
 * With `neutral` (neutralOf his face at rest) the head's movement across the
 * frame and toward or away from the camera moves the portrait too. Without
 * it the live face is compared with the still's own face and stays in place,
 * which is right when the still was taken from the same camera a moment ago.
 * @param {object} rig from buildRig
 * @param {Array<[number, number, number]>} live normalized landmarks from the reader
 * @param {number} fw live frame width
 * @param {number} fh live frame height
 * @param {Float32Array} [out] reused buffer, 2 numbers per rig point
 * @param {object} [neutral] neutralOf his resting face in the same live frame
 * @param {Float32Array} [depthOut] reused buffer, 1 number per rig point: each
 *   face point's depth in pixels after the turn (smaller is nearer), so the
 *   nose can hide the far cheek
 */
export function poseRig(rig, live, fw, fh, out, neutral, depthOut) {
  const n = rig.ref.length;
  const target = out && out.length === n * 2 ? out : new Float32Array(n * 2);
  const depth = depthOut && depthOut.length === n ? depthOut : null;
  const L = toPoints3(live, fw, fh);
  const N = neutral ? neutral.p3 : rig.ref3;
  const P = rig.ref3;
  const count = Math.min(rig.nFace, L.length, N.length);

  // His head's turn and size from rest (neutral to live), and the portrait's
  // own angle against his resting face (so his expressions land the right way up).
  const head = bestFit(rigidOf(N), rigidOf(L));
  const q = limitTurn(head.q, TURN_LIMIT);
  const R = quatToMatrix(q);
  const toPortrait = bestFit(rigidOf(N), rigidOf(P));
  const k = toPortrait.s; // his face's size to the portrait's
  const Pc = toPortrait.cb;
  let grow = 1, tx = 0, ty = 0;
  if (neutral) {
    grow = Math.min(SCALE_LIMITS[1], Math.max(SCALE_LIMITS[0], head.s));
    tx = (head.cb[0] - head.ca[0]) * k;
    ty = (head.cb[1] - head.ca[1]) * k;
    const far = Math.hypot(tx, ty) / (MOVE_LIMIT * rig.size);
    if (far > 1) {
      tx /= far;
      ty /= far;
    }
  }
  // What his face does beyond the turn, in his resting face's frame.
  const local = (i) => {
    const d = mulT(head.R, [(L[i][0] - head.cb[0]) / head.s, (L[i][1] - head.cb[1]) / head.s, (L[i][2] - head.cb[2]) / head.s]);
    return [d[0] + head.ca[0] - N[i][0], d[1] + head.ca[1] - N[i][1], d[2] + head.ca[2] - N[i][2]];
  };
  const anchor = count > UNDER_NOSE ? local(UNDER_NOSE)[1] : 0;
  for (let i = 0; i < count; i++) {
    const e = local(i);
    if (UPPER_SET.has(i)) {
      // Measured from under the nose, so the lip keeps moving with the face.
      const rel = e[1] - anchor;
      if (rel < 0) e[1] = anchor + rel * UPPER_LIP_RISE;
    }
    const ep = mul(toPortrait.R, e);
    const v = [P[i][0] - Pc[0] + k * ep[0], P[i][1] - Pc[1] + k * ep[1], P[i][2] - Pc[2] + k * ep[2]];
    const r = mul(R, v);
    target[2 * i] = Pc[0] + tx + grow * r[0];
    target[2 * i + 1] = Pc[1] + ty + grow * r[1];
    if (depth) depth[i] = grow * r[2];
  }
  // A still read with iris points and a live reading without them: each iris
  // moves with its own eye opening, by the opening's average movement.
  if (count < rig.nFace) {
    for (const { iris, loop } of rig.irises) {
      let dx = 0, dy = 0, dz = 0;
      for (const i of loop) {
        dx += target[2 * i] - rig.ref[i][0];
        dy += target[2 * i + 1] - rig.ref[i][1];
        if (depth) dz += depth[i];
      }
      dx /= loop.length;
      dy /= loop.length;
      for (let i = iris; i < iris + 5 && i < rig.nFace; i++) {
        target[2 * i] = rig.ref[i][0] + dx;
        target[2 * i + 1] = rig.ref[i][1] + dy;
        if (depth) depth[i] = dz / loop.length;
      }
    }
    for (let i = count; i < rig.nFace; i++) {
      if (rig.irises.some(({ iris }) => i >= iris && i < iris + 5)) continue;
      target[2 * i] = rig.ref[i][0];
      target[2 * i + 1] = rig.ref[i][1];
      if (depth) depth[i] = 0;
    }
  }
  // The rings move with the head by their share of its tilt in the picture,
  // its size and its place, and carry their share of whatever the outline does
  // beyond that (the turn, jaw, cheeks, brow). The picture's edge never moves.
  const tilt = Math.atan2(R[1][0], R[0][0]);
  const [cx, cy] = Pc;
  const move = (x, y, share, slide) => {
    const a = tilt * share, g = 1 + (grow - 1) * share;
    const c = Math.cos(a), s = Math.sin(a);
    return [cx + tx * slide + g * ((x - cx) * c - (y - cy) * s), cy + ty * slide + g * ((x - cx) * s + (y - cy) * c)];
  };
  for (const r of rig.ring) {
    const [rx, ry] = move(rig.ref[r.oval][0], rig.ref[r.oval][1], 1, 1);
    const ex = target[2 * r.oval] - rx;
    const ey = target[2 * r.oval + 1] - ry;
    const [qx, qy] = move(rig.ref[r.index][0], rig.ref[r.index][1], r.turn, r.slide);
    target[2 * r.index] = qx + ex * r.follow;
    target[2 * r.index + 1] = qy + ey * r.follow;
  }
  for (let i = rig.borderStart; i < rig.borderEnd; i++) {
    target[2 * i] = rig.ref[i][0];
    target[2 * i + 1] = rig.ref[i][1];
  }
  return target;
}

/**
 * Texture places for the inside of the mouth, from a second still with the
 * mouth open (teeth showing). Only the inner-lip points are used; every other
 * point keeps the first still's place, and only the mouth triangles read this.
 */
export function mouthUv(rig, openLandmarks, w, h) {
  const px = toPixels(openLandmarks, w, h);
  const uv = rig.uv.map((p) => [p[0], p[1]]);
  for (const i of INNER_LIPS) uv[i] = [px[i][0] / w, px[i][1] / h];
  return uv;
}

// ---------------------------------------------------------------------------
// Steadying the points. The One Euro filter (Casiez, Roussel and Vogel, 2012):
// still when he holds still, quick when he moves.
// ---------------------------------------------------------------------------

export class OneEuro {
  constructor({ minCutoff = 1.2, beta = 0.02, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.x = null;
    this.dx = null;
    this.t = null;
  }

  static alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  /** @param {Float32Array} v values this frame @param {number} tMs time of the frame */
  filter(v, tMs) {
    if (!this.x || this.x.length !== v.length || this.t === null || tMs <= this.t) {
      this.x = Float32Array.from(v);
      this.dx = new Float32Array(v.length);
      this.t = tMs;
      return this.x;
    }
    const dt = (tMs - this.t) / 1000;
    this.t = tMs;
    const ad = OneEuro.alpha(this.dCutoff, dt);
    for (let i = 0; i < v.length; i++) {
      const d = (v[i] - this.x[i]) / dt;
      this.dx[i] += ad * (d - this.dx[i]);
      const cutoff = this.minCutoff + this.beta * Math.abs(this.dx[i]);
      const a = OneEuro.alpha(cutoff, dt);
      this.x[i] += a * (v[i] - this.x[i]);
    }
    return this.x;
  }

  reset() {
    this.x = null;
    this.dx = null;
    this.t = null;
  }
}

// ---------------------------------------------------------------------------
// The body: shoulders, elbows, wrists and hips move the rest of the picture.
// A thin-plate spline (Bookstein, 1989) carries the picture smoothly between
// the points it is pinned to: the body points, the far ring around the face
// (so the face and the body meet without a seam) and the picture's edge.
// ---------------------------------------------------------------------------

/** The pose points that move the body: shoulders, elbows, wrists, hips. */
export const BODY_POINTS = [11, 12, 13, 14, 15, 16, 23, 24];
export const BODY_SEEN = 0.5; // the pose reader's visibility a point needs to count
export const BODY_REACH = 1.5; // how far a body point may move, in shoulder widths

const tpsU = (r2) => (r2 < 1e-12 ? 0 : r2 * Math.log(r2));

/**
 * A thin-plate spline through n pinned points: src[i] goes to dst[i], and
 * everything else follows smoothly. Returns f(x, y) -> [x', y'].
 */
export function thinPlate(src, dst) {
  const n = src.length;
  const m = n + 3;
  // Scale the coordinates near 1 so the solve keeps its precision.
  let sx = 0, sy = 0;
  for (const [x, y] of src) { sx += x; sy += y; }
  sx /= n; sy /= n;
  let sc = 0;
  for (const [x, y] of src) sc = Math.max(sc, Math.abs(x - sx), Math.abs(y - sy));
  sc = sc || 1;
  const P = src.map(([x, y]) => [(x - sx) / sc, (y - sy) / sc]);
  const A = Array.from({ length: m }, () => new Float64Array(m + 2));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1];
      A[i][j] = tpsU(dx * dx + dy * dy);
    }
    A[i][i] += 1e-9;
    A[i][n] = 1; A[i][n + 1] = P[i][0]; A[i][n + 2] = P[i][1];
    A[n][i] = 1; A[n + 1][i] = P[i][0]; A[n + 2][i] = P[i][1];
    A[i][m] = dst[i][0]; A[i][m + 1] = dst[i][1];
  }
  // Gaussian elimination with partial pivoting, both right-hand sides at once.
  for (let c = 0; c < m; c++) {
    let piv = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    const d = A[c][c];
    if (Math.abs(d) < 1e-14) throw new Error("the body points are too close together to pin");
    for (let r = 0; r < m; r++) {
      if (r === c) continue;
      const f = A[r][c] / d;
      if (f === 0) continue;
      for (let k = c; k < m + 2; k++) A[r][k] -= f * A[c][k];
    }
  }
  const wx = new Float64Array(m), wy = new Float64Array(m);
  for (let i = 0; i < m; i++) { wx[i] = A[i][m] / A[i][i]; wy[i] = A[i][m + 1] / A[i][i]; }
  return (x, y) => {
    const px = (x - sx) / sc, py = (y - sy) / sc;
    let ox = wx[n] + wx[n + 1] * px + wx[n + 2] * py;
    let oy = wy[n] + wy[n + 1] * px + wy[n + 2] * py;
    for (let i = 0; i < n; i++) {
      const dx = px - P[i][0], dy = py - P[i][1];
      const u = tpsU(dx * dx + dy * dy);
      ox += wx[i] * u;
      oy += wy[i] * u;
    }
    return [ox, oy];
  };
}

/** A grid of points over the whole picture, and its triangles. */
export function bodyGrid(w, h, nx = 40, ny = 30) {
  const pts = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pts.push([(i / nx) * w, (j / ny) * h]);
  const tris = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      tris.push([a, b, c], [b, d, c]);
    }
  }
  return { pts, tris, uv: pts.map(([x, y]) => [x / w, y / h]) };
}

/** The pose reader's body points in pixels, with their visibility. */
export function bodyPixels(body, w, h) {
  return { pts: body.landmarks.map((p) => [p[0] * w, p[1] * h]), seen: body.visibility };
}

/** Shoulder width in pixels, or 0 when either shoulder is not seen. */
export function shoulderWidth(b) {
  if (!(b.seen[11] >= BODY_SEEN && b.seen[12] >= BODY_SEEN)) return 0;
  return Math.hypot(b.pts[11][0] - b.pts[12][0], b.pts[11][1] - b.pts[12][1]);
}

/**
 * Where every grid point goes, for one live reading of the body.
 * @param {object} rig from buildRig
 * @param {Float32Array} faceTargets this frame's poseRig result (the far ring is read from it)
 * @param {object} still bodyPixels of the portrait's body
 * @param {object} live bodyPixels of his live body
 * @param {object} rest bodyPixels of his live body when he squared up
 * @param {object} grid from bodyGrid
 * @param {Float32Array} [out] reused buffer, 2 numbers per grid point
 * @returns the grid targets, or null when no body point can move the picture
 */
export function poseBody(rig, faceTargets, still, live, rest, grid, out) {
  const target = out && out.length === grid.pts.length * 2 ? out : new Float32Array(grid.pts.length * 2);
  const sw = shoulderWidth(still), rw = shoulderWidth(rest);
  if (!sw || !rw) return null;
  const k = sw / rw;
  const src = [], dst = [];
  let moving = 0;
  for (const i of BODY_POINTS) {
    if (!(still.seen[i] >= BODY_SEEN && rest.seen[i] >= BODY_SEEN && live.seen[i] >= BODY_SEEN)) continue;
    let dx = (live.pts[i][0] - rest.pts[i][0]) * k, dy = (live.pts[i][1] - rest.pts[i][1]) * k;
    const far = Math.hypot(dx, dy) / (BODY_REACH * sw);
    if (far > 1) { dx /= far; dy /= far; }
    src.push(still.pts[i]);
    dst.push([still.pts[i][0] + dx, still.pts[i][1] + dy]);
    moving++;
  }
  if (!moving) return null;
  for (const i of rig.farRing) {
    src.push(rig.ref[i]);
    dst.push([faceTargets[2 * i], faceTargets[2 * i + 1]]);
  }
  const { w, h } = rig;
  const steps = 8;
  for (let t = 0; t < steps; t++) {
    const f = t / steps;
    for (const p of [[f * w, 0], [w, f * h], [w - f * w, h], [0, h - f * h]]) {
      src.push(p);
      dst.push(p);
    }
  }
  const f = thinPlate(src, dst);
  for (let i = 0; i < grid.pts.length; i++) {
    const [gx, gy] = grid.pts[i];
    const [x, y] = f(gx, gy);
    // Points on the picture's edge slide along it at most, never off it.
    target[2 * i] = gx === 0 || gx === w ? gx : Math.min(w, Math.max(0, x));
    target[2 * i + 1] = gy === 0 || gy === h ? gy : Math.min(h, Math.max(0, y));
  }
  return target;
}
