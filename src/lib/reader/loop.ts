/**
 * The reader's frame loop. Runs on requestAnimationFrame against the RAW
 * live source (the frame before the cornea shader touches it). One frame is
 * read at a time; while a read is running the browser does not queue more,
 * so frames are dropped, never stacked up.
 */
import { getLiveSnap, liveFrameSerial, liveSourceReady } from "../cornea/live-feed.ts";
import { eyeFromLive, postLucentHouse } from "../cornea/house-record.ts";
import { openReader, type OpenResult, type ReaderEngine, type ReaderSource } from "./engine.ts";
import { houseReading, unavailableHouseReading, type Reading } from "./reading.ts";
import { useReader } from "./store.ts";
import { BlinkLog, createThrottle, RateCounter, SampleSeries } from "./time.ts";
import { partsFromReading, RhythmTracker } from "./rhythm.ts";

/** Readings posted to the house record: at most four a second. */
export const PUBLISH_INTERVAL_MS = 250;
/** The on-screen numbers: at most ten updates a second. */
const PANEL_INTERVAL_MS = 100;
/** How long the mouth-openness series is kept for. */
const MOUTH_WINDOW_MS = 10_000;

let opening: Promise<OpenResult> | null = null;

/**
 * Counts the frames a video element actually presents, through
 * requestVideoFrameCallback. A live camera's currentTime moves on every
 * animation frame, not only when a new camera frame arrives, so it cannot say
 * whether the picture changed; read twice, one camera frame would look like
 * a stop followed by a jump, and the rhythm math would see beats that are not
 * there. Where the browser has no requestVideoFrameCallback the counter is
 * null and the loop says so in the reading's reason.
 */
function presentedFrameCounter(video: HTMLVideoElement): { count: () => number; stop: () => void } | null {
  type Rvfc = (cb: () => void) => number;
  const v = video as HTMLVideoElement & { requestVideoFrameCallback?: Rvfc; cancelVideoFrameCallback?: (h: number) => void };
  if (typeof v.requestVideoFrameCallback !== "function") return null;
  let n = 0;
  let handle = 0;
  let stopped = false;
  const onFrame = () => {
    if (stopped) return;
    n += 1;
    handle = v.requestVideoFrameCallback!(onFrame);
  };
  handle = v.requestVideoFrameCallback(onFrame);
  return {
    count: () => n,
    stop: () => {
      stopped = true;
      v.cancelVideoFrameCallback?.(handle);
    },
  };
}

/** Said beside a reading when a video's new frames cannot be told from repeats. */
export const NO_FRAME_CALLBACK =
  "this browser has no requestVideoFrameCallback, so a repeated video frame may be read twice";

/** Load once; later toggles reuse the loaded reader. */
function loadReader(): Promise<OpenResult> {
  if (!opening) {
    opening = openReader().then((r) => {
      if (!r.available) opening = null; // a later toggle tries again
      return r;
    });
  }
  return opening;
}

export interface LoopHooks {
  /** Called every animation frame with the raw source and the last reading. */
  draw?: (source: ReaderSource | null, reading: Reading | null, engine: ReaderEngine | null) => void;
}

