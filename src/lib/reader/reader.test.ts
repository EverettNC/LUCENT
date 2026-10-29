import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { checkReaderFiles } from "./assets.ts";
import { openReader } from "./engine.ts";
import { houseReading, unavailableHouseReading, type Reading } from "./reading.ts";
import { BlinkLog, createThrottle, RateCounter, SampleSeries } from "./time.ts";
import { houseLine, houseMessage } from "../cornea/house-record.ts";

describe("throttle", () => {
  it("lets the first call through, then one per interval", () => {
    const pass = createThrottle(250);
    const times = [0, 10, 100, 249, 250, 251, 499, 500, 760];
    assert.deepEqual(
      times.filter((t) => pass(t)),
      [0, 250, 500, 760],
    );
  });

  it("holds about four a second on a real clock", async () => {
    const pass = createThrottle(250);
    const start = performance.now();
    let passed = 0;
    while (performance.now() - start < 1100) {
      if (pass(performance.now())) passed++;
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.ok(passed >= 4 && passed <= 5, `passed ${passed}`);
  });
});

describe("series and blinks", () => {
  it("keeps only the window and hands back what is new", () => {
    const s = new SampleSeries(1000);
    for (let t = 0; t <= 2000; t += 100) s.push(t, t / 1000);
    assert.equal(s.since(-1)[0][0], 1000);
    assert.deepEqual(
      s.since(1800).map(([t]) => t),
      [1900, 2000],
    );
  });

  it("logs a blink on the closed-to-open edge and counts the rate", () => {
    const b = new BlinkLog(60_000);
    assert.equal(b.update(0, false), null);
    assert.equal(b.update(100, true), null);
    assert.equal(b.update(150, true), null);
    const e = b.update(220, false);
    assert.deepEqual(e, { start: 100, end: 220, durationMs: 120 });
    b.update(1000, true);
    b.update(1100, false);
    assert.equal(b.recent().length, 2);
    assert.equal(b.perMinute(), 2);
    b.update(70_000, false);
    assert.equal(b.recent().length, 0, "events older than the window are dropped");
  });

  it("a frame with no eyes read does not end or start a blink", () => {
    const b = new BlinkLog();
    b.update(0, true);
    b.update(50, null);
    assert.equal(b.update(100, false), null);
  });

  it("counts frames read in the last second", () => {
    const r = new RateCounter();
    for (let t = 0; t < 1000; t += 40) r.tick(t);
    assert.equal(r.rate(999), 25);
    assert.equal(r.rate(2000), 0);
  });
});

describe("house record shape", () => {
  const eye = { seeing: true, kind: "camera" as const, transmission: 0.9, focused: true };

  it("keeps the four eye fields exactly as they were", () => {
    const m = houseMessage(eye, undefined, 5);
    assert.deepEqual(m, { source: "lucent", t: 5, lucent: eye });
    assert.deepEqual(Object.keys(m.lucent).sort(), ["focused", "kind", "seeing", "transmission"]);
  });

  it("adds the reading beside them, never inside, as kind \"reading\"", () => {
    const reading = unavailableHouseReading("reader is loading", 7);
    const m = houseMessage(eye, reading, 7);
    assert.equal(m.kind, "reading");
    assert.equal(m.source, "lucent");
    assert.deepEqual(Object.keys(m.lucent).sort(), ["focused", "kind", "seeing", "transmission"]);
    assert.equal(m.reading?.available, false);
    assert.equal(m.reading?.reason, "reader is loading");
  });

  it("carries faces, gaze, mouth, hands, fps and availability, rounded", () => {
    const landmarks = Array.from({ length: 478 }, (_, i) => [i / 1000, 0.123456789, -0.01] as [number, number, number]);
    const reading: Reading = {
      t: 1000,
      frameW: 640,
      frameH: 480,
      ms: 12.3456,
      face: { available: true, reason: null, delegate: "GPU" },
      handsPart: { available: false, reason: "hand model missing", delegate: null },
      posePart: { available: true, reason: null, delegate: "GPU" },
      hands: [],
      bodies: [
        {
          landmarks: Array.from({ length: 33 }, (_, i) => [i / 100, 0.5, 0.012345] as [number, number, number]),
          visibility: Array.from({ length: 33 }, () => 0.98765),
        },
      ],
      faces: [
        {
          landmarks,
          pose: { yawDeg: 10.123, pitchDeg: -3.456, rollDeg: 0.5 },
          matrixLayout: "column-major",
          blendshapes: { jawOpen: 0.333333, eyeBlinkLeft: 0.1, eyeBlinkRight: 0.2 },
          gaze: { horizontal: 0.25, vertical: 0, cell: "right" },
          iris: {
            irisRatio: 0.4,
            perEye: { image_left: { irisRatio: 0.4, openness: 0.3 }, image_right: { irisRatio: 0.4, openness: 0.31 } },
            horizontal: "right",
            closed: false,
          },
          mouth: { open: 0.05, width: 0.3, jawOpen: 0.333333 },
        },
      ],
    };
    const h = houseReading(reading, {
      fps: 24,
      mouthSeries: [
        [990, 0.0412345],
        [1000, 0.05],
      ],
      blinks: { perMinute: 12, recent: [] },
      rhythm: {
        parts: [
          {
            part: "hand_image_right",
            samples: 120,
            movement: 0.123456,
            repetition: {
              peaks: 8,
              meanIntervalSamples: 10.7,
              meanIntervalMs: 356.66666,
              peaksPerSecond: 2.80373831,
              spread: 0.0712345,
              steadiness: 0.9287655,
            },
          },
          { part: "head", samples: 120, movement: 0.001, repetition: null },
        ],
        events: [],
      },
    });
    assert.equal(h.available, true, "face is available even though hands are not");
    assert.equal(h.reason, "hand model missing");
    assert.equal(h.fps, 24);
    assert.equal(h.ms, 12.35);
    assert.deepEqual(h.delegate, { face: "GPU", hands: null, pose: "GPU" });
    assert.equal(h.bodies, 1);
    assert.equal(h.body[0].landmarks.length, 33);
    assert.equal(h.body[0].visibility[0], 0.988);
    assert.deepEqual(h.rhythm.parts[0], {
      part: "hand_image_right",
      samples: 120,
      movement: 0.1235,
      repeating: true,
      peaksPerSecond: 2.804,
      steadiness: 0.929,
      peaks: 8,
    });
    assert.equal(h.rhythm.parts[1].repeating, false);
    assert.equal(h.rhythm.parts[1].peaksPerSecond, null);
    assert.equal(h.local.minuteOfDay, new Date(1000).getHours() * 60 + new Date(1000).getMinutes());
    assert.equal(h.faces, 1);
    assert.equal(h.hands, 0);
    assert.equal(h.face[0].gaze.direction, "right");
    assert.equal(h.face[0].gaze.irisHorizontal, "right");
    assert.equal(h.face[0].mouth.jawOpen, 0.3333);
    assert.equal(h.face[0].pose?.yawDeg, 10.12);
    assert.equal(h.face[0].lips.length, 40);
    assert.equal(h.face[0].lips[0][1], 0.1235);
    assert.deepEqual(h.mouthSeries[0], [990, 0.0412]);
    for (const word of ["happy", "sad", "angry", "scared", "fine", "emotion", "feeling"]) {
      assert.ok(!JSON.stringify(h).toLowerCase().includes(word), `no "${word}" in a reading`);
    }
  });

  it("is one line of JSON that reads back the same", () => {
    const m = houseMessage(eye, unavailableHouseReading("line\nbreak in a reason", 9), 9);
    const line = houseLine(m);
    assert.ok(!line.includes("\n"));
    assert.deepEqual(JSON.parse(line), m);
  });
});

// --- Real files over a real local HTTP server --------------------------------

const PUBLIC = fileURLToPath(new URL("../../../public", import.meta.url));

function serve(root: string, mode: "files" | "html-fallback"): Promise<{ server: Server; base: string }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = normalize(join(root, decodeURIComponent((req.url ?? "/").split("?")[0])));
      let size = -1;
      try {
        if (path.startsWith(root) && statSync(path).isFile()) size = statSync(path).size;
      } catch {
        size = -1;
      }
      if (size >= 0) {
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": size });
        res.end(req.method === "HEAD" ? undefined : readFileSync(path));
        return;
      }
      if (mode === "html-fallback") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(req.method === "HEAD" ? undefined : "<!doctype html><title>app</title>");
        return;
      }
      res.writeHead(404, { "content-type": "text/plain" });
      res.end();
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, base: `http://127.0.0.1:${port}/mediapipe` });
    });
  });
}

