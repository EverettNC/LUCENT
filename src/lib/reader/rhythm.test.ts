import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Landmark } from "./reading.ts";
import {
  findRepetition,
  handShape,
  handSides,
  headShape,
  jawShape,
  localStamp,
  MAX_GAP_MS,
  partMovement,
  RhythmTracker,
  shoulderShape,
  type FrameParts,
} from "./rhythm.ts";

const FRAME_MS = 1000 / 30;
const evenTimes = (n: number) => Array.from({ length: n }, (_, i) => i * FRAME_MS);
const spikes = (n: number, at: number[], height = 0.2) => {
  const v = new Array<number>(n).fill(0);
  for (const i of at) v[i] = height;
  return v;
};

/**
 * The same six series were run through _find_repetitive_patterns, copied
 * unchanged from behavior_capture.py (laid down in code in 2024 from
 * Everett's notebooks), with numpy 2.4.6 and fps 30 on
 * Everett's Mac (2026-10-29). Its answers are written here as it gave them:
 * frequency (fps / mean gap), consistency (1 - std/mean) and count.
 */
const ORIGINAL: Record<string, { frequency: number; consistency: number; count: number } | null> = {
  triangle_period_15: { frequency: 2.0, consistency: 1.0, count: 7 },
  steady_spikes: { frequency: 1.9626168224299065, consistency: 0.9326065182156263, count: 8 },
  irregular_spikes: null,
  too_short: null,
  two_peaks: null,
  flat: null,
};

const SERIES: Record<string, number[]> = {
  triangle_period_15: Array.from({ length: 120 }, (_, i) => 0.01 * (i % 15)),
  steady_spikes: spikes(120, [10, 25, 41, 55, 72, 86, 101, 117]),
  irregular_spikes: spikes(120, [5, 9, 30, 33, 70, 100]),
  too_short: Array.from({ length: 59 }, (_, i) => 0.01 * (i % 15)),
  two_peaks: spikes(120, [20, 80]),
  flat: new Array<number>(120).fill(0.01),
};

describe("the behavior capture rhythm math, ported", () => {
  for (const [name, values] of Object.entries(SERIES)) {
    it(`gives the original's answer on ${name}`, () => {
      const got = findRepetition(values, evenTimes(values.length));
      const want = ORIGINAL[name];
      if (want === null) {
        assert.equal(got, null);
        return;
      }
      assert.ok(got, `expected a repetition on ${name}`);
      assert.equal(got.peaks, want.count);
      assert.ok(Math.abs(got.peaksPerSecond - want.frequency) < 1e-9, `${got.peaksPerSecond} vs ${want.frequency}`);
      assert.ok(Math.abs(got.steadiness - want.consistency) < 1e-9, `${got.steadiness} vs ${want.consistency}`);
    });
  }

  it("measures gaps by each frame's own time when frames are uneven", () => {
    // Peaks every 10 frames, but frames come 20 ms apart: 200 ms gaps, 5 a second.
    const values = Array.from({ length: 100 }, (_, i) => (i % 10 === 5 ? 0.3 : 0));
    const times = Array.from({ length: 100 }, (_, i) => i * 20);
    const r = findRepetition(values, times);
    assert.ok(r);
    assert.equal(r.meanIntervalMs, 200);
    assert.equal(r.peaksPerSecond, 5);
    assert.equal(r.meanIntervalSamples, 10);
  });

  it("refuses values and times of different lengths, loudly", () => {
    assert.throws(() => findRepetition([0, 1], [0]), /2 values but 1 times/);
  });
});

// --- Body parts ----------------------------------------------------------------

const W = 640;
const H = 480;

/** A face of 478 points with the ones the reader uses placed like a real face, shifted by (dx, dy), jaw dropped by `jaw`. */
function face(dx = 0, dy = 0, jaw = 0): Landmark[] {
  const pts: Landmark[] = Array.from({ length: 478 }, () => [0.5 + dx, 0.5 + dy, 0]);
  pts[10] = [0.5 + dx, 0.3 + dy, 0]; // forehead top
  pts[1] = [0.5 + dx, 0.5 + dy, 0]; // nose tip
  pts[152] = [0.5 + dx, 0.65 + dy + jaw, 0]; // chin
  pts[234] = [0.4 + dx, 0.5 + dy, 0];
  pts[454] = [0.6 + dx, 0.5 + dy, 0];
  return pts;
}

function hand(cx: number, cy: number): Landmark[] {
  return Array.from({ length: 21 }, (_, i) => [cx + (i % 5) * 0.01, cy - Math.floor(i / 5) * 0.02, 0] as Landmark);
}

describe("part shapes and movement", () => {
  it("measures the head in face heights, whatever its size on screen", () => {
    const a = headShape(face(), W, H)!;
    const b = headShape(face(0.05, 0), W, H)!;
    // Every head point moved 0.05 * 640 = 32 px; face height is 0.35 * 480 = 168 px.
    assert.ok(Math.abs(partMovement(a, b) - 32 / 168) < 1e-12);
  });

  it("does not count a still jaw as moving when the whole head moves", () => {
    const a = jawShape(face(), W, H)!;
    const b = jawShape(face(0.1, 0.05), W, H)!;
    assert.ok(partMovement(a, b) < 1e-12, "only float rounding, no movement");
    const c = jawShape(face(0, 0, 0.02), W, H)!;
    assert.ok(partMovement(a, c) > 0);
  });

  it("measures a hand in hand-lengths", () => {
    const a = handShape(hand(0.3, 0.6), W, H)!;
    const b = handShape(hand(0.3, 0.62), W, H)!;
    assert.ok(partMovement(a, b) > 0);
    assert.equal(handShape(hand(0.3, 0.6).slice(0, 20), W, H), null, "fewer than 21 points is not a hand");
  });

  it("uses shoulders only when the pose model rates both visible above 0.5", () => {
    const pose: Landmark[] = Array.from({ length: 33 }, () => [0.5, 0.5, 0]);
    pose[11] = [0.4, 0.7, 0];
    pose[12] = [0.6, 0.7, 0];
    const vis = new Array<number>(33).fill(0.9);
    assert.ok(shoulderShape(pose, vis, W, H));
    vis[12] = 0.4;
    assert.equal(shoulderShape(pose, vis, W, H), null);
  });
});

