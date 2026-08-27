import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { eyeFromLive } from "./house-record.ts";

describe("Lucent house eye", () => {
  it("idle demo world is not the house", () => {
    const eye = eyeFromLive({
      status: "idle",
      kind: "world",
      transmission: 0.94,
      defocusD: 0,
    });
    assert.equal(eye.seeing, false);
    assert.equal(eye.kind, null);
  });

  it("live camera is sight", () => {
    const eye = eyeFromLive({
      status: "live",
      kind: "camera",
      transmission: 0.88,
      defocusD: 0.2,
    });
    assert.equal(eye.seeing, true);
    assert.equal(eye.kind, "camera");
    assert.equal(eye.focused, true);
  });
});
