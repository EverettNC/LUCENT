/**
 * Time-keeping for the reader: a throttle, a sample series kept over a
 * window, a blink-event log and a frame-rate counter. Pure; every function
 * takes the time it should use, so tests run it on a real clock of their own.
 */

/** Returns true at most once per intervalMs. The first call is always true. */
export function createThrottle(intervalMs: number) {
  let last = -Infinity;
  return (now: number): boolean => {
    if (now - last >= intervalMs) {
      last = now;
      return true;
    }
    return false;
  };
}

export type Sample = [t: number, value: number];

/** Time-stamped samples kept for windowMs, oldest dropped first. */
export class SampleSeries {
  private samples: Sample[] = [];
  readonly windowMs: number;
  constructor(windowMs: number) {
    this.windowMs = windowMs;
  }

  push(t: number, value: number) {
    this.samples.push([t, value]);
    const cutoff = t - this.windowMs;
    let drop = 0;
    while (drop < this.samples.length && this.samples[drop][0] < cutoff) drop++;
    if (drop) this.samples.splice(0, drop);
  }

  /** Samples with t strictly after `after`. */
  since(after: number): Sample[] {
    return this.samples.filter(([t]) => t > after);
  }

  get length() {
    return this.samples.length;
  }

  clear() {
    this.samples = [];
  }
}

export interface BlinkEvent {
  start: number;
  end: number;
  durationMs: number;
}

/**
 * Closed-to-open edges of the eyes, from a per-frame "closed" reading
 * (AlphaVox's eye-opening rule). Keeps the events of the last windowMs and
 * the rate over that window, the "blink_rate" feature AlphaVox's eye
 * sequence model was built to take.
 */
export class BlinkLog {
  private closedSince: number | null = null;
  private events: BlinkEvent[] = [];
  readonly windowMs: number;
  constructor(windowMs = 60_000) {
    this.windowMs = windowMs;
  }

  update(t: number, closed: boolean | null): BlinkEvent | null {
    let ended: BlinkEvent | null = null;
    if (closed === true && this.closedSince === null) this.closedSince = t;
    if (closed === false && this.closedSince !== null) {
      ended = { start: this.closedSince, end: t, durationMs: t - this.closedSince };
      this.events.push(ended);
      this.closedSince = null;
    }
    if (closed === null) this.closedSince = null;
    const cutoff = t - this.windowMs;
    this.events = this.events.filter((e) => e.end >= cutoff);
    return ended;
  }

  recent(n = 10): BlinkEvent[] {
    return this.events.slice(-n);
  }

  /** Blinks per minute over the window, from the events counted in it. */
  perMinute(): number {
    return (this.events.length * 60_000) / this.windowMs;
  }

  clear() {
    this.closedSince = null;
    this.events = [];
  }
}

/** Frames actually read in the last second. */
export class RateCounter {
  private stamps: number[] = [];
  tick(t: number) {
    this.stamps.push(t);
    this.trim(t);
  }
  rate(t: number): number {
    this.trim(t);
    return this.stamps.length;
  }
  private trim(t: number) {
    const cutoff = t - 1000;
    while (this.stamps.length && this.stamps[0] <= cutoff) this.stamps.shift();
  }
}
