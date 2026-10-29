/**
 * The MediaPipe files Lucent serves from its own origin (public/mediapipe).
 * Before the reader loads anything it checks each one is really there, so a
 * missing file comes back as a plain reason instead of a half-loaded reader.
 */

export const READER_BASE = "/mediapipe";

export const READER_FILES = {
  wasmLoader: "wasm/vision_wasm_internal.js",
  wasmBinary: "wasm/vision_wasm_internal.wasm",
  faceModel: "models/face_landmarker.task",
  handModel: "models/hand_landmarker.task",
  poseModel: "models/pose_landmarker_lite.task",
} as const;

export type ReaderFileKey = keyof typeof READER_FILES;

export type FileCheck = { available: true } | { available: false; reason: string };

type FetchLike = (url: string, init?: { method?: string }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
}>;

/**
 * HEAD each file under `base`. A file is missing when the server says so
 * (status not 2xx) or answers with an HTML page in its place (what a
 * single-page app's fallback route does for a path it does not have).
 */
export async function checkReaderFiles(
  base: string,
  keys: readonly ReaderFileKey[] = Object.keys(READER_FILES) as ReaderFileKey[],
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<FileCheck> {
  const missing: string[] = [];
  for (const key of keys) {
    const url = `${base.replace(/\/$/, "")}/${READER_FILES[key]}`;
    try {
      const res = await fetchImpl(url, { method: "HEAD" });
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok) missing.push(`${url} answered HTTP ${res.status}`);
      else if (type.includes("text/html")) missing.push(`${url} answered an HTML page, not the file`);
    } catch (err) {
      missing.push(`${url} could not be fetched: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (missing.length) return { available: false, reason: `reader files missing: ${missing.join("; ")}` };
  return { available: true };
}
