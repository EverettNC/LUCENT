/**
 * Lucent's reader engine: Google's MediaPipe face, hand and pose landmarkers,
 * loaded from Lucent's own origin and run in VIDEO mode on the raw frame.
 *
 * openReader() never pretends. If the runtime or a model is not there, the
 * part says available: false with the real reason, and no reading is made up
 * for it.
 */
import type { FaceLandmarker, HandLandmarker, NormalizedLandmark, PoseLandmarker } from "@mediapipe/tasks-vision";
import { checkReaderFiles, READER_BASE, READER_FILES } from "./assets.ts";
import { gazeFromBlendshapes, irisFromLandmarks, mouthFromLandmarks, poseFromMatrix } from "./geometry.ts";
import type { BodyReading, FaceReading, HandReading, Landmark, PartStatus, Reading } from "./reading.ts";

export type ReaderSource = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement;

export type Edge = [number, number];

export interface ReaderConnections {
  tesselation: Edge[];
  faceOval: Edge[];
  lips: Edge[];
  leftEye: Edge[];
  rightEye: Edge[];
  leftIris: Edge[];
  rightIris: Edge[];
  hand: Edge[];
  pose: Edge[];
}

export interface ReaderEngine {
  face: PartStatus;
  hands: PartStatus;
  pose: PartStatus;
  connections: ReaderConnections;
  read(source: ReaderSource, wallClockMs: number): Reading;
  close(): void;
}

export type OpenResult = { available: true; engine: ReaderEngine } | { available: false; reason: string };

const NOT_LOADED: PartStatus = { available: false, reason: null, delegate: null };

export function frameSize(src: ReaderSource): { w: number; h: number } {
  if (typeof HTMLVideoElement !== "undefined" && src instanceof HTMLVideoElement) {
    return { w: src.videoWidth, h: src.videoHeight };
  }
  if (typeof HTMLImageElement !== "undefined" && src instanceof HTMLImageElement) {
    return { w: src.naturalWidth, h: src.naturalHeight };
  }
  return { w: (src as HTMLCanvasElement).width, h: (src as HTMLCanvasElement).height };
}

const toLm = (p: NormalizedLandmark): Landmark => [p.x, p.y, p.z];
const edges = (list: { start: number; end: number }[] | undefined): Edge[] =>
  (list ?? []).map((c) => [c.start, c.end]);

/**
 * Load the reader. GPU first; if the GPU delegate will not start, the CPU
 * delegate, and the reading says which one ran.
 */
