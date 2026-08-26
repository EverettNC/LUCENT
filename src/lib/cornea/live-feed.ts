import { useEffect, useState } from "react";

export type LiveStatus = "idle" | "requesting" | "live" | "denied" | "missing";
export type LiveKind = "camera" | "screen" | "file" | null;
export type StillEl = HTMLImageElement | HTMLCanvasElement;

export interface LiveSnap {
  status: LiveStatus;
  kind: LiveKind;
  video: HTMLVideoElement | null;
  still: StillEl | null;
  error: string | null;
  embedded: boolean;
}

type Listener = () => void;

const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((fn) => fn());
}

let videoEl: HTMLVideoElement | null = null;
let stream: MediaStream | null = null;
let objectUrl: string | null = null;
let stillEl: StillEl | null = null;
let status: LiveStatus = "idle";
let kind: LiveKind = null;
let error: string | null = null;
let facing: "environment" | "user" = "environment";

export function isEmbeddedFrame(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function ensureVideo() {
  if (!videoEl) {
    videoEl = document.createElement("video");
    videoEl.muted = true;
    videoEl.autoplay = true;
    videoEl.playsInline = true;
    videoEl.setAttribute("playsinline", "");
    videoEl.setAttribute("webkit-playsinline", "");
    videoEl.setAttribute("muted", "");
  }
  return videoEl;
}

function clearMedia() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (videoEl) {
    videoEl.pause();
    videoEl.srcObject = null;
    videoEl.removeAttribute("src");
    videoEl.load();
  }
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
  stillEl = null;
}

function messageFor(err: unknown): { status: LiveStatus; text: string } {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return { status: "missing", text: "No camera on this device. Take a photo of what you see instead." };
  }
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return {
      status: "denied",
      text: "This window cannot keep a live camera. Take a photo of the room in front of you — silicon will look at that.",
    };
  }
  if (name === "NotSupportedError" || name === "TypeError") {
    return {
      status: "denied",
      text: "Live camera is blocked in this preview. Take a photo of what you see.",
    };
  }
  return {
    status: "denied",
    text: "Could not open a live camera. Take a photo of what you see instead.",
  };
}

export function getLiveSnap(): LiveSnap {
  return {
    status,
    kind,
    video: videoEl,
    still: stillEl,
    error,
    embedded: isEmbeddedFrame(),
  };
}

export function subscribeLive(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useLiveFeed(): LiveSnap {
  const [snap, setSnap] = useState(getLiveSnap);
  useEffect(() => subscribeLive(() => setSnap(getLiveSnap())), []);
  return snap;
}

function waitForVideo(video: HTMLVideoElement) {
  if (video.readyState >= 2 && video.videoWidth > 0) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("loadeddata", done);
      video.removeEventListener("playing", done);
      resolve();
    };
    video.addEventListener("loadeddata", done);
    video.addEventListener("playing", done);
    window.setTimeout(done, 1800);
  });
}

async function attachStream(next: MediaStream, nextKind: LiveKind) {
  clearMedia();
  stream = next;
  kind = nextKind;
  const video = ensureVideo();
  video.srcObject = next;
  try {
    await video.play();
  } catch {
    /* autoplay can wait for a later frame */
  }
  await waitForVideo(video);
  status = "live";
  error = null;
  emit();
}

export async function startDeviceCamera(nextFacing: "environment" | "user" = facing) {
  if (!navigator.mediaDevices?.getUserMedia) {
    status = "missing";
    kind = null;
    error = "This browser has no camera API. Take a photo of what you see.";
    emit();
    return;
  }
  facing = nextFacing;
  status = "requesting";
  error = null;
  emit();
  try {
    let next: MediaStream;
    try {
      next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
    } catch {
      next = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }
    await attachStream(next, "camera");
  } catch (err) {
    clearMedia();
    const mapped = messageFor(err);
    status = mapped.status;
    kind = null;
    error = mapped.text;
    emit();
  }
}

