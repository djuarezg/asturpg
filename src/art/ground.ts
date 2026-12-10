import { C } from '../engine/palette';
import { hash, mulberry32, valueNoise } from '../engine/rng';
import { VoxelModel } from '../engine/voxel';

/** Ground tiles: 32×32 px, one slice, seamless. */
export const TILE = 32;

function flat(fn: (x: number, y: number) => number, size = TILE): VoxelModel {
  const m = new VoxelModel(size, size, 1);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) m.set(x, y, 0, fn(x, y));
  return m;
}

const ramp = (r: number[], t: number) => r[Math.max(0, Math.min(r.length - 1, Math.floor(t * r.length)))];

export function grassTile(seed: number, lush = false): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 16, TILE, 11) * 0.55 + valueNoise(x, y, 4, TILE, seed) * 0.3 + hash(x, y, seed) * 0.15;
    if (hash(x, y, seed, 7) > (lush ? 0.99 : 0.9993)) return [C.FL_Y, C.FL_W, C.FL_P, C.FL_B][Math.floor(hash(x, y, seed, 8) * 4)];
    // short grass strokes: a lighter pixel above a darker one
    if (hash(x, y, seed, 9) > 0.93) return C.G4;
    if (hash(x, y - 1, seed, 9) > 0.93) return C.G1;
    return ramp(lush ? [C.G1, C.G2, C.G3, C.G3, C.G4] : [C.G1, C.G2, C.G2, C.G3], n);
  });
}

export function forestTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 8, TILE, 13) * 0.6 + hash(x, y, seed) * 0.4;
    if (hash(x, y, seed, 3) > 0.97) return C.A1; // fallen leaves
    if (hash(x, y, seed, 4) > 0.975) return C.D2;
    return ramp([C.L0, C.G0, C.G1, C.G1, C.G2], n);
  });
}

export function sandTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const ripple = Math.sin((y + valueNoise(x, y, 16, TILE, 21) * 8) * 0.8) > 0.75;
    const n = valueNoise(x, y, 8, TILE, 22) * 0.5 + hash(x, y, seed) * 0.5;
    if (hash(x, y, seed, 5) > 0.995) return C.FL_W; // shell
    if (ripple) return C.S1;
    return ramp([C.S1, C.S2, C.S2, C.S3], n);
  });
}

export function dirtTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 8, TILE, 31) * 0.6 + hash(x, y, seed) * 0.4;
    if (hash(x, y, seed, 3) > 0.98) return C.K3;
    if (hash(x, y, seed, 4) > 0.985) return C.G2;
    return ramp([C.D0, C.D1, C.D1, C.D2, C.D3], n);
  });
}

export function rockTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 8, TILE, 41) * 0.7 + hash(x, y, seed) * 0.3;
    const crack = Math.abs(valueNoise(x, y, 16, TILE, 42) - 0.5) < 0.03;
    if (crack) return C.K0;
    return ramp([C.K1, C.K2, C.T1, C.K3], n);
  });
}

export function waterTile(seed: number, deep = false): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 16, TILE, 51) * 0.7 + valueNoise(x, y, 4, TILE, seed) * 0.3;
    const wave = valueNoise(x, y * 3, 16, TILE * 3, seed);
    if (wave > 0.8 && hash(x, y, seed) > 0.35) return deep ? C.WA2 : C.WA3;
    return deep ? ramp([C.WA0, C.WA0, C.WA1], n) : ramp([C.WA0, C.WA1, C.WA1, C.WA2], n);
  });
}

/** Cobblestones in courses of irregular rounded stones. */
export function cobbleTile(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const m = new VoxelModel(TILE, TILE, 1);
  const course = 8;
  for (let row = 0; row < TILE / course; row++) {
    const widths: number[] = [];
    let left = TILE;
    while (left > 0) {
      let w = 5 + Math.floor(rnd() * 5);
      if (left - w < 5) w = left;
      widths.push(w);
      left -= w;
    }
    const shift = Math.floor(rnd() * TILE);
    let x0 = 0;
    for (const w of widths) {
      const tone = rnd();
      const base = tone < 0.25 ? C.T1 : tone < 0.7 ? C.K2 : C.K3;
      const hi = base === C.K3 ? C.K4 : base === C.T1 ? C.T2 : C.K3;
      for (let dy = 0; dy < course; dy++)
        for (let dx = 0; dx < w; dx++) {
          const x = (x0 + dx + shift) % TILE;
          const y = row * course + dy;
          const mortar = dy === course - 1 || dx === w - 1;
          const corner = (dy === 0 || dy === course - 2) && (dx === 0 || dx === w - 2);
          let c = base;
          if (mortar || corner) c = C.K1;
          else if (dy === 0 || dx === 0) c = hi;
          else if (dy === course - 2) c = C.K1 === base ? C.K0 : (base === C.K3 ? C.K2 : C.K1);
          m.set(x, y, 0, c);
        }
      x0 += w;
    }
  }
  return m;
}

