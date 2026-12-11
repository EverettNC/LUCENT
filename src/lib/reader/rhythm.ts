/**
 * Rhythm: which part of the body repeats a movement, how fast and how
 * steadily, and when.
 *
 * This is the rhythm math of AlphaVox's behavior capture, laid down in code
 * in 2024 from Everett's notebooks (_detect_repetitive_movements and
 * _find_repetitive_patterns in behavior_capture.py), carried forward. There
 * it ran on one number per frame for the whole picture: the share of pixels
 * that changed. Here the same peak-interval math runs once per body part on
 * MediaPipe landmarks, so the reading says which part repeats.
 *
 * What it reports: what moved, where, how fast, how steadily, and when.
 * It never says what a movement means. A meaning is learned for one client by
 * the being that serves them; no meaning is built in here.
 */
import type { Landmark, Reading } from "./reading.ts";

// ---------------------------------------------------------------------------
// The thresholds. Each is a chosen starting value, not fitted to anyone, and
// each is held until client data replaces it.
// ---------------------------------------------------------------------------

/**
 * Samples kept per part: 120. behavior_capture.py's MOVEMENT_HISTORY_LENGTH, chosen as
 * "4 seconds at 30fps". At the 30 to 35 frames a second the reader runs at on
 * the Mac it is still about four seconds, long enough to hold several beats of
 * a movement that repeats once or twice a second.
 */
export const RHYTHM_WINDOW = 120;

/**
 * Samples needed before a part is judged at all: 60. behavior_capture.py's
 * REPETITIVE_PATTERN_LENGTH. About two seconds: fewer than that cannot hold
 * three beats of a slow movement, so no judgement is made.
 */
export const RHYTHM_MIN_SAMPLES = 60;

/**
 * A peak must stand this far above the window's mean movement: 0.02. behavior_capture.py's
 * MOVEMENT_THRESHOLD, which was 2% of the picture. Here movement is measured
 * in the part's own size (a hand in hand-lengths, a head in face-heights), so
 * 0.02 means a peak at least 2% of the part's own size per frame above its
 * usual movement. Measuring in the part's own size keeps the same rule for a
 * body near the camera and one far from it.
 */
export const PEAK_ABOVE_MEAN = 0.02;

/** At least 3 peaks before a repeat is named: behavior_capture.py's rule. Two peaks give one interval, and one interval cannot show steadiness. */
export const MIN_PEAKS = 3;

/**
 * The gaps between peaks must vary by less than 0.3 of their mean (standard
 * deviation over mean): behavior_capture.py's "threshold for consistency". Under it the
 * beats come at a steady pace; over it they are scattered.
 */
export const MAX_INTERVAL_SPREAD = 0.3;

/**
 * A part not seen for more than 500 ms starts its history over. Not in
 * behavior_capture.py, which always had a whole picture to measure. Chosen because half
 * a second without the part means the samples no longer describe one
 * continuous movement, and stitching across the gap would invent beats.
 */
export const MAX_GAP_MS = 500;

/** Pose landmarks count only when MediaPipe rates them visible above 0.5: PhotoTruth V9.3's rule for the same shoulder points. */
export const POSE_VISIBILITY_MIN = 0.5;

// ---------------------------------------------------------------------------
// The behavior capture math, ported
// ---------------------------------------------------------------------------

export interface Repetition {
  /** How many peaks the window holds. */
  peaks: number;
  /** Mean gap between peaks, in samples (frames). */
  meanIntervalSamples: number;
  /** Mean gap between peaks, in milliseconds, from the frames' own times. */
  meanIntervalMs: number;
  /** Peaks of movement per second. A back-and-forth movement makes two peaks per back-and-forth (one each way). */
  peaksPerSecond: number;
  /** Standard deviation of the gaps over their mean. Lower is steadier. */
  spread: number;
  /** 1 - spread: behavior_capture.py's "consistency". */
  steadiness: number;
}

/**
 * Peaks and their steadiness in a run of movement samples.
 * The same steps as behavior_capture.py's _find_repetitive_patterns:
 * a peak is a sample above mean + PEAK_ABOVE_MEAN that is higher than both
 * neighbours; with at least MIN_PEAKS peaks, the gaps between them are steady
 * when their spread is under MAX_INTERVAL_SPREAD.
 *
 * One change: behavior_capture.py turned gaps into a rate with the last frame's fps.
 * The browser's frames do not come at a fixed pace, so the gaps here are also
 * measured in milliseconds from each frame's own time, and the spread is taken
 * on those. With evenly spaced frames the two are the same.
 */
