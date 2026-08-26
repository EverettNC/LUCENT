import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { focusSeeWindow, liveSourceReady, startDeviceCamera, useLiveFeed } from "@/lib/cornea/live-feed";

export function LightAsk() {
  const live = useLiveFeed();
  const busy = live.status === "requesting";
  if (liveSourceReady(live)) return null;
  if (live.eyeOpen) {
    return (
      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center gap-2 bg-bg/70 px-3 py-3">
        <p className="mr-auto min-w-0 text-xs text-muted">
          This preview cannot hold a camera. Silicon is seeing in the eye window.
        </p>
        <Button size="sm" onClick={() => focusSeeWindow()}>
          <Camera />
          Show eye
        </Button>
      </div>
    );
  }
  return (
    <div className="absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center gap-2 bg-bg/70 px-3 py-3">
      <p className="mr-auto min-w-0 text-xs text-muted">
        {live.error ||
          (live.embedded
            ? "This preview cannot hold a camera. Live sight opens as its own eye."
            : "Live camera through the cornea.")}
      </p>
      <Button size="sm" disabled={busy} onClick={() => void startDeviceCamera()}>
        <Camera />
        {busy ? "Opening eye" : "Live sight"}
      </Button>
    </div>
  );
}
