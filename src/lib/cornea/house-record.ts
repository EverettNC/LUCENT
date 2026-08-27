/**
 * Lucent keeps the light of the house for MEMORY's fifth stream.
 * A stock world is not the house. Seeing means a live feed.
 */
export const HOUSE_CHANNEL = "christman.house.record";

export type LucentEye = {
  seeing: boolean;
  kind: "camera" | "screen" | "file" | "world" | null;
  transmission: number;
  focused: boolean;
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

export function postLucentHouse(eye: LucentEye): void {
  if (typeof BroadcastChannel === "undefined") return;
  const ch = new BroadcastChannel(HOUSE_CHANNEL);
  ch.postMessage({ source: "lucent", t: Date.now(), lucent: eye });
  ch.close();
}