export function startReaderLoop(hooks: LoopHooks = {}): () => void {
  const store = useReader.getState();
  let stopped = false;
  let raf = 0;
  let engine: ReaderEngine | null = null;
  let last: Reading | null = null;
  let lastVideoTime = -1;
  let frames: ReturnType<typeof presentedFrameCounter> = null;
  let lastPresented = -1;
  let lastSerial = -1;
  let lastSource: ReaderSource | null = null;
  let lastPublishedT = -Infinity;
  // A fresh reading not yet posted / not yet shown. A still photo gives one
  // fresh frame only; it must still reach the house record when the gate
  // next opens, not be lost because it landed between two posts.
  let unposted = false;
  let unshown = false;
  const mouth = new SampleSeries(MOUTH_WINDOW_MS);
  const blinks = new BlinkLog();
  const rhythm = new RhythmTracker();
  let rate = new RateCounter();
  const publishGate = createThrottle(PUBLISH_INTERVAL_MS);
  const idleGate = createThrottle(1000);
  const panelGate = createThrottle(PANEL_INTERVAL_MS);

  // The four eye fields are taken at the moment of posting, from the live
  // feed itself, so a reading never rides with a stale "seeing".
  const publish = (reading: ReturnType<typeof houseReading>) => {
    const optics = useReader.getState().optics;
    if (!optics) return;
    const snap = getLiveSnap();
    postLucentHouse(eyeFromLive({ status: snap.status, kind: snap.kind, ...optics }), reading);
  };

  store.report({ status: "loading", reason: "loading the reader from this machine", latest: null, house: null, fps: 0 });

  void loadReader().then((result) => {
    if (stopped) return;
    if (!result.available) {
      const house = unavailableHouseReading(result.reason, Date.now());
      useReader.getState().report({ status: "unavailable", reason: result.reason, house });
      publish(house);
      return;
    }
    engine = result.engine;
    raf = requestAnimationFrame(tick);
  });

  function tick() {
    if (stopped || !engine) return;
    const now = performance.now();
    const source = liveSourceReady(getLiveSnap());

    if (!source) {
      if (lastSource) rate = new RateCounter();
      lastSource = null;
      if (idleGate(now)) {
        const reason = "no light: nothing live to read (camera, screen, photo or video)";
        const house = unavailableHouseReading(reason, Date.now());
        useReader.getState().report({ status: "waiting", reason, house, fps: rate.rate(now) });
        publish(house);
      }
      hooks.draw?.(null, null, engine);
      raf = requestAnimationFrame(tick);
      return;
    }

    // Only read a frame that is new: the video presented a new frame, or a canvas/still was replaced.
    let fresh: boolean;
    if (source instanceof HTMLVideoElement) {
      if (source !== lastSource) {
        frames?.stop();
        frames = presentedFrameCounter(source);
        lastPresented = -1;
      }
      if (frames) {
        const presented = frames.count();
        fresh = presented !== lastPresented;
        lastPresented = presented;
      } else {
        fresh = source !== lastSource || source.currentTime !== lastVideoTime;
        lastVideoTime = source.currentTime;
      }
    } else {
      frames?.stop();
      frames = null;
      const serial = liveFrameSerial();
      fresh = source !== lastSource || serial !== lastSerial;
      lastSerial = serial;
    }
    if (source !== lastSource) {
      mouth.clear();
      blinks.clear();
      rhythm.clear();
      rate = new RateCounter();
    }
    lastSource = source;

    if (fresh) {
      try {
        last = engine.read(source, Date.now());
      } catch (err) {
        const reason = `reading failed: ${err instanceof Error ? err.message : String(err)}`;
        const house = unavailableHouseReading(reason, Date.now());
        useReader.getState().report({ status: "error", reason, house, latest: null });
        publish(house);
        stopped = true;
        return;
      }
      rate.tick(now);
      const face = last.faces[0];
      if (face && face.mouth.open !== null) mouth.push(last.t, face.mouth.open);
      blinks.update(last.t, face ? face.iris.closed : null);
      rhythm.update(last.t, partsFromReading(last));
      unposted = true;
      unshown = true;
    }

    hooks.draw?.(source, last, engine);

    if (last && (unposted || unshown)) {
      const fps = rate.rate(now);
      const shouldPublish = unposted && publishGate(now);
      const shouldPanel = unshown && panelGate(now);
      if (shouldPublish || shouldPanel) {
        const house = houseReading(last, {
          fps,
          mouthSeries: mouth.since(lastPublishedT),
          blinks: { perMinute: blinks.perMinute(), recent: blinks.recent() },
          rhythm: { parts: rhythm.parts(), events: rhythm.recent() },
        });
        if (source instanceof HTMLVideoElement && !frames) {
          house.reason = [house.reason, NO_FRAME_CALLBACK].filter(Boolean).join("; ");
        }
        if (shouldPublish) {
          publish(house);
          lastPublishedT = last.t;
          unposted = false;
        }
        if (shouldPanel) {
          useReader.getState().report({ status: "reading", reason: null, latest: last, house, fps });
          unshown = false;
        }
      }
    } else if (panelGate(now)) {
      useReader.getState().report({ fps: rate.rate(now) });
    }
    raf = requestAnimationFrame(tick);
  }

  return () => {
    stopped = true;
    frames?.stop();
    cancelAnimationFrame(raf);
  };
}