describe("rhythm per part", () => {
  /** Frames at 30 a second: the head holds still, the image-right hand moves up and down `hz` times a second. */
  function frames(seconds: number, hz: number, start = 0) {
    const out: { t: number; parts: FrameParts }[] = [];
    for (let i = 0; i < seconds * 30; i++) {
      const t = start + i * FRAME_MS;
      const y = 0.6 + 0.08 * Math.sin(2 * Math.PI * hz * (t / 1000));
      out.push({
        t,
        parts: {
          head: headShape(face(), W, H),
          jaw: jawShape(face(), W, H),
          hand_image_right: handShape(hand(0.3, y), W, H),
        },
      });
    }
    return out;
  }

  it("names the part that repeats and only that part", () => {
    const r = new RhythmTracker();
    const began: string[] = [];
    for (const f of frames(5, 1.4)) began.push(...r.update(f.t, f.parts).began.map((e) => e.part));
    assert.deepEqual(began, ["hand_image_right"]);
    const parts = Object.fromEntries(r.parts().map((p) => [p.part, p]));
    assert.ok(parts.hand_image_right.repetition);
    // Up and down 1.4 times a second: two movement peaks per up-and-down, 2.8 a second.
    assert.ok(Math.abs(parts.hand_image_right.repetition!.peaksPerSecond - 2.8) < 0.3, String(parts.hand_image_right.repetition!.peaksPerSecond));
    assert.ok(parts.hand_image_right.repetition!.steadiness > 0.7);
    assert.equal(parts.head.repetition, null);
    assert.equal(parts.jaw.repetition, null);
    assert.equal(parts.hand_image_left.samples, 0);
    assert.equal(parts.shoulders.samples, 0);
  });

  it("stamps a rhythm with the local time it began and closes it when the part leaves", () => {
    const r = new RhythmTracker();
    const t0 = new Date(2026, 9, 27, 14, 30, 0).getTime(); // a Tuesday, 2:30 pm on this machine's clock
    for (const f of frames(5, 1.4, t0)) r.update(f.t, f.parts);
    const open = r.recent().find((e) => e.part === "hand_image_right");
    assert.ok(open);
    assert.equal(open.end, null);
    assert.equal(open.startLocal.weekday, "Tuesday");
    assert.equal(open.startLocal.date, "2026-10-27");
    assert.ok(open.startLocal.time.startsWith("14:30:0"), open.startLocal.time);
    assert.equal(open.startLocal.minuteOfDay, 14 * 60 + 30);

    // The hand leaves the frame for longer than MAX_GAP_MS.
    const tGone = t0 + 5000 + MAX_GAP_MS + 100;
    const { ended } = r.update(tGone, { head: headShape(face(), W, H) });
    assert.equal(ended.length, 1);
    assert.equal(ended[0].part, "hand_image_right");
    assert.equal(ended[0].end, tGone);
    assert.equal(r.parts().find((p) => p.part === "hand_image_right")!.samples, 0, "history starts over after the gap");
  });

  it("says nothing about what a movement means", () => {
    const r = new RhythmTracker();
    for (const f of frames(5, 1.4)) r.update(f.t, f.parts);
    const text = JSON.stringify({ parts: r.parts(), events: r.recent() }).toLowerCase();
    for (const word of ["tic", "stim", "stress", "happy", "sad", "angry", "fear", "thirst", "hungry", "sugar", "means", "meaning"]) {
      assert.ok(!new RegExp(`\\b${word}\\b`).test(text), `no "${word}" in a rhythm reading`);
    }
  });
});

describe("which side a hand is on", () => {
  const at = (x: number) => ({ landmarks: hand(x, 0.6) });
  it("puts the hand nearer the image's left edge on the left when there are two", () => {
    const s = handSides([at(0.7), at(0.2)], 0.5);
    assert.equal(s.left![0][0], 0.2);
    assert.equal(s.right![0][0], 0.7);
  });
  it("puts a single hand on the side of the midline it is on", () => {
    assert.equal(handSides([at(0.3)], 0.5).right, null);
    assert.equal(handSides([at(0.3)], 0.2).left, null);
  });
  it("reads no hand as no hand", () => {
    assert.deepEqual(handSides([], 0.5), { left: null, right: null });
  });
});

describe("local time stamp", () => {
  it("reads this machine's own clock and zone", () => {
    const t = new Date(2026, 0, 4, 6, 5, 9).getTime();
    const s = localStamp(t);
    assert.equal(s.date, "2026-01-04");
    assert.equal(s.time, "06:05:09");
    assert.equal(s.weekday, "Sunday");
    assert.equal(s.minuteOfDay, 365);
    assert.equal(s.utcOffsetMin, -new Date(t).getTimezoneOffset() || 0);
    assert.equal(s.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});