export async function openReader(base: string = READER_BASE): Promise<OpenResult> {
  const runtime = await checkReaderFiles(base, ["wasmLoader", "wasmBinary"]);
  if (!runtime.available) return { available: false, reason: runtime.reason };
  const faceFile = await checkReaderFiles(base, ["faceModel"]);
  const handFile = await checkReaderFiles(base, ["handModel"]);
  const poseFile = await checkReaderFiles(base, ["poseModel"]);
  if (!faceFile.available && !handFile.available && !poseFile.available) {
    return { available: false, reason: [faceFile.reason, handFile.reason, poseFile.reason].join("; ") };
  }

  let vision: typeof import("@mediapipe/tasks-vision");
  try {
    vision = await import("@mediapipe/tasks-vision");
  } catch (err) {
    return { available: false, reason: `MediaPipe module did not load: ${message(err)}` };
  }
  let fileset: Awaited<ReturnType<typeof vision.FilesetResolver.forVisionTasks>>;
  try {
    fileset = await vision.FilesetResolver.forVisionTasks(`${base}/wasm`);
  } catch (err) {
    return { available: false, reason: `MediaPipe runtime did not start: ${message(err)}` };
  }

  async function withDelegate<T>(make: (d: "GPU" | "CPU") => Promise<T>) {
    const errors: string[] = [];
    for (const d of ["GPU", "CPU"] as const) {
      try {
        return { task: await make(d), status: { available: true, reason: null, delegate: d } as PartStatus };
      } catch (err) {
        errors.push(`${d}: ${message(err)}`);
      }
    }
    return { task: null, status: { available: false, reason: errors.join("; "), delegate: null } as PartStatus };
  }

  let face: FaceLandmarker | null = null;
  let faceStatus: PartStatus = NOT_LOADED;
  if (faceFile.available) {
    const made = await withDelegate((delegate) =>
      vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${base}/${READER_FILES.faceModel}`, delegate },
        runningMode: "VIDEO",
        numFaces: 2,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      }),
    );
    face = made.task;
    faceStatus = made.status;
  } else {
    faceStatus = { available: false, reason: faceFile.reason, delegate: null };
  }

  let hands: HandLandmarker | null = null;
  let handStatus: PartStatus = NOT_LOADED;
  if (handFile.available) {
    const made = await withDelegate((delegate) =>
      vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${base}/${READER_FILES.handModel}`, delegate },
        runningMode: "VIDEO",
        numHands: 2,
      }),
    );
    hands = made.task;
    handStatus = made.status;
  } else {
    handStatus = { available: false, reason: handFile.reason, delegate: null };
  }

  let pose: PoseLandmarker | null = null;
  let poseStatus: PartStatus = NOT_LOADED;
  if (poseFile.available) {
    const made = await withDelegate((delegate) =>
      vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${base}/${READER_FILES.poseModel}`, delegate },
        runningMode: "VIDEO",
        numPoses: 1,
      }),
    );
    pose = made.task;
    poseStatus = made.status;
  } else {
    poseStatus = { available: false, reason: poseFile.reason, delegate: null };
  }

  if (!face && !hands && !pose) {
    return {
      available: false,
      reason: [faceStatus.reason, handStatus.reason, poseStatus.reason].filter(Boolean).join("; "),
    };
  }

  const F = vision.FaceLandmarker;
  const connections: ReaderConnections = {
    tesselation: edges(F.FACE_LANDMARKS_TESSELATION),
    faceOval: edges(F.FACE_LANDMARKS_FACE_OVAL),
    lips: edges(F.FACE_LANDMARKS_LIPS),
    leftEye: edges(F.FACE_LANDMARKS_LEFT_EYE),
    rightEye: edges(F.FACE_LANDMARKS_RIGHT_EYE),
    leftIris: edges(F.FACE_LANDMARKS_LEFT_IRIS),
    rightIris: edges(F.FACE_LANDMARKS_RIGHT_IRIS),
    hand: edges(vision.HandLandmarker.HAND_CONNECTIONS),
    pose: edges(vision.PoseLandmarker.POSE_CONNECTIONS),
  };

  // MediaPipe's VIDEO mode needs strictly increasing timestamps per task.
  let lastTs = 0;

  const engine: ReaderEngine = {
    face: faceStatus,
    hands: handStatus,
    pose: poseStatus,
    connections,
    read(source, wallClockMs) {
      const { w, h } = frameSize(source);
      let ts = performance.now();
      if (ts <= lastTs) ts = lastTs + 0.001;
      lastTs = ts;
      const t0 = performance.now();
      const fr = face ? face.detectForVideo(source, ts) : null;
      const hr = hands ? hands.detectForVideo(source, ts) : null;
      const pr = pose ? pose.detectForVideo(source, ts) : null;
      const ms = performance.now() - t0;

      const faces: FaceReading[] = (fr?.faceLandmarks ?? []).map((pts, i) => {
        const blendshapes: Record<string, number> = {};
        for (const c of fr?.faceBlendshapes?.[i]?.categories ?? []) blendshapes[c.categoryName] = c.score;
        const matrix = fr?.facialTransformationMatrixes?.[i]?.data;
        const posed = matrix ? poseFromMatrix(matrix) : null;
        const mouth = mouthFromLandmarks(pts, w, h);
        return {
          landmarks: pts.map(toLm),
          pose: posed ? posed.pose : null,
          matrixLayout: posed ? posed.layout : null,
          blendshapes,
          gaze: Object.keys(blendshapes).length ? gazeFromBlendshapes(blendshapes) : null,
          iris: irisFromLandmarks(pts, w, h),
          mouth: { ...mouth, jawOpen: Number.isFinite(blendshapes.jawOpen) ? blendshapes.jawOpen : null },
        };
      });
      const handList: HandReading[] = (hr?.landmarks ?? []).map((pts, i) => {
        const side = hr?.handedness?.[i]?.[0];
        return {
          modelHandedness: side ? side.categoryName : null,
          handednessScore: side ? side.score : null,
          landmarks: pts.map(toLm),
        };
      });
      const bodies: BodyReading[] = (pr?.landmarks ?? []).map((pts) => ({
        landmarks: pts.map(toLm),
        visibility: pts.map((p) => (Number.isFinite(p.visibility) ? p.visibility : 0)),
      }));
      return {
        t: wallClockMs,
        frameW: w,
        frameH: h,
        faces,
        hands: handList,
        bodies,
        ms,
        face: faceStatus,
        handsPart: handStatus,
        posePart: poseStatus,
      };
    },
    close() {
      face?.close();
      hands?.close();
      pose?.close();
    },
  };
  return { available: true, engine };
}

function message(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}