export function findRepetition(values: readonly number[], times: readonly number[]): Repetition | null {
  const n = values.length;
  if (times.length !== n) throw new Error(`findRepetition: ${n} values but ${times.length} times`);
  if (n < RHYTHM_MIN_SAMPLES) return null;
  let sum = 0;
  for (const v of values) sum += v;
  const threshold = sum / n + PEAK_ABOVE_MEAN;
  const peaks: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    const v = values[i];
    if (v > threshold && v > values[i - 1] && v > values[i + 1]) peaks.push(i);
  }
  if (peaks.length < MIN_PEAKS) return null;
  const gapsMs: number[] = [];
  let gapSamples = 0;
  for (let i = 0; i + 1 < peaks.length; i++) {
    gapsMs.push(times[peaks[i + 1]] - times[peaks[i]]);
    gapSamples += peaks[i + 1] - peaks[i];
  }
  const meanMs = gapsMs.reduce((s, g) => s + g, 0) / gapsMs.length;
  if (!(meanMs > 0)) return null;
  const variance = gapsMs.reduce((s, g) => s + (g - meanMs) ** 2, 0) / gapsMs.length;
  const spread = Math.sqrt(variance) / meanMs;
  if (!(spread < MAX_INTERVAL_SPREAD)) return null;
  return {
    peaks: peaks.length,
    meanIntervalSamples: gapSamples / gapsMs.length,
    meanIntervalMs: meanMs,
    peaksPerSecond: 1000 / meanMs,
    spread,
    steadiness: 1 - spread,
  };
}

// ---------------------------------------------------------------------------
// Local time of day
// ---------------------------------------------------------------------------

export interface LocalStamp {
  /** YYYY-MM-DD on this machine's clock. */
  date: string;
  /** HH:MM:SS on this machine's clock, 24-hour. */
  time: string;
  /** Monday ... Sunday. */
  weekday: string;
  /** Minutes since local midnight, for finding the same time on other days. */
  minuteOfDay: number;
  /** Minutes ahead of UTC (Ohio in October: -240). */
  utcOffsetMin: number;
  /** The IANA zone this machine reports, or null if it reports none. */
  timeZone: string | null;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (v: number) => String(v).padStart(2, "0");

export function localStamp(t: number): LocalStamp {
  const d = new Date(t);
  let timeZone: string | null = null;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch (err) {
    console.warn(`Lucent reader: the machine did not report its time zone: ${String(err)}`);
  }
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
    weekday: WEEKDAYS[d.getDay()],
    minuteOfDay: d.getHours() * 60 + d.getMinutes(),
    utcOffsetMin: -d.getTimezoneOffset() || 0, // never -0: in a UTC zone the record says 0
    timeZone,
  };
}

// ---------------------------------------------------------------------------
// Body parts and how much each moved between two frames
// ---------------------------------------------------------------------------

/**
 * The parts the reader follows. Hands are named by the side of the raw image
 * they are on, as the eyes are (image_left is the one nearer the image's left
 * edge). On a raw front camera the image-left hand is the person's own right.
 * The hand model's Left/Right label is not used for this: it assumes a
 * mirrored picture, and it can give two hands the same label.
 */
export type PartId = "head" | "jaw" | "hand_image_left" | "hand_image_right" | "shoulders";

export const PART_IDS: readonly PartId[] = ["head", "jaw", "hand_image_left", "hand_image_right", "shoulders"];

/** Face Mesh points that move with the whole head: nose tip, forehead top, chin, the two sides of the face. */
export const HEAD_POINTS = [1, 10, 152, 234, 454] as const;
/** Forehead top to chin: the head's size. */
export const HEAD_SCALE: readonly [number, number] = [10, 152];
/** Jaw drop is nose tip to chin, over forehead top to nose tip (a span the jaw does not move). */
export const JAW_POINTS = { noseTip: 1, chin: 152, foreheadTop: 10 } as const;
/** Hand size is wrist (0) to the middle finger's knuckle (9). */
export const HAND_SCALE: readonly [number, number] = [0, 9];
/** Pose shoulders: 11 and 12. Their distance is the shoulders' size. */
export const SHOULDER_POINTS = [11, 12] as const;

/** One part as seen in one frame: points in pixels, and the part's own size in pixels. */
export interface PartShape {
  points: { x: number; y: number }[];
  size: number;
  /** For the jaw: its drop ratio. Absent for the other parts. */
  jawDrop?: number;
}

