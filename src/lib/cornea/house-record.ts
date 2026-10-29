/**
 * Lucent keeps the light of the house for MEMORY's fifth stream.
 * A stock world is not the house. Seeing means a live feed.
 *
 * The eye message keeps its first shape: { source, t, lucent } with the four
 * eye fields unchanged, so MEMORY reads it as before. When the reader is on
 * it posts messages of kind "reading": the same four eye fields, plus
 * `reading`, what the reader measured in the frame (geometry, movement and
 * rhythm, each stamped with local time; never a named feeling and never a
 * meaning).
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
  /** Present on reader messages only. The eye heartbeat carries no kind, as before. */
  kind?: "reading";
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
  return reading ? { source: "lucent", kind: "reading", t, lucent, reading } : { source: "lucent", t, lucent };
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