export async function flipCamera() {
  await startDeviceCamera(facing === "environment" ? "user" : "environment");
}

export async function startScreenFeed() {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    status = "missing";
    kind = null;
    error = "This browser cannot share a screen. Take a photo of what you see.";
    emit();
    return;
  }
  status = "requesting";
  error = null;
  emit();
  try {
    const next = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
    next.getVideoTracks().forEach((track) => {
      track.addEventListener("ended", () => stopLiveFeed());
    });
    await attachStream(next, "screen");
  } catch (err) {
    clearMedia();
    const mapped = messageFor(err);
    status = mapped.status;
    kind = null;
    error = mapped.text;
    emit();
  }
}

async function rasterizeStill(img: HTMLImageElement, maxEdge = 1920): Promise<HTMLCanvasElement> {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const scale = Math.min(1, maxEdge / Math.max(w, h, 1));
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(w * scale));
  c.height = Math.max(2, Math.round(h * scale));
  const ctx = c.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function guessType(name: string) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".mp4") || lower.endsWith(".webm") || lower.endsWith(".mov")) return "video/mp4";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".heic") || lower.endsWith(".heif")) {
    return "image/jpeg";
  }
  return "image/jpeg";
}

export async function attachLocalFile(file: File) {
  const type = file.type || guessType(file.name);
  if (!type.startsWith("image/") && !type.startsWith("video/")) {
    status = "denied";
    kind = null;
    error = "That file is not a photo or video.";
    emit();
    return;
  }
  const stable = new File([file], file.name || "sight", { type, lastModified: file.lastModified });
  clearMedia();
  status = "requesting";
  kind = "file";
  error = null;
  emit();
  const url = URL.createObjectURL(stable);
  objectUrl = url;
  if (type.startsWith("video/")) {
    const video = ensureVideo();
    video.srcObject = null;
    video.src = url;
    try {
      await video.play();
    } catch {
      /* wait */
    }
    await waitForVideo(video);
    status = "live";
    emit();
    return;
  }
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("image"));
      img.src = url;
    });
    stillEl = await rasterizeStill(img);
  } catch {
    status = "denied";
    kind = null;
    error = "Could not read that photo. Try another still of what you see.";
    emit();
    return;
  }
  status = "live";
  error = null;
  emit();
}

export function onSightFileInput(event: { currentTarget: HTMLInputElement }) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  void attachLocalFile(file).finally(() => {
    input.value = "";
  });
}

export async function attachDroppedFiles(files: FileList | File[] | null | undefined) {
  if (!files || files.length === 0) return;
  const list = Array.from(files);
  const file = list.find((f) => f.type.startsWith("image/") || f.type.startsWith("video/")) ?? list[0];
  if (file) await attachLocalFile(file);
}

export async function attachClipboardData(data: DataTransfer | null | undefined) {
  if (!data) return false;
  const items = Array.from(data.items ?? []);
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) {
        await attachLocalFile(file);
        return true;
      }
    }
  }
  const files = data.files ? Array.from(data.files) : [];
  const image = files.find((f) => f.type.startsWith("image/"));
  if (image) {
    await attachLocalFile(image);
    return true;
  }
  return false;
}

export function stopLiveFeed() {
  clearMedia();
  status = "idle";
  kind = null;
  error = null;
  emit();
}

export function liveSourceReady(snap: LiveSnap): HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | null {
  if (snap.still) {
    if (snap.still instanceof HTMLCanvasElement && snap.still.width > 0) return snap.still;
    if (snap.still instanceof HTMLImageElement && snap.still.complete && snap.still.naturalWidth > 0) {
      return snap.still;
    }
  }
  if (
    snap.status === "live" &&
    snap.video &&
    snap.video.readyState >= 2 &&
    snap.video.videoWidth > 0
  ) {
    return snap.video;
  }
  return null;
}
