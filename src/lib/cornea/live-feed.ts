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

interface Bag {
  videoEl: HTMLVideoElement | null;
  stream: MediaStream | null;
  objectUrl: string | null;
  stillEl: StillEl | null;
  status: LiveStatus;
  kind: LiveKind;
  error: string | null;
  facing: "environment" | "user";
  listeners: Set<Listener>;
  seeWin: Window | null;
  seeListening: boolean;
}

function bag(): Bag {
  const g = globalThis as typeof globalThis & { __lucentSight?: Bag };
  if (!g.__lucentSight) {
    g.__lucentSight = {
      videoEl: null,
      stream: null,
      objectUrl: null,
      stillEl: null,
      status: "idle",
      kind: null,
      error: null,
      facing: "environment",
      listeners: new Set(),
      seeWin: null,
      seeListening: false,
    };
  }
  return g.__lucentSight;
}

function emit() {
  bag().listeners.forEach((fn) => fn());
}

export function isEmbeddedFrame(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function liveStreamBlocked(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const policy =
      (document as Document & { permissionsPolicy?: { allowsFeature: (f: string) => boolean } }).permissionsPolicy ||
      (document as Document & { featurePolicy?: { allowsFeature: (f: string) => boolean } }).featurePolicy;
    if (policy && typeof policy.allowsFeature === "function") {
      return policy.allowsFeature("camera") === false;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function ensureVideo() {
  const b = bag();
  if (!b.videoEl) {
    b.videoEl = document.createElement("video");
    b.videoEl.muted = true;
    b.videoEl.autoplay = true;
    b.videoEl.playsInline = true;
    b.videoEl.setAttribute("playsinline", "");
    b.videoEl.setAttribute("webkit-playsinline", "");
    b.videoEl.setAttribute("muted", "");
  }
  return b.videoEl;
}

function closeSeeWin() {
  const b = bag();
  try {
    if (b.seeWin && !b.seeWin.closed) b.seeWin.close();
  } catch {
    /* ignore */
  }
  b.seeWin = null;
}

function clearMedia() {
  const b = bag();
  b.stream?.getTracks().forEach((t) => t.stop());
  b.stream = null;
  if (b.videoEl) {
    b.videoEl.pause();
    b.videoEl.srcObject = null;
    b.videoEl.removeAttribute("src");
    b.videoEl.load();
  }
  if (b.objectUrl) {
    URL.revokeObjectURL(b.objectUrl);
    b.objectUrl = null;
  }
  b.stillEl = null;
}

export function getLiveSnap(): LiveSnap {
  const b = bag();
  return {
    status: b.status,
    kind: b.kind,
    video: b.videoEl,
    still: b.stillEl,
    error: b.error,
    embedded: isEmbeddedFrame(),
  };
}

export function subscribeLive(fn: Listener) {
  const listeners = bag().listeners;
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
  const b = bag();
  if (b.stream && b.stream !== next) {
    b.stream.getTracks().forEach((t) => t.stop());
  }
  if (b.objectUrl) {
    URL.revokeObjectURL(b.objectUrl);
    b.objectUrl = null;
  }
  b.stillEl = null;
  b.stream = next;
  b.kind = nextKind;
  const video = ensureVideo();
  video.srcObject = next;
  try {
    await video.play();
  } catch {
    /* autoplay can wait */
  }
  await waitForVideo(video);
  next.getVideoTracks().forEach((track) => {
    track.addEventListener("ended", () => {
      if (bag().stream === next) stopLiveFeed();
    });
  });
  b.status = "live";
  b.error = null;
  emit();
}

function readPopupStream(win: Window): MediaStream | null {
  try {
    const video = win.document.querySelector("video");
    const src = video?.srcObject;
    if (src instanceof MediaStream && src.getVideoTracks().some((t) => t.readyState === "live")) {
      return src;
    }
  } catch {
    /* opener access not ready */
  }
  return null;
}

function listenForSeeWindow() {
  const b = bag();
  if (b.seeListening) return;
  b.seeListening = true;
  window.addEventListener("message", (event) => {
    if (event.source !== b.seeWin) return;
    const data = event.data as { channel?: string; type?: string } | null;
    if (!data || data.channel !== "lucent-see") return;
    if (data.type === "ready") {
      const win = b.seeWin;
      if (!win || win.closed) return;
      const stream = readPopupStream(win);
      if (stream) void attachStream(stream, "camera");
    }
    if (data.type === "closed" && b.kind === "camera") {
      stopLiveFeed();
    }
  });
}

async function stealFromPopup(win: Window): Promise<boolean> {
  const b = bag();
  listenForSeeWindow();
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (win.closed) {
      b.status = "idle";
      b.error = null;
      emit();
      return false;
    }
    const stream = readPopupStream(win);
    if (stream) {
      await attachStream(stream, "camera");
      return true;
    }
    await new Promise((r) => window.setTimeout(r, 120));
  }
  b.status = "denied";
  b.error = "Allow the camera in the sight window.";
  emit();
  return false;
}

async function startInPageCamera(): Promise<boolean> {
  const b = bag();
  if (!navigator.mediaDevices?.getUserMedia) {
    b.status = "missing";
    b.error = "This browser has no camera.";
    emit();
    return false;
  }
  try {
    let next: MediaStream;
    try {
      next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: b.facing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
    } catch {
      next = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }
    closeSeeWin();
    await attachStream(next, "camera");
    return true;
  } catch {
    return false;
  }
}

function openSeeWindow(): Window | null {
  const popup = window.open(
    "about:blank",
    "lucent-see",
    "popup=yes,width=360,height=280,menubar=no,toolbar=no,location=no,status=no",
  );
  if (!popup) return null;
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Lucent — live sight</title>
    <style>
      html,body{margin:0;height:100%;background:#09090b;color:#ececec;font:15px/1.4 "IBM Plex Sans","Segoe UI",system-ui,sans-serif}
      body{display:flex;flex-direction:column}
      video{flex:1;width:100%;object-fit:cover;background:#09090b}
      .bar{display:flex;align-items:center;gap:12px;padding:12px 14px}
      .bar p{margin:0;flex:1;font-size:12px;color:#8b9196}
      button{height:40px;padding:0 14px;border:0;border-radius:8px;background:#c5d0d4;color:#09090b;font:500 13px/1 "IBM Plex Sans",system-ui,sans-serif;cursor:pointer}
      button[hidden]{display:none}
    </style>
  </head>
  <body>
    <video id="eye" autoplay muted playsinline></video>
    <div class="bar">
      <p id="status">Opening the eye…</p>
      <button id="go" type="button" hidden>Start live sight</button>
    </div>
    <script>
      const video = document.getElementById("eye");
      const status = document.getElementById("status");
      const go = document.getElementById("go");
      let facing = "environment";
      let stream = null;
      function tell(type, extra) {
        if (!window.opener || window.opener.closed) return;
        window.opener.postMessage(Object.assign({ channel: "lucent-see", type: type }, extra || {}), "*");
      }
      async function openEye() {
        status.textContent = "Opening the eye…";
        go.hidden = true;
        try {
          let next;
          try {
            next = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
            });
          } catch (e1) {
            next = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
          }
          if (stream) stream.getTracks().forEach(function(t) { t.stop(); });
          stream = next;
          video.srcObject = next;
          await video.play().catch(function() {});
          status.textContent = "Live — leave this window open.";
          tell("ready");
        } catch (err) {
          status.textContent = "Allow the camera, then start live sight.";
          go.hidden = false;
          tell("denied");
        }
      }
      go.addEventListener("click", function() { void openEye(); });
      window.addEventListener("message", function(event) {
        if (event.source !== window.opener) return;
        if (!event.data || event.data.channel !== "lucent-see") return;
        if (event.data.type === "flip") {
          facing = event.data.facing === "user" ? "user" : "environment";
          void openEye();
        }
      });
      window.addEventListener("beforeunload", function() { tell("closed"); });
      void openEye();
    </script>
  </body>
</html>`;
  try {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
  } catch {
    try {
      const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      popup.location.replace(url);
    } catch {
      try {
        popup.close();
      } catch {
        /* ignore */
      }
      return null;
    }
  }
  return popup;
}

export async function startDeviceCamera(
  nextFacing: "environment" | "user" = bag().facing,
  opts: { silent?: boolean } = {},
) {
  const b = bag();
  b.facing = nextFacing ?? b.facing;
  b.status = "requesting";
  b.error = null;
  emit();

  const embedded = isEmbeddedFrame();
  const popup = !opts.silent && embedded ? (b.seeWin && !b.seeWin.closed ? b.seeWin : openSeeWindow()) : null;
  if (popup) b.seeWin = popup;

  const inPage = await startInPageCamera();
  if (inPage) {
    if (popup && !popup.closed) {
      try {
        popup.close();
      } catch {
        /* ignore */
      }
      b.seeWin = null;
    }
    return true;
  }

  if (popup) return stealFromPopup(popup);

  if (opts.silent) {
    b.status = "idle";
    b.error = null;
    emit();
    return false;
  }

  b.status = "denied";
  b.kind = null;
  b.error = embedded
    ? "Allow the camera window, then tap Live sight again."
    : "Allow the camera so silicon can see.";
  emit();
  return false;
}

export async function flipCamera() {
  const b = bag();
  const next = b.facing === "environment" ? "user" : "environment";
  b.facing = next;
  if (b.seeWin && !b.seeWin.closed) {
    try {
      b.seeWin.postMessage({ channel: "lucent-see", type: "flip", facing: next }, "*");
      return;
    } catch {
      /* reopen */
    }
  }
  await startDeviceCamera(next);
}

export async function startScreenFeed() {
  const b = bag();
  if (!navigator.mediaDevices?.getDisplayMedia) {
    b.status = "missing";
    b.kind = null;
    b.error = "This browser cannot share a screen.";
    emit();
    return;
  }
  b.status = "requesting";
  b.error = null;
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
  } catch {
    clearMedia();
    b.status = "idle";
    b.kind = null;
    b.error = null;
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
  const b = bag();
  const type = file.type || guessType(file.name);
  if (!type.startsWith("image/") && !type.startsWith("video/")) {
    b.status = "denied";
    b.kind = null;
    b.error = "That file is not a photo or video.";
    emit();
    return;
  }
  const buffer = await file.arrayBuffer();
  const stable = new File([buffer], file.name || "sight", { type, lastModified: file.lastModified });
  closeSeeWin();
  clearMedia();
  b.status = "requesting";
  b.kind = "file";
  b.error = null;
  emit();
  const url = URL.createObjectURL(stable);
  b.objectUrl = url;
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
    b.status = "live";
    emit();
    return;
  }
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("image-timeout")), 4000);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error("image"));
      };
      img.src = url;
    });
    b.stillEl = await rasterizeStill(img);
  } catch {
    b.status = "denied";
    b.kind = null;
    b.error = "Could not read that still.";
    emit();
    return;
  }
  b.status = "live";
  b.error = null;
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
  const b = bag();
  closeSeeWin();
  clearMedia();
  b.status = "idle";
  b.kind = null;
  b.error = null;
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
