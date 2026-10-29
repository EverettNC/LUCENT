import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EYE_INDICES,
  GAZE_SCORE_STEP,
  gazeCell,
  gazeFromBlendshapes,
  irisFromLandmarks,
  matrixLayout,
  mouthFromLandmarks,
  MOUTH_INDICES,
  poseFromMatrix,
  type Point3,
} from "./geometry.ts";

const rad = (d: number) => (d * Math.PI) / 180;

/** R = Rz(roll) · Ry(yaw) · Rx(pitch), as rows. */
function rotation(yawDeg: number, pitchDeg: number, rollDeg: number): number[][] {
  const [y, x, z] = [rad(yawDeg), rad(pitchDeg), rad(rollDeg)];
  const Rx = [
    [1, 0, 0],
    [0, Math.cos(x), -Math.sin(x)],
    [0, Math.sin(x), Math.cos(x)],
  ];
  const Ry = [
    [Math.cos(y), 0, Math.sin(y)],
    [0, 1, 0],
    [-Math.sin(y), 0, Math.cos(y)],
  ];
  const Rz = [
    [Math.cos(z), -Math.sin(z), 0],
    [Math.sin(z), Math.cos(z), 0],
    [0, 0, 1],
  ];
  const mul = (a: number[][], b: number[][]) =>
    a.map((row, i) => b[0].map((_, j) => row.reduce((s, _v, k) => s + a[i][k] * b[k][j], 0)));
  return mul(mul(Rz, Ry), Rx);
}

/** 4x4 rigid transform with a translation, flattened in the given layout. */
function matrix(r: number[][], t: [number, number, number], layout: "column-major" | "row-major") {
  const m = [
    [r[0][0], r[0][1], r[0][2], t[0]],
    [r[1][0], r[1][1], r[1][2], t[1]],
    [r[2][0], r[2][1], r[2][2], t[2]],
    [0, 0, 0, 1],
  ];
  const out: number[] = [];
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) out.push(layout === "row-major" ? m[a][b] : m[b][a]);
  return out;
}

describe("head pose from the transformation matrix", () => {
  const cases: [number, number, number][] = [
    [0, 0, 0],
    [25, 0, 0],
    [0, -15, 0],
    [0, 0, 30],
    [-35, 12, -8],
    [60, -40, 20],
  ];
  for (const layout of ["column-major", "row-major"] as const) {
    for (const [yaw, pitch, roll] of cases) {
      it(`${layout}: yaw ${yaw}, pitch ${pitch}, roll ${roll} comes back`, () => {
        const data = matrix(rotation(yaw, pitch, roll), [1.5, -2, -45], layout);
        const got = poseFromMatrix(data);
        assert.ok(got, "pose expected");
        assert.equal(got.layout, layout);
        assert.ok(Math.abs(got.pose.yawDeg - yaw) < 1e-6, `yaw ${got.pose.yawDeg}`);
        assert.ok(Math.abs(got.pose.pitchDeg - pitch) < 1e-6, `pitch ${got.pose.pitchDeg}`);
        assert.ok(Math.abs(got.pose.rollDeg - roll) < 1e-6, `roll ${got.pose.rollDeg}`);
      });
    }
  }

  it("refuses a matrix that is not a rigid transform", () => {
    const bad = Array.from({ length: 16 }, (_, i) => i + 1);
    assert.equal(matrixLayout(bad), null);
    assert.equal(poseFromMatrix(bad), null);
    assert.equal(poseFromMatrix([1, 0, 0]), null);
  });
});

