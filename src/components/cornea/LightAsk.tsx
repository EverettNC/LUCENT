import { useRef } from "react";
import { Camera, ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { onSightFileInput, startDeviceCamera, useLiveFeed } from "@/lib/cornea/live-feed";

export function LightAsk() {
  const live = useLiveFeed();
  const photoRef = useRef<HTMLInputElement>(null);
  const busy = live.status === "requesting";
  if (live.status === "live") return null;
  return (
    <div className="absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center gap-2 bg-bg/70 px-3 py-3">
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={onSightFileInput}
      />
      <p className="mr-auto min-w-0 text-xs text-muted">
        {live.error ?? "Optional — photo of what you see, or live camera."}
      </p>
      <Button size="sm" disabled={busy} onClick={() => photoRef.current?.click()}>
        <ImageIcon />
        Photo
      </Button>
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void startDeviceCamera()}>
        <Camera />
        {busy ? "Asking" : "Camera"}
      </Button>
    </div>
  );
}
