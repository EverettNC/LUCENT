/**
 * What one frame read by Lucent's reader looks like, and the smaller shape
 * Lucent posts to the house record. Geometry and movement only: no reading
 * here names a feeling, and nothing here decides anything about a person.
 */
import type { BlendshapeGaze, HeadPose, IrisReading, MatrixLayout, MouthReading } from "./geometry.ts";
import { LIP_INDICES } from "./geometry.ts";
import type { BlinkEvent, Sample } from "./time.ts";
import { localStamp, type LocalStamp, type PartRhythm, type RhythmEvent } from "./rhythm.ts";

/** [x, y, z] normalized to the frame, as MediaPipe gives them. */
export type Landmark = [number, number, number];

export interface PartStatus {
  available: boolean;
  /** The real reason when not available; null when it is. */
  reason: string | null;
  /** "GPU" or "CPU": which MediaPipe delegate actually loaded. */
  delegate: "GPU" | "CPU" | null;
}

export interface FaceReading {
  /** 478 landmarks: 468 face mesh points and 10 iris points. */
  landmarks: Landmark[];
  pose: HeadPose | null;
  /** How MediaPipe laid out the matrix the pose came from. */
  matrixLayout: MatrixLayout | null;
  /** The 52 blendshape scores, under the model's own names. */
  blendshapes: Record<string, number>;
  gaze: BlendshapeGaze | null;
  iris: IrisReading;
  mouth: MouthReading & { jawOpen: number | null };
}

export interface HandReading {
  /**
   * The model's own "Left"/"Right" label. MediaPipe's hand model assumes a
   * mirrored (selfie) image; Lucent reads the raw frame, so on a front
   * camera this label names the opposite hand. Reported as the model gives it.
   */
  modelHandedness: string | null;
  handednessScore: number | null;
  /** 21 landmarks. */
  landmarks: Landmark[];
}

export interface BodyReading {
  /** 33 pose landmarks. */
  landmarks: Landmark[];
  /** The pose model's visibility score for each landmark, 0 to 1. */
  visibility: number[];
}

export interface Reading {
  /** Wall-clock time of the frame, epoch ms. */
  t: number;
  frameW: number;
  frameH: number;
  faces: FaceReading[];
  hands: HandReading[];
  /** At most one body, from the lite pose model. */
  bodies: BodyReading[];
  /** Time spent inside MediaPipe for this frame (all three models), ms. */
  ms: number;
  face: PartStatus;
  handsPart: PartStatus;
  posePart: PartStatus;
}

// ---------------------------------------------------------------------------
// House record shape
// ---------------------------------------------------------------------------

const round = (v: number | null | undefined, places = 4): number | null =>
  v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(places));

export interface HouseFace {
  pose: { yawDeg: number | null; pitchDeg: number | null; rollDeg: number | null } | null;
  gaze: {
    /** One of AlphaVox's nine cells, from the blendshapes; null if not read. */
    direction: string | null;
    horizontal: number | null;
    vertical: number | null;
    /** AlphaVox's iris reading: ratio and the side it names (person's own). */
    irisRatio: number | null;
    irisHorizontal: "left" | "center" | "right" | null;
  };
  eyes: {
    imageLeftOpenness: number | null;
    imageRightOpenness: number | null;
    closed: boolean | null;
    blinkLeftScore: number | null;
    blinkRightScore: number | null;
  };
  mouth: { open: number | null; width: number | null; jawOpen: number | null };
  /** The 40 lip landmarks (outer then inner), for a lip reader later. */
  lips: Landmark[];
  blendshapes: Record<string, number>;
}

export interface HouseReading {
  available: boolean;
  reason: string | null;
  t: number;
  /** Frames actually read in the last second. */
  fps: number;
  ms: number | null;
  /** Which MediaPipe delegate ran each part: "GPU", "CPU", or null when not loaded. */
  delegate: { face: "GPU" | "CPU" | null; hands: "GPU" | "CPU" | null; pose: "GPU" | "CPU" | null };
  /** The frame's time on this machine's own clock: date, time of day, weekday, zone. */
  local: LocalStamp;
  faces: number;
  face: HouseFace[];
  hands: number;
  hand: { modelHandedness: string | null; landmarks: Landmark[] }[];
  bodies: number;
  /** 33 pose landmarks and their visibility scores. */
  body: { landmarks: Landmark[]; visibility: number[] }[];
  /**
   * Which part repeats a movement, how fast and how steadily (rhythm.ts),
   * and the rhythms that began or ended lately, each stamped with its local
   * time. What a rhythm means is never said here.
   */
  rhythm: { parts: HouseRhythmPart[]; events: RhythmEvent[] };
  /** First face's mouth openness samples since the previous post, [t, open]. */
  mouthSeries: Sample[];
  blinks: { perMinute: number; recent: BlinkEvent[] };
}

