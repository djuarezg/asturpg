/** Small deterministic PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stateless integer hash of up to 4 ints to a float in [0, 1). */
export function hash(x: number, y = 0, z = 0, w = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = h ^ Math.imul(z | 0, 2147483647) ^ Math.imul(w | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Tileable 2D value noise. `cell` is the feature size in pixels and `period`
 * the repeat length (must be a multiple of `cell`), so ground tiles stay seamless.
 */
export function valueNoise(x: number, y: number, cell: number, period: number, seed: number): number {
  const n = period / cell;
  const gx = x / cell;
  const gy = y / cell;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const m = (v: number) => ((v % n) + n) % n;
  const a = hash(m(x0), m(y0), seed);
  const b = hash(m(x0 + 1), m(y0), seed);
  const c = hash(m(x0), m(y0 + 1), seed);
  const d = hash(m(x0 + 1), m(y0 + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** 4×4 ordered-dither threshold in [0, 1): the regular pattern pixel artists dither with. */
export function bayer(x: number, y: number): number {
  return (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

/**
 * Picks a colour from a ramp for a light value t in [0, 1], with a narrow ordered-dither
 * transition between neighbouring colours instead of noise.
 */
export function dithered(ramp: number[], t: number, x: number, y: number, width = 0.35): number {
  const f = Math.max(0, Math.min(ramp.length - 1e-6, t * ramp.length));
  const i = Math.floor(f);
  const frac = f - i;
  // dither only in a band around the boundary to the next colour
  const edge = 1 - width;
  if (frac > edge && i + 1 < ramp.length && (frac - edge) / width > bayer(x, y)) return ramp[i + 1];
  return ramp[i];
}
