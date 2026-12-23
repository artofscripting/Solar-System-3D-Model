// Simulation time: a date that runs at a chosen multiple of real time, in either direction.

import { jdFromMs } from "./astro.js";

// Seconds of simulated time per real second.
export const RATES = [
  { v: 1, label: "Real time" },
  { v: 60, label: "1 min / s" },
  { v: 600, label: "10 min / s" },
  { v: 3600, label: "1 hour / s" },
  { v: 21600, label: "6 hours / s" },
  { v: 86400, label: "1 day / s" },
  { v: 604800, label: "1 week / s" },
  { v: 2629800, label: "1 month / s" },
  { v: 31557600, label: "1 year / s" },
  { v: 315576000, label: "10 years / s" },
];

// The planetary elements are fitted for 1800-2050 and degrade gracefully outside it; beyond
// these limits they stop meaning much.
const MIN_MS = Date.UTC(1000, 0, 1), MAX_MS = Date.UTC(3000, 0, 1);

export class Clock {
  constructor() {
    this.ms = Date.now();
    this.rateIndex = 1;
    this.direction = 1;
    this.paused = false;
    this.live = true; // still tracking the real present (until the user changes anything)
  }
  get rate() { return RATES[this.rateIndex].v * this.direction; }
  get rateLabel() {
    const r = RATES[this.rateIndex];
    return this.direction < 0 ? `−${r.label}` : r.label;
  }
  get jd() { return jdFromMs(this.ms); }
  get date() { return new Date(this.ms); }

  /** Advance by `dt` real seconds; returns simulated days elapsed (signed). */
  advance(dt) {
    if (this.paused) return 0;
    const before = this.ms;
    this.ms = Math.min(MAX_MS, Math.max(MIN_MS, this.ms + dt * 1000 * this.rate));
    return (this.ms - before) / 86400000;
  }
  setRateIndex(i) { this.rateIndex = Math.max(0, Math.min(RATES.length - 1, i)); }
  faster() { this.setRateIndex(this.rateIndex + 1); }
  slower() { this.setRateIndex(this.rateIndex - 1); }
  reverse() { this.direction *= -1; }
  now() { this.ms = Date.now(); this.direction = 1; this.rateIndex = 0; this.paused = false; }
  setDate(d) { const t = +d; if (Number.isFinite(t)) this.ms = Math.min(MAX_MS, Math.max(MIN_MS, t)); }
  /** True if the date is outside the range the orbital model was fitted for. */
  get outOfRange() { const y = this.date.getUTCFullYear(); return y < 1800 || y > 2050; }
}