const px = (p: Landmark | undefined, w: number, h: number) => (p ? { x: p[0] * w, y: p[1] * h } : null);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export function headShape(face: readonly Landmark[], w: number, h: number): PartShape | null {
  const points = HEAD_POINTS.map((i) => px(face[i], w, h));
  const a = px(face[HEAD_SCALE[0]], w, h);
  const b = px(face[HEAD_SCALE[1]], w, h);
  if (points.some((p) => !p) || !a || !b) return null;
  const size = dist(a, b);
  return size > 0 ? { points: points as { x: number; y: number }[], size } : null;
}

export function jawShape(face: readonly Landmark[], w: number, h: number): PartShape | null {
  const nose = px(face[JAW_POINTS.noseTip], w, h);
  const chin = px(face[JAW_POINTS.chin], w, h);
  const top = px(face[JAW_POINTS.foreheadTop], w, h);
  if (!nose || !chin || !top) return null;
  const upper = dist(top, nose);
  if (!(upper > 0)) return null;
  return { points: [chin], size: upper, jawDrop: dist(nose, chin) / upper };
}

export function handShape(hand: readonly Landmark[], w: number, h: number): PartShape | null {
  if (hand.length < 21) return null;
  const points = hand.map((p) => px(p, w, h)!);
  const size = dist(points[HAND_SCALE[0]], points[HAND_SCALE[1]]);
  return size > 0 ? { points, size } : null;
}

export function shoulderShape(
  pose: readonly Landmark[],
  visibility: readonly number[],
  w: number,
  h: number,
): PartShape | null {
  const ok = SHOULDER_POINTS.every((i) => pose[i] && (visibility[i] ?? 0) > POSE_VISIBILITY_MIN);
  if (!ok) return null;
  const points = SHOULDER_POINTS.map((i) => px(pose[i], w, h)!);
  const size = dist(points[0], points[1]);
  return size > 0 ? { points, size } : null;
}

/**
 * How much a part moved between two frames, in the part's own size.
 * For the jaw: how much the jaw drop changed. For the others: the mean
 * distance each point travelled, over the part's size now.
 */
export function partMovement(prev: PartShape, curr: PartShape): number {
  if (curr.jawDrop !== undefined && prev.jawDrop !== undefined) return Math.abs(curr.jawDrop - prev.jawDrop);
  const n = Math.min(prev.points.length, curr.points.length);
  if (!n) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) total += dist(prev.points[i], curr.points[i]);
  return total / n / curr.size;
}

/**
 * Which side of the image each hand is on, by its wrist. Two hands: the one
 * whose wrist is nearer the image's left edge is image_left. One hand: the
 * side of the body's midline it is on (the nose tip when a face is read, else
 * the middle of the shoulders, else the middle of the frame). A third hand,
 * if the model ever gives one, is left out.
 */
export function handSides(
  hands: readonly { landmarks: Landmark[] }[],
  midlineX: number,
): { left: Landmark[] | null; right: Landmark[] | null } {
  const withWrist = hands.filter((x) => x.landmarks[0]).map((x) => ({ pts: x.landmarks, x: x.landmarks[0][0] }));
  if (withWrist.length === 0) return { left: null, right: null };
  if (withWrist.length === 1) {
    const only = withWrist[0];
    return only.x < midlineX ? { left: only.pts, right: null } : { left: null, right: only.pts };
  }
  const [a, b] = withWrist.slice(0, 2).sort((p, q) => p.x - q.x);
  return { left: a.pts, right: b.pts };
}

/**
 * The parts one read frame shows. The first face gives the head and jaw, the
 * first body gives the shoulders, and the hands go by image side (handSides).
 */
export function partsFromReading(r: Reading): FrameParts {
  const w = r.frameW;
  const h = r.frameH;
  const face = r.faces[0];
  const body = r.bodies[0];
  const shoulders = body ? shoulderShape(body.landmarks, body.visibility, w, h) : null;
  const midlineX = face?.landmarks[JAW_POINTS.noseTip]
    ? face.landmarks[JAW_POINTS.noseTip][0]
    : body && shoulders
      ? (body.landmarks[11][0] + body.landmarks[12][0]) / 2
      : 0.5;
  const sides = handSides(r.hands, midlineX);
  return {
    head: face ? headShape(face.landmarks, w, h) : null,
    jaw: face ? jawShape(face.landmarks, w, h) : null,
    hand_image_left: sides.left ? handShape(sides.left, w, h) : null,
    hand_image_right: sides.right ? handShape(sides.right, w, h) : null,
    shoulders,
  };
}

// ---------------------------------------------------------------------------
// Following each part over time
// ---------------------------------------------------------------------------