export interface HouseRhythmPart {
  part: PartRhythm["part"];
  samples: number;
  movement: number | null;
  repeating: boolean;
  peaksPerSecond: number | null;
  steadiness: number | null;
  peaks: number | null;
}

function houseRhythmPart(p: PartRhythm): HouseRhythmPart {
  const r = p.repetition;
  return {
    part: p.part,
    samples: p.samples,
    movement: round(p.movement),
    repeating: r !== null,
    peaksPerSecond: r ? round(r.peaksPerSecond, 3) : null,
    steadiness: r ? round(r.steadiness, 3) : null,
    peaks: r ? r.peaks : null,
  };
}

function houseRhythmEvent(e: RhythmEvent): RhythmEvent {
  return { ...e, peaksPerSecond: round(e.peaksPerSecond, 3)!, steadiness: round(e.steadiness, 3)! };
}

const roundLm = (p: Landmark): Landmark => [round(p[0])!, round(p[1])!, round(p[2])!];

/**
 * One face as the house record carries it. Exported so a being that reads
 * through Lucent (AlphaVox's eye page) sends the same shape the house gets.
 */
export function houseFace(f: FaceReading): HouseFace {
  return {
    pose: f.pose
      ? { yawDeg: round(f.pose.yawDeg, 2), pitchDeg: round(f.pose.pitchDeg, 2), rollDeg: round(f.pose.rollDeg, 2) }
      : null,
    gaze: {
      direction: f.gaze ? f.gaze.cell : null,
      horizontal: round(f.gaze?.horizontal),
      vertical: round(f.gaze?.vertical),
      irisRatio: round(f.iris.irisRatio),
      irisHorizontal: f.iris.horizontal,
    },
    eyes: {
      imageLeftOpenness: round(f.iris.perEye.image_left.openness),
      imageRightOpenness: round(f.iris.perEye.image_right.openness),
      closed: f.iris.closed,
      blinkLeftScore: round(f.blendshapes.eyeBlinkLeft),
      blinkRightScore: round(f.blendshapes.eyeBlinkRight),
    },
    mouth: { open: round(f.mouth.open), width: round(f.mouth.width), jawOpen: round(f.mouth.jawOpen) },
    lips: LIP_INDICES.filter((i) => f.landmarks[i]).map((i) => roundLm(f.landmarks[i])),
    blendshapes: Object.fromEntries(Object.entries(f.blendshapes).map(([k, v]) => [k, round(v)!])),
  };
}

/** The reading as the house record carries it. */
export function houseReading(
  r: Reading,
  extra: {
    fps: number;
    mouthSeries: Sample[];
    blinks: { perMinute: number; recent: BlinkEvent[] };
    rhythm: { parts: PartRhythm[]; events: RhythmEvent[] };
  },
): HouseReading {
  const reasons = [r.face, r.handsPart, r.posePart].filter((p) => !p.available).map((p) => p.reason);
  return {
    available: r.face.available || r.handsPart.available || r.posePart.available,
    reason: reasons.length ? reasons.join("; ") : null,
    t: r.t,
    fps: extra.fps,
    ms: round(r.ms, 2),
    delegate: { face: r.face.delegate, hands: r.handsPart.delegate, pose: r.posePart.delegate },
    local: localStamp(r.t),
    faces: r.faces.length,
    face: r.faces.map(houseFace),
    hands: r.hands.length,
    hand: r.hands.map((h) => ({ modelHandedness: h.modelHandedness, landmarks: h.landmarks.map(roundLm) })),
    bodies: r.bodies.length,
    body: r.bodies.map((b) => ({ landmarks: b.landmarks.map(roundLm), visibility: b.visibility.map((v) => round(v, 3)!) })),
    rhythm: { parts: extra.rhythm.parts.map(houseRhythmPart), events: extra.rhythm.events.map(houseRhythmEvent) },
    mouthSeries: extra.mouthSeries.map(([t, v]) => [t, round(v)!] as Sample),
    blinks: { perMinute: round(extra.blinks.perMinute, 2)!, recent: extra.blinks.recent },
  };
}

/** The reader could not run at all: say so, with the reason. */
export function unavailableHouseReading(reason: string, t: number): HouseReading {
  return {
    available: false,
    reason,
    t,
    fps: 0,
    ms: null,
    delegate: { face: null, hands: null, pose: null },
    local: localStamp(t),
    faces: 0,
    face: [],
    hands: 0,
    hand: [],
    bodies: 0,
    body: [],
    rhythm: { parts: [], events: [] },
    mouthSeries: [],
    blinks: { perMinute: 0, recent: [] },
  };
}
