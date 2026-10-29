/**
 * Geometry Lucent's reader takes from one frame of MediaPipe output.
 *
 * Numbers and directions only. Nothing in this file names a feeling or
 * decides anything about the person in the frame. Blendshape names are the
 * model's own geometry names (eyeLookUpLeft, jawOpen, ...), kept as given.
 *
 * Where a technique came from Everett's own work it says so:
 * - Iris position between the eye corners, eye opening as lid gap over eye
 *   width, the landmark indices and both thresholds: AlphaVox
 *   backend/facial_gesture_service.py (main, 2026-10-18).
 * - The nine gaze cells and their names: AlphaVox backend/real_eye_tracking.py
 *   REGIONS (top_left ... bottom_right).
 * - Chin landmark 152 as the bottom of the face: PhotoTruth face_geometry.py.
 */

export type Point3 = { x: number; y: number; z: number };

// ---------------------------------------------------------------------------
// Head pose from the facial transformation matrix
// ---------------------------------------------------------------------------

export interface HeadPose {
  /** Turn left/right: rotation about the camera's vertical (Y) axis, degrees. */
  yawDeg: number;
  /** Nod up/down: rotation about the camera's horizontal (X) axis, degrees. */
  pitchDeg: number;
  /** Tilt toward a shoulder: rotation about the camera's view (Z) axis, degrees. */
  rollDeg: number;
}

export type MatrixLayout = "column-major" | "row-major";

/**
 * MediaPipe hands back the 4x4 pose of its canonical face as a flat list of
 * 16 numbers without saying the order. A rigid transform's bottom row is
 * 0 0 0 1, so the layout can be read from where the zeros sit: column-major
 * puts them at 3, 7, 11; row-major puts them at 12, 13, 14. If neither holds,
 * this is not a rigid transform and no pose is reported.
 */
export function matrixLayout(data: ArrayLike<number>): MatrixLayout | null {
  if (data.length !== 16) return null;
  const near0 = (v: number) => Math.abs(v) < 1e-6;
  const near1 = (v: number) => Math.abs(v - 1) < 1e-6;
  if (!near1(data[15])) return null;
  if (near0(data[3]) && near0(data[7]) && near0(data[11])) return "column-major";
  if (near0(data[12]) && near0(data[13]) && near0(data[14])) return "row-major";
  return null;
}

/** Rotation part of the matrix as rows: r[row][col]. */
export function rotationRows(data: ArrayLike<number>, layout: MatrixLayout): number[][] {
  const at = (row: number, col: number) =>
    layout === "column-major" ? data[col * 4 + row] : data[row * 4 + col];
  return [0, 1, 2].map((row) => [0, 1, 2].map((col) => at(row, col)));
}

/**
 * Yaw, pitch and roll from the rotation, taken in the order
 * R = Rz(roll) · Ry(yaw) · Rx(pitch). Signs follow the right-hand rule on
 * MediaPipe's camera axes (x right, y up, z toward the camera).
 */
export function poseFromMatrix(data: ArrayLike<number>): { pose: HeadPose; layout: MatrixLayout } | null {
  const layout = matrixLayout(data);
  if (!layout) return null;
  const r = rotationRows(data, layout);
  const deg = 180 / Math.PI;
  const s = Math.max(-1, Math.min(1, -r[2][0]));
  const yaw = Math.asin(s);
  const pitch = Math.atan2(r[2][1], r[2][2]);
  const roll = Math.atan2(r[1][0], r[0][0]);
  return { pose: { yawDeg: yaw * deg, pitchDeg: pitch * deg, rollDeg: roll * deg }, layout };
}

// ---------------------------------------------------------------------------
// Gaze direction
// ---------------------------------------------------------------------------

/** AlphaVox's nine regions (real_eye_tracking.py), used as gaze cells. */
export type GazeCell =
  | "top_left"
  | "top"
  | "top_right"
  | "left"
  | "center"
  | "right"
  | "bottom_left"
  | "bottom"
  | "bottom_right";