export interface PartRhythm {
  part: PartId;
  /** Movement samples held now (up to RHYTHM_WINDOW). */
  samples: number;
  /** The latest movement, in the part's own size per frame; null before the second frame of the part. */
  movement: number | null;
  /** The repetition found in the window, or null when none is. */
  repetition: Repetition | null;
}

export interface RhythmEvent {
  part: PartId;
  /** Epoch ms of the frame the repeat was first found on. */
  start: number;
  startLocal: LocalStamp;
  /** Epoch ms of the frame it was last found on; equal to start until it is seen again. */
  lastSeen: number;
  /** Set when the repeat is no longer found (or the part left the frame). */
  end: number | null;
  endLocal: LocalStamp | null;
  /** How long it has lasted, start to lastSeen. */
  durationMs: number;
  /** Measured on the last frame it was found on. */
  peaksPerSecond: number;
  steadiness: number;
  peaks: number;
}

class PartTrack {
  values: number[] = [];
  times: number[] = [];
  prev: PartShape | null = null;
  lastT = -Infinity;
  movement: number | null = null;
  repetition: Repetition | null = null;
  open: RhythmEvent | null = null;

  reset() {
    this.values = [];
    this.times = [];
    this.prev = null;
    this.movement = null;
    this.repetition = null;
  }
}

/** What one frame shows of each part (null when the part is not in the frame). */
export type FrameParts = Partial<Record<PartId, PartShape | null>>;

/** Recent rhythm events kept for the house record. */
export const RHYTHM_EVENTS_KEPT = 20;

export class RhythmTracker {
  private tracks = new Map<PartId, PartTrack>(PART_IDS.map((p) => [p, new PartTrack()]));
  private events: RhythmEvent[] = [];

  /** Feed one freshly read frame. Returns the events that began or ended on it. */
  update(t: number, parts: FrameParts): { began: RhythmEvent[]; ended: RhythmEvent[] } {
    const began: RhythmEvent[] = [];
    const ended: RhythmEvent[] = [];
    for (const part of PART_IDS) {
      const track = this.tracks.get(part)!;
      const shape = parts[part] ?? null;
      if (!shape) {
        // Part not in this frame: the next sighting starts a new pair of frames.
        track.prev = null;
        track.movement = null;
        if (t - track.lastT > MAX_GAP_MS) {
          track.reset();
          this.close(track, t, ended);
        }
        continue;
      }
      if (t - track.lastT > MAX_GAP_MS) {
        track.reset();
        this.close(track, t, ended);
      }
      if (track.prev) {
        const m = partMovement(track.prev, shape);
        track.values.push(m);
        track.times.push(t);
        if (track.values.length > RHYTHM_WINDOW) {
          track.values.shift();
          track.times.shift();
        }
        track.movement = m;
      }
      track.prev = shape;
      track.lastT = t;
      track.repetition = findRepetition(track.values, track.times);
      if (track.repetition) {
        if (!track.open) {
          track.open = {
            part,
            start: t,
            startLocal: localStamp(t),
            lastSeen: t,
            end: null,
            endLocal: null,
            durationMs: 0,
            peaksPerSecond: track.repetition.peaksPerSecond,
            steadiness: track.repetition.steadiness,
            peaks: track.repetition.peaks,
          };
          this.events.push(track.open);
          if (this.events.length > RHYTHM_EVENTS_KEPT) this.events.shift();
          began.push(track.open);
        } else {
          track.open.lastSeen = t;
          track.open.durationMs = t - track.open.start;
          track.open.peaksPerSecond = track.repetition.peaksPerSecond;
          track.open.steadiness = track.repetition.steadiness;
          track.open.peaks = track.repetition.peaks;
        }
      } else {
        this.close(track, t, ended);
      }
    }
    return { began, ended };
  }

  private close(track: PartTrack, t: number, ended: RhythmEvent[]) {
    if (!track.open) return;
    track.open.end = t;
    track.open.endLocal = localStamp(t);
    ended.push(track.open);
    track.open = null;
  }

  parts(): PartRhythm[] {
    return PART_IDS.map((part) => {
      const tr = this.tracks.get(part)!;
      return { part, samples: tr.values.length, movement: tr.movement, repetition: tr.repetition };
    });
  }

  /** The most recent events, oldest first; open ones have end: null. */
  recent(): RhythmEvent[] {
    return this.events.map((e) => ({ ...e }));
  }

  clear() {
    for (const tr of this.tracks.values()) {
      tr.reset();
      tr.lastT = -Infinity;
      tr.open = null;
    }
    this.events = [];
  }
}
