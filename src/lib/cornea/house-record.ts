/**
 * Lucent keeps the light of the house for MEMORY's fifth stream.
 * A stock world is not the house. Seeing means a live feed.
 *
 * The message keeps its first shape: { source, t, lucent } with the four eye
 * fields unchanged. When the reader is on, the same message also carries
 * `reading`: what the reader measured in the frame (geometry and movement
 * only, never a named feeling).
 */
import type { HouseReading } from "../reader/reading.ts";

export const HOUSE_CHANNEL = "christman.house.record";

export type LucentEye = {
  seeing: boolean;
  kind: "camera" | "screen" | "file" | "world" | null;
  transmission: number;
  focused: boolean;
};

export type LucentHouseMessage = {
  source: "lucent";
  t: number;
  lucent: LucentEye;
  reading?: HouseReading;
};

export function eyeFromLive(args: {
  status: string;
  kind: LucentEye["kind"];
  transmission: number;
  defocusD: number;
}): LucentEye {
  const seeing = args.status === "live";
  return {
    seeing,
    kind: seeing ? args.kind : null,
    transmission: args.transmission,
    focused: seeing && Math.abs(args.defocusD) < 0.5,
  };
}

export function houseMessage(eye: LucentEye, reading?: HouseReading, t: number = Date.now()): LucentHouseMessage {
  const lucent: LucentEye = {
    seeing: eye.seeing,
    kind: eye.kind,
    transmission: eye.transmission,
    focused: eye.focused,
  };
  return reading ? { source: "lucent", t, lucent, reading } : { source: "lucent", t, lucent };
}

/**
 * One message as one line of JSON, for a being that keeps the record on disk
 * as JSON Lines. JSON.stringify never puts a raw newline inside a line.
 */
export function houseLine(message: LucentHouseMessage): string {
  return JSON.stringify(message);
}

export function postLucentHouse(eye: LucentEye, reading?: HouseReading): void {
  if (typeof BroadcastChannel === "undefined") return;
  const ch = new BroadcastChannel(HOUSE_CHANNEL);
  ch.postMessage(houseMessage(eye, reading));
  ch.close();
}