/**
 * A blendshape score at or above this, net of the opposite direction, moves
 * the cell off center. Chosen starting value, not fitted: the scores run
 * 0 to 1, and a fifth of that range is asked for before a direction is
 * named, so small drift stays "center". Held until client data replaces it.
 */
export const GAZE_SCORE_STEP = 0.2;

export interface BlendshapeGaze {
  /** Positive: toward the person's own right. From the eyeLookIn/Out scores. */
  horizontal: number;
  /** Positive: up. From the eyeLookUp/Down scores. */
  vertical: number;
  cell: GazeCell;
}

/**
 * Gaze from the eye-look blendshapes.
 *
 * The model's names follow the ARKit convention, where Left/Right are the
 * person's own sides: eyeLookOutLeft is the left eye turning toward the
 * person's left. Looking to their left moves the left eye out and the right
 * eye in, so:
 *   toward own left  = mean(eyeLookOutLeft, eyeLookInRight)
 *   toward own right = mean(eyeLookInLeft, eyeLookOutRight)
 * Not yet checked against a live face turning to one known side (see the
 * iris reading below, which is side-checked by geometry).
 */
export function gazeFromBlendshapes(b: Record<string, number>, step = GAZE_SCORE_STEP): BlendshapeGaze {
  const g = (name: string) => (Number.isFinite(b[name]) ? b[name] : 0);
  const towardOwnLeft = (g("eyeLookOutLeft") + g("eyeLookInRight")) / 2;
  const towardOwnRight = (g("eyeLookInLeft") + g("eyeLookOutRight")) / 2;
  const up = (g("eyeLookUpLeft") + g("eyeLookUpRight")) / 2;
  const down = (g("eyeLookDownLeft") + g("eyeLookDownRight")) / 2;
  const horizontal = towardOwnRight - towardOwnLeft;
  const vertical = up - down;
  return { horizontal, vertical, cell: gazeCell(horizontal, vertical, step) };
}

/** Name the cell for a horizontal (own right positive) and vertical (up positive) pair. */
export function gazeCell(horizontal: number, vertical: number, step = GAZE_SCORE_STEP): GazeCell {
  const h = horizontal >= step ? "right" : horizontal <= -step ? "left" : "";
  const v = vertical >= step ? "top" : vertical <= -step ? "bottom" : "";
  if (!h && !v) return "center";
  if (!v) return h as GazeCell;
  if (!h) return v as GazeCell;
  return `${v}_${h}` as GazeCell;
}

// --- Iris position (AlphaVox facial_gesture_service.py) ---------------------

/** "image_left" is the eye that appears on the left of the raw camera image. */
export const EYE_INDICES = {
  image_left: { corners: [33, 133] as const, lids: [159, 145] as const, iris: 468 },
  image_right: { corners: [362, 263] as const, lids: [386, 374] as const, iris: 473 },
};

/**
 * Iris position between the eye corners, 0 = image-left corner,
 * 1 = image-right corner. The middle sixth (0.42-0.58) reads as center so
 * small iris jitter does not flip the direction. AlphaVox's chosen starting
 * values, not fitted; held until client data replaces them.
 */
export const IRIS_CENTER_LOW = 0.42;
export const IRIS_CENTER_HIGH = 0.58;

/**
 * Lid gap over eye width below which an eye reads as closed. AlphaVox's
 * chosen starting value (the closed-eye level of Soukupova and Cech 2016,
 * two-point form). Not fitted to any client.
 */
export const EYE_CLOSED_RATIO = 0.2;

export interface IrisReading {
  /** Mean iris ratio of the eyes that could be measured, or null. */
  irisRatio: number | null;
  perEye: Record<"image_left" | "image_right", { irisRatio: number | null; openness: number | null }>;
  /** From the person's own point of view: the frame is raw (not mirrored). */
  horizontal: "left" | "center" | "right" | null;
  /** True when every measured eye is under EYE_CLOSED_RATIO. */
  closed: boolean | null;
}

