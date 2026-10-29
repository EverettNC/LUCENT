import { useEffect, useRef } from "react";
import { startReaderLoop } from "@/lib/reader/loop";
import { frameSize, type Edge, type ReaderEngine, type ReaderSource } from "@/lib/reader/engine";
import type { Reading } from "@/lib/reader/reading";
import { useReader } from "@/lib/reader/store";

/**
 * The RAW frame (before the cornea) with what the reader found drawn on it:
 * the face mesh, eyes, irises, lips, the gaze direction, the hand points and
 * the body's pose points the model rates visible.
 */
function useOverlay(canvasRef: React.RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue("--color-accent").trim() || "#c5d0d4";
    const fg = css.getPropertyValue("--color-fg").trim() || "#ececec";

    const draw = (source: ReaderSource | null, reading: Reading | null, engine: ReaderEngine | null) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(2, Math.floor(canvas.clientWidth * dpr));
      const ch = Math.max(2, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      ctx.fillStyle = "#09090b";
      ctx.fillRect(0, 0, cw, ch);
      if (!source) return;
      const { w, h } = frameSize(source);
      if (!w || !h) return;
      const scale = Math.min(cw / w, ch / h);
      const ox = (cw - w * scale) / 2;
      const oy = (ch - h * scale) / 2;
      try {
        ctx.drawImage(source, ox, oy, w * scale, h * scale);
      } catch {
        return; // frame not decodable this tick; the reader reports its own state
      }
      if (!reading || !engine) return;
      // Landmarks are normalized to the frame; place them on the frame as drawn.
      const sx = (x: number) => ox + x * w * scale;
      const sy = (y: number) => oy + y * h * scale;

      const lines = (pts: [number, number, number][], list: Edge[], color: string, width: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * dpr;
        ctx.beginPath();
        for (const [a, b] of list) {
          const p = pts[a];
          const q = pts[b];
          if (!p || !q) continue;
          ctx.moveTo(sx(p[0]), sy(p[1]));
          ctx.lineTo(sx(q[0]), sy(q[1]));
        }
        ctx.stroke();
      };

      const c = engine.connections;
      for (const face of reading.faces) {
        const pts = face.landmarks;
        lines(pts, c.tesselation, "rgba(236,236,236,0.18)", 0.5);
        lines(pts, c.faceOval, accent, 1);
        lines(pts, c.leftEye, accent, 1);
        lines(pts, c.rightEye, accent, 1);
        lines(pts, c.lips, fg, 1.2);
        lines(pts, c.leftIris, fg, 1.2);
        lines(pts, c.rightIris, fg, 1.2);
        // Gaze arrow from between the irises. The person's own right is the
        // image's left on a raw frame, so the horizontal score is flipped.
        const a = pts[468];
        const b = pts[473];
        if (a && b && face.gaze) {
          const x0 = (sx(a[0]) + sx(b[0])) / 2;
          const y0 = (sy(a[1]) + sy(b[1])) / 2;
          const len = 160 * dpr;
          const x1 = x0 - face.gaze.horizontal * len;
          const y1 = y0 - face.gaze.vertical * len;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2 * dpr;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(x1, y1, 3 * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (const body of reading.bodies) {
        // Only the points the pose model rates visible above 0.5 (PhotoTruth V9.3's rule).
        const shown = body.landmarks.map((p, i) => ((body.visibility[i] ?? 0) > 0.5 ? p : undefined));
        lines(shown as [number, number, number][], c.pose, "rgba(236,236,236,0.55)", 1.5);
      }
      for (const hand of reading.hands) {
        lines(hand.landmarks, c.hand, accent, 1.5);
        ctx.fillStyle = fg;
        for (const p of hand.landmarks) {
          ctx.beginPath();
          ctx.arc(sx(p[0]), sy(p[1]), 2.5 * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    return startReaderLoop({ draw });
  }, [canvasRef]);
}

const fmt = (v: number | null | undefined, places = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toFixed(places);

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-subtle">{k}</dt>
      <dd className="text-fg tabular">{v}</dd>
    </div>
  );
}

const GAZE_SHAPES = [
  "eyeLookUpLeft",
  "eyeLookUpRight",
  "eyeLookDownLeft",
  "eyeLookDownRight",
  "eyeLookInLeft",
  "eyeLookInRight",
  "eyeLookOutLeft",
  "eyeLookOutRight",
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "jawOpen",
  "mouthClose",
  "mouthFunnel",
  "mouthPucker",
];

function Numbers() {
  const status = useReader((s) => s.status);
  const reason = useReader((s) => s.reason);
  const latest = useReader((s) => s.latest);
  const house = useReader((s) => s.house);
  const fps = useReader((s) => s.fps);
  const face = latest?.faces[0];
  const hf = house?.face[0];
  return (
    <div className="max-h-full overflow-y-auto rounded-md bg-bg/85 p-3 font-mono text-[11px] leading-snug text-muted shadow-[var(--shadow-border)]">
      <dl className="space-y-0.5">
        <Row k="reader" v={status} />
        {reason ? <p className="text-fg">{reason}</p> : null}
        <Row k="fps read" v={String(fps)} />
        <Row k="ms / frame" v={fmt(latest?.ms, 1)} />
        <Row
          k="delegate f/h/p"
          v={`${latest?.face.delegate ?? "—"} / ${latest?.handsPart.delegate ?? "—"} / ${latest?.posePart.delegate ?? "—"}`}
        />
        <Row k="faces" v={latest ? String(latest.faces.length) : "—"} />
        <Row k="hands" v={latest ? latest.hands.map((h) => h.modelHandedness ?? "?").join(" ") || "0" : "—"} />
        <Row k="bodies" v={latest ? String(latest.bodies.length) : "—"} />
      </dl>
      {house && house.rhythm.parts.length ? (
        <dl className="mt-2 space-y-0.5 border-t border-border pt-2">
          <dt className="text-subtle">rhythm (peaks/s · steadiness)</dt>
          {house.rhythm.parts.map((p) => (
            <Row
              key={p.part}
              k={p.part}
              v={
                p.repeating
                  ? `${fmt(p.peaksPerSecond)}/s · ${fmt(p.steadiness)}`
                  : p.samples < 60
                    ? `${p.samples} samples`
                    : "no repeat"
              }
            />
          ))}
          {house.rhythm.events.slice(-3).map((e) => (
            <p key={`${e.part}-${e.start}`} className="text-fg">
              {e.part} {e.startLocal.weekday} {e.startLocal.time}
              {e.end === null ? " · now" : ` · ${(e.durationMs / 1000).toFixed(1)} s`}
            </p>
          ))}
        </dl>
      ) : null}
      {face ? (
        <dl className="mt-2 space-y-0.5 border-t border-border pt-2">
          <Row k="yaw / pitch / roll" v={`${fmt(face.pose?.yawDeg, 1)} / ${fmt(face.pose?.pitchDeg, 1)} / ${fmt(face.pose?.rollDeg, 1)}°`} />
          <Row k="gaze" v={face.gaze ? face.gaze.cell : "—"} />
          <Row k="gaze h / v" v={`${fmt(face.gaze?.horizontal)} / ${fmt(face.gaze?.vertical)}`} />
          <Row k="iris ratio" v={`${fmt(face.iris.irisRatio)} ${face.iris.horizontal ?? ""}`} />
          <Row
            k="eye opening L / R"
            v={`${fmt(face.iris.perEye.image_left.openness)} / ${fmt(face.iris.perEye.image_right.openness)}`}
          />
          <Row k="blinks / min" v={fmt(house?.blinks.perMinute, 1)} />
          <Row k="mouth open" v={fmt(face.mouth.open, 3)} />
          <Row k="mouth width" v={fmt(face.mouth.width, 3)} />
          <Row k="lip points" v={hf ? String(hf.lips.length) : "—"} />
          {GAZE_SHAPES.map((name) => (
            <Row key={name} k={name} v={fmt(face.blendshapes[name], 3)} />
          ))}
          <Row k="blendshapes" v={String(Object.keys(face.blendshapes).length)} />
        </dl>
      ) : null}
    </div>
  );
}

export function ReaderView() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useOverlay(canvasRef);
  return (
    <div className="pointer-events-none absolute inset-0 z-[8] flex gap-2 p-2">
      <div className="relative min-w-0 flex-1 overflow-hidden rounded-md bg-bg">
        <canvas ref={canvasRef} data-lucent-reader-overlay className="absolute inset-0 h-full w-full" />
        <span className="absolute top-2 left-2 font-mono text-xs tracking-wide text-fg/70">RAW · READ</span>
      </div>
      <div className="w-56 shrink-0 overflow-hidden">
        <Numbers />
      </div>
    </div>
  );
}
