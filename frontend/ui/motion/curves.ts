// The CSS timing functions of the design, as worklets.

/** cubic-bezier(x1, y1, x2, y2) at x, the way a browser works it out. */
export function bezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  'worklet';
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  let s = x;
  for (let i = 0; i < 8; i++) {
    const e = ((ax * s + bx) * s + cx) * s - x;
    if (Math.abs(e) < 1e-5) break;
    const d = (3 * ax * s + 2 * bx) * s + cx;
    if (Math.abs(d) < 1e-6) break;
    s -= e / d;
  }
  if (s < 0 || s > 1 || Math.abs(((ax * s + bx) * s + cx) * s - x) > 1e-3) {
    let lo = 0, hi = 1;
    s = x;
    for (let i = 0; i < 24; i++) {
      const v = ((ax * s + bx) * s + cx) * s;
      if (Math.abs(v - x) < 1e-5) break;
      if (v < x) lo = s; else hi = s;
      s = (lo + hi) / 2;
    }
  }
  return ((ay * s + by) * s + cy) * s;
}

export function easeInOut(x: number): number { 'worklet'; return bezier(0.42, 0, 0.58, 1, x); }
export function easeIn(x: number): number { 'worklet'; return bezier(0.42, 0, 1, 1, x); }
export function easeOut(x: number): number { 'worklet'; return bezier(0, 0, 0.58, 1, x); }

export function clamp01(v: number): number { 'worklet'; return Math.min(1, Math.max(0, v)); }

/** 0 → 1 → 0 …: "ease-in-out infinite alternate". `half` is one way, in ms. */
export function swing(t: number, half: number, delay = 0): number {
  'worklet';
  const p = (((t - delay) / half) % 2 + 2) % 2;
  return easeInOut(p < 1 ? p : 2 - p);
}

/** 0 → 1, again and again. */
export function loop(t: number, ms: number, delay = 0): number {
  'worklet';
  return (((t - delay) / ms) % 1 + 1) % 1;
}

/** Keyframes with ease-in-out between each pair of stops. */
export function track(p: number, stops: number[], values: number[]): number {
  'worklet';
  if (p <= stops[0]) return values[0];
  for (let i = 1; i < stops.length; i++) {
    if (p <= stops[i]) {
      const w = stops[i] - stops[i - 1];
      const k = w > 0 ? easeInOut((p - stops[i - 1]) / w) : 1;
      return values[i - 1] + (values[i] - values[i - 1]) * k;
    }
  }
  return values[values.length - 1];
}

export function mix(a: number, b: number, k: number): number { 'worklet'; return a + (b - a) * k; }