describe("gaze direction from blendshape numbers", () => {
  it("all zeros is center", () => {
    const g = gazeFromBlendshapes({});
    assert.equal(g.cell, "center");
    assert.equal(g.horizontal, 0);
    assert.equal(g.vertical, 0);
  });

  it("left eye out and right eye in is the person's own left", () => {
    const g = gazeFromBlendshapes({ eyeLookOutLeft: 0.6, eyeLookInRight: 0.6 });
    assert.equal(g.cell, "left");
    assert.ok(Math.abs(g.horizontal + 0.6) < 1e-9);
  });

  it("left eye in and right eye out is the person's own right", () => {
    assert.equal(gazeFromBlendshapes({ eyeLookInLeft: 0.5, eyeLookOutRight: 0.5 }).cell, "right");
  });

  it("both eyes up is top, both down is bottom", () => {
    assert.equal(gazeFromBlendshapes({ eyeLookUpLeft: 0.5, eyeLookUpRight: 0.5 }).cell, "top");
    assert.equal(gazeFromBlendshapes({ eyeLookDownLeft: 0.4, eyeLookDownRight: 0.4 }).cell, "bottom");
  });

  it("up and to the person's right is top_right", () => {
    const g = gazeFromBlendshapes({
      eyeLookUpLeft: 0.5,
      eyeLookUpRight: 0.5,
      eyeLookInLeft: 0.5,
      eyeLookOutRight: 0.5,
    });
    assert.equal(g.cell, "top_right");
  });

  it("opposite scores cancel", () => {
    const g = gazeFromBlendshapes({ eyeLookUpLeft: 0.5, eyeLookUpRight: 0.5, eyeLookDownLeft: 0.5, eyeLookDownRight: 0.5 });
    assert.equal(g.cell, "center");
  });

  it("just under the step stays center, at the step moves", () => {
    const under = GAZE_SCORE_STEP - 0.001;
    assert.equal(gazeFromBlendshapes({ eyeLookOutLeft: under, eyeLookInRight: under }).cell, "center");
    assert.equal(gazeFromBlendshapes({ eyeLookOutLeft: GAZE_SCORE_STEP, eyeLookInRight: GAZE_SCORE_STEP }).cell, "left");
  });

  it("names all nine of AlphaVox's cells", () => {
    const s = GAZE_SCORE_STEP;
    assert.deepEqual(
      [
        [-s, s],
        [0, s],
        [s, s],
        [-s, 0],
        [0, 0],
        [s, 0],
        [-s, -s],
        [0, -s],
        [s, -s],
      ].map(([h, v]) => gazeCell(h, v)),
      ["top_left", "top", "top_right", "left", "center", "right", "bottom_left", "bottom", "bottom_right"],
    );
  });
});

/** A landmark list with only the named indices placed; the rest undefined. */
function landmarks(points: Record<number, [number, number]>): Point3[] {
  const out: Point3[] = [];
  for (const [i, [x, y]] of Object.entries(points)) out[Number(i)] = { x, y, z: 0 };
  return out;
}

function eyes(irisAt: number, lidGap: number) {
  // Two eyes 0.1 wide in a square frame; irisAt is 0..1 across each eye.
  const pts: Record<number, [number, number]> = {};
  type Eye = { corners: readonly [number, number]; lids: readonly [number, number]; iris: number };
  const place = (e: Eye, x0: number) => {
    pts[e.corners[0]] = [x0, 0.4];
    pts[e.corners[1]] = [x0 + 0.1, 0.4];
    pts[e.lids[0]] = [x0 + 0.05, 0.4 - lidGap / 2];
    pts[e.lids[1]] = [x0 + 0.05, 0.4 + lidGap / 2];
    pts[e.iris] = [x0 + 0.1 * irisAt, 0.4];
  };
  place(EYE_INDICES.image_left, 0.3);
  place(EYE_INDICES.image_right, 0.6);
  return landmarks(pts);
}

describe("iris reading (AlphaVox's technique)", () => {
  it("iris in the middle of an open eye reads center and open", () => {
    const r = irisFromLandmarks(eyes(0.5, 0.04), 1000, 1000);
    assert.ok(Math.abs((r.irisRatio ?? -1) - 0.5) < 1e-9);
    assert.equal(r.horizontal, "center");
    assert.equal(r.closed, false);
  });

  it("iris toward the image's right is the person's own left (raw frame)", () => {
    assert.equal(irisFromLandmarks(eyes(0.8, 0.04), 1000, 1000).horizontal, "left");
    assert.equal(irisFromLandmarks(eyes(0.2, 0.04), 1000, 1000).horizontal, "right");
  });

  it("lid gap under a fifth of eye width reads closed", () => {
    assert.equal(irisFromLandmarks(eyes(0.5, 0.015), 1000, 1000).closed, true);
  });

  it("with no eye landmarks nothing is guessed", () => {
    const r = irisFromLandmarks([], 1000, 1000);
    assert.equal(r.irisRatio, null);
    assert.equal(r.horizontal, null);
    assert.equal(r.closed, null);
  });
});

describe("mouth openness", () => {
  it("is lip gap over face height", () => {
    const m = MOUTH_INDICES;
    const lm = landmarks({
      [m.foreheadTop]: [0.5, 0.2],
      [m.chin]: [0.5, 0.8],
      [m.upperInner]: [0.5, 0.65],
      [m.lowerInner]: [0.5, 0.71],
      [m.cornerA]: [0.44, 0.68],
      [m.cornerB]: [0.56, 0.68],
    });
    const r = mouthFromLandmarks(lm, 640, 640);
    assert.ok(Math.abs((r.open ?? -1) - 0.1) < 1e-9);
    assert.ok(Math.abs((r.width ?? -1) - 0.2) < 1e-9);
  });

  it("reports nothing without a face height", () => {
    assert.deepEqual(mouthFromLandmarks([], 640, 480), { open: null, width: null });
  });
});