/**
 * Iris reading from the 478 landmarks. Landmarks are normalized to the frame,
 * so distances are taken in pixels using the frame's width and height.
 */
export function irisFromLandmarks(lm: readonly Point3[], frameW: number, frameH: number): IrisReading {
  const px = (i: number) => {
    const p = lm[i];
    return p ? { x: p.x * frameW, y: p.y * frameH } : null;
  };
  const perEye = {} as IrisReading["perEye"];
  for (const name of ["image_left", "image_right"] as const) {
    const idx = EYE_INDICES[name];
    const a = px(idx.corners[0]);
    const b = px(idx.corners[1]);
    const top = px(idx.lids[0]);
    const bottom = px(idx.lids[1]);
    const iris = px(idx.iris);
    if (!a || !b || !top || !bottom || !iris) {
      perEye[name] = { irisRatio: null, openness: null };
      continue;
    }
    const width = Math.hypot(b.x - a.x, b.y - a.y);
    const leftX = Math.min(a.x, b.x);
    const span = Math.max(a.x, b.x) - leftX;
    perEye[name] = {
      irisRatio: span > 0 ? (iris.x - leftX) / span : null,
      openness: width > 0 ? Math.hypot(bottom.x - top.x, bottom.y - top.y) / width : null,
    };
  }
  const ratios = Object.values(perEye)
    .map((e) => e.irisRatio)
    .filter((v): v is number => v !== null);
  const open = Object.values(perEye)
    .map((e) => e.openness)
    .filter((v): v is number => v !== null);
  const irisRatio = ratios.length ? ratios.reduce((s, v) => s + v, 0) / ratios.length : null;
  return {
    irisRatio,
    perEye,
    horizontal: irisHorizontal(irisRatio),
    closed: open.length ? Math.max(...open) < EYE_CLOSED_RATIO : null,
  };
}

/**
 * The frame is the raw camera image, so an iris toward the image's right is
 * the person looking to their own left (AlphaVox's rule).
 */
export function irisHorizontal(ratio: number | null): "left" | "center" | "right" | null {
  if (ratio === null) return null;
  if (ratio > IRIS_CENTER_HIGH) return "left";
  if (ratio < IRIS_CENTER_LOW) return "right";
  return "center";
}

// ---------------------------------------------------------------------------
// Mouth
// ---------------------------------------------------------------------------

/** Inner lip midpoints, mouth corners, forehead top and chin (Face Mesh indices). */
export const MOUTH_INDICES = { upperInner: 13, lowerInner: 14, cornerA: 61, cornerB: 291, foreheadTop: 10, chin: 152 };

/**
 * The 40 lip landmarks of Face Mesh (outer then inner contour), the points a
 * lip reader will need over time.
 */
export const LIP_INDICES = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185, 78, 95, 88, 178, 87, 14,
  317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191,
];

export interface MouthReading {
  /** Inner lip gap over face height (forehead 10 to chin 152). 0 when closed. */
  open: number | null;
  /** Corner-to-corner mouth width over face height. */
  width: number | null;
}

export function mouthFromLandmarks(lm: readonly Point3[], frameW: number, frameH: number): MouthReading {
  const d = (i: number, j: number) => {
    const a = lm[i];
    const b = lm[j];
    if (!a || !b) return null;
    return Math.hypot((a.x - b.x) * frameW, (a.y - b.y) * frameH);
  };
  const face = d(MOUTH_INDICES.foreheadTop, MOUTH_INDICES.chin);
  const gap = d(MOUTH_INDICES.upperInner, MOUTH_INDICES.lowerInner);
  const width = d(MOUTH_INDICES.cornerA, MOUTH_INDICES.cornerB);
  if (!face || face <= 0) return { open: null, width: null };
  return { open: gap === null ? null : gap / face, width: width === null ? null : width / face };
}
