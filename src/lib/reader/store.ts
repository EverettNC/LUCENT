import { create } from "zustand";
import type { HouseReading, Reading } from "./reading.ts";

export type ReaderStatus = "off" | "loading" | "waiting" | "reading" | "unavailable" | "error";

interface ReaderState {
  /** The "Read" toggle. Off by default: nothing reads a face until someone asks. */
  on: boolean;
  status: ReaderStatus;
  reason: string | null;
  latest: Reading | null;
  house: HouseReading | null;
  fps: number;
  /** The cornea numbers the house record's eye fields need, kept current by LucentApp. */
  optics: { transmission: number; defocusD: number } | null;
  setOn: (on: boolean) => void;
  setOptics: (optics: { transmission: number; defocusD: number }) => void;
  report: (patch: Partial<Pick<ReaderState, "status" | "reason" | "latest" | "house" | "fps">>) => void;
}

export const useReader = create<ReaderState>((set) => ({
  on: false,
  status: "off",
  reason: null,
  latest: null,
  house: null,
  fps: 0,
  optics: null,
  setOn: (on) => set(on ? { on } : { on, status: "off", reason: null, latest: null, house: null, fps: 0 }),
  setOptics: (optics) => set({ optics }),
  report: (patch) => set(patch),
}));