/** Large dressed flagstones for plazas, with a darker joint grid. */
export function plazaTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const bx = Math.floor(x / 16);
    const by = Math.floor(y / 16);
    const lx = x % 16;
    const ly = y % 16;
    if (lx === 15 || ly === 15) return C.T0;
    const tone = hash(bx, by, seed);
    const base = tone < 0.33 ? C.T2 : tone < 0.66 ? C.T3 : C.K3;
    if (lx === 0 || ly === 0) return base === C.T2 ? C.T3 : C.K4;
    if (hash(x, y, seed) > 0.93) return C.T1;
    return base;
  });
}

/** Wooden pier planks. */
export function pierTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const plank = Math.floor(x / 6);
    if (x % 6 === 5) return C.W0;
    if ((y + plank * 7) % 32 === 0) return C.W0;
    if ((y + plank * 13) % 16 === 3 && x % 6 === 2) return C.M1; // nail
    const n = hash(plank, Math.floor(y / 4), seed);
    return n < 0.3 ? C.W1 : n < 0.8 ? C.W2 : C.W3;
  });
}

/**
 * Edge decals, drawn just above the ground on a tile's neighbour: ragged grass
 * spilling over paths, and surf foam where water meets land. Canonical side is +y.
 */
export function grassEdge(seed: number): VoxelModel {
  const m = new VoxelModel(TILE, 8, 1);
  for (let x = 0; x < TILE; x++) {
    const len = 1 + Math.floor(valueNoise(x, 0, 4, TILE, seed) * 5 + hash(x, seed) * 2);
    for (let y = 0; y < len; y++) m.set(x, y, 0, y === len - 1 ? C.G1 : hash(x, y, seed) > 0.5 ? C.G2 : C.G3);
  }
  return m;
}

export function foamEdge(seed: number): VoxelModel {
  const m = new VoxelModel(TILE, 10, 1);
  for (let x = 0; x < TILE; x++) {
    const len = 2 + Math.floor(valueNoise(x, 0, 8, TILE, seed) * 6);
    for (let y = 0; y < len; y++) {
      const c = y < len - 2 ? C.FOAM : hash(x, y, seed) > 0.5 ? C.WA3 : -1;
      if (c >= 0) m.set(x, y, 0, c);
    }
  }
  return m;
}

/** Small decor scattered on grass. */
export function grassTuft(seed: number): VoxelModel {
  const m = new VoxelModel(9, 9, 6);
  const rnd = mulberry32(seed);
  for (let i = 0; i < 7; i++) {
    const x = 2 + Math.floor(rnd() * 5);
    const y = 2 + Math.floor(rnd() * 5);
    const h = 2 + Math.floor(rnd() * 4);
    for (let z = 0; z < h; z++) m.set(x + (z > 2 ? Math.round(rnd() * 2 - 1) : 0), y, z, z === h - 1 ? C.G4 : z > 1 ? C.G3 : C.G2);
  }
  return m;
}

export function flowerPatch(seed: number, color: number): VoxelModel {
  const m = new VoxelModel(10, 10, 5);
  const rnd = mulberry32(seed);
  for (let i = 0; i < 5; i++) {
    const x = 2 + Math.floor(rnd() * 6);
    const y = 2 + Math.floor(rnd() * 6);
    const h = 2 + Math.floor(rnd() * 2);
    for (let z = 0; z < h; z++) m.set(x, y, z, C.G2);
    m.set(x, y, h, color);
    m.set(x + 1, y, h - 1, C.G3);
  }
  return m;
}

export function pebbles(seed: number): VoxelModel {
  const m = new VoxelModel(10, 10, 2);
  const rnd = mulberry32(seed);
  for (let i = 0; i < 4; i++) {
    const x = 1 + Math.floor(rnd() * 7);
    const y = 1 + Math.floor(rnd() * 7);
    m.set(x, y, 0, C.K2);
    m.set(x + 1, y, 0, C.K2);
    m.set(x, y, 1, C.K3);
  }
  return m;
}