describe("reader files", () => {
  const empty = mkdtempSync(join(tmpdir(), "lucent-reader-empty-"));
  const servers: Server[] = [];
  after(() => {
    servers.forEach((s) => s.close());
    rmSync(empty, { recursive: true, force: true });
  });

  it("the committed files are all there", async () => {
    const { server, base } = await serve(PUBLIC, "files");
    servers.push(server);
    assert.deepEqual(await checkReaderFiles(base), { available: true });
  });

  it("missing files give available:false with every missing path named", async () => {
    const { server, base } = await serve(empty, "files");
    servers.push(server);
    const r = await checkReaderFiles(base);
    assert.equal(r.available, false);
    if (r.available) return;
    for (const f of ["face_landmarker.task", "hand_landmarker.task", "vision_wasm_internal.wasm"]) {
      assert.ok(r.reason.includes(f), `reason names ${f}: ${r.reason}`);
    }
    assert.ok(r.reason.includes("HTTP 404"));
  });

  it("an HTML page in a model's place is not a model", async () => {
    const { server, base } = await serve(empty, "html-fallback");
    servers.push(server);
    const r = await checkReaderFiles(base, ["faceModel"]);
    assert.equal(r.available, false);
    if (!r.available) assert.ok(r.reason.includes("HTML page"), r.reason);
  });

  describe("openReader with the model files missing", () => {
    let base = "";
    before(async () => {
      const s = await serve(empty, "files");
      servers.push(s.server);
      base = s.base;
    });
    it("reports available:false with the reason, and no reading", async () => {
      const r = await openReader(base);
      assert.equal(r.available, false);
      if (!r.available) {
        assert.ok(r.reason.includes("reader files missing"), r.reason);
        assert.ok(r.reason.includes("vision_wasm_internal"), r.reason);
      }
      assert.ok(!("engine" in r));
    });
  });
});
