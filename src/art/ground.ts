import { C } from '../engine/palette';
import { dithered, hash, mulberry32, valueNoise } from '../engine/rng';
import { VoxelModel } from '../engine/voxel';

/** Ground tiles: 32×32 px, one slice, seamless. */
export const TILE = 32;

function flat(fn: (x: number, y: number) => number, size = TILE): VoxelModel {
  const m = new VoxelModel(size, size, 1);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) m.set(x, y, 0, fn(x, y));
  return m;
}


/** Soft two-scale noise, tileable over one tile. */
/**
 * Stamps small hand-drawn glyphs on a jittered grid: one candidate per cell, kept with
 * probability `p`. Glyph rows are strings; '.' is transparent, digits index `colors`.
 */
function stamp(m: VoxelModel, seed: number, cell: number, p: number, glyphs: string[][], colors: number[], ok?: (x: number, y: number) => boolean): void {
  for (let cy = 0; cy < TILE; cy += cell)
    for (let cx = 0; cx < TILE; cx += cell) {
      if (hash(cx, cy, seed, 1) > p) continue;
      const g = glyphs[Math.floor(hash(cx, cy, seed, 2) * glyphs.length)];
      const ox = cx + Math.floor(hash(cx, cy, seed, 3) * (cell - 2));
      const oy = cy + Math.floor(hash(cx, cy, seed, 4) * (cell - 2));
      if (ok && !ok(ox, oy)) continue;
      g.forEach((row, gy) =>
        [...row].forEach((ch, gx) => {
          if (ch === '.') return;
          m.set((ox + gx) % TILE, (oy + gy) % TILE, 0, colors[Number(ch)]);
        }),
      );
    }
}

const BLADES = [
  ['0.0', '.1.'],
  ['.0.', '010', '.1.'],
  ['0..', '10.', '.1.'],
  ['..0', '.01', '.1.'],
];

/** Irregular clumps: lighter (index 0) and darker (index 1) patches a few pixels across. */
const CLUMPS = [
  ['.00.', '0000', '.00.'],
  ['00..', '0000', '.000'],
  ['.000.', '00000', '..00.'],
  ['.11', '111', '11.'],
  ['11..', '.111'],
];

export function grassTile(seed: number, lush = false): VoxelModel {
  const [lo, mid, hi, tip] = lush ? [C.G2, C.G3, C.G4, C.G4] : [C.G1, C.G2, C.G3, C.G3];
  const m = flat(() => mid);
  stamp(m, seed + 5, 8, 0.7, CLUMPS, [hi, lo]);
  stamp(m, seed, 5, 0.6, BLADES, [tip, lo]);
  if (lush) stamp(m, seed + 50, 11, 0.12, [['.0.', '010', '.0.']], [C.FL_W, C.FL_Y]);
  return m;
}

export function forestTile(seed: number): VoxelModel {
  const m = flat(() => C.G0);
  stamp(m, seed + 5, 8, 0.7, CLUMPS, [C.G1, C.L0]);
  stamp(m, seed, 7, 0.35, [['01'], ['0', '1'], ['.0', '01']], [C.A1, C.A0]); // fallen leaves
  stamp(m, seed + 9, 10, 0.25, [['001'], ['1..', '.00']], [C.B2, C.B1]); // twigs
  stamp(m, seed + 3, 6, 0.4, BLADES, [C.G2, C.L0]);
  return m;
}

export function sandTile(seed: number): VoxelModel {
  const m = flat((x, y) => {
    const ripple = Math.sin((y + valueNoise(x, y, 16, TILE, 21) * 8) * 0.8);
    if (ripple > 0.82) return C.S1;
    if (ripple > 0.6) return C.S3;
    return C.S2;
  });
  stamp(m, seed, 16, 0.25, [['01', '1.'], ['.0.', '010']], [C.FL_W, C.S1]); // shells
  return m;
}

const PEBBLES = [['01', '12'], ['.01', '012', '.2.'], ['01']];

export function dirtTile(seed: number): VoxelModel {
  const m = flat(() => C.D2);
  stamp(m, seed + 5, 8, 0.6, CLUMPS, [C.D3, C.D1]);
  stamp(m, seed, 8, 0.45, PEBBLES, [C.K4, C.K3, C.K1]);
  return m;
}

export function rockTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 8, TILE, 41) * 0.7 + valueNoise(x, y, 4, TILE, seed) * 0.3;
    const crack = Math.abs(valueNoise(x, y, 16, TILE, 42) - 0.5) < 0.03;
    if (crack) return C.K0;
    return dithered([C.K1, C.K2, C.T1, C.K3], n, x, y);
  });
}

export function waterTile(seed: number, deep = false): VoxelModel {
  const m = flat(() => (deep ? C.WA0 : C.WA1));
  stamp(m, seed + 5, 10, 0.35, CLUMPS.slice(0, 3), deep ? [C.WA1, C.WA0] : [C.WA2, C.WA0]);
  // wavelets: short bright dashes with a darker trough under them
  stamp(m, seed, 8, deep ? 0.35 : 0.55, [['00', '..1'], ['000', '.11'], ['.00', '1..']], deep ? [C.WA2, C.WA0] : [C.WA3, C.WA1]);
  return m;
}

/**
 * Corner fillet: the part of a tile's +x,+y corner outside a quarter circle. Laid over
 * the step corners of tile staircases, it rounds them off so paths, roads and shores
 * read as organic curves instead of hard steps.
 */
export function cornerPiece(tile: VoxelModel, ragged: boolean, seed: number): VoxelModel {
  const m = new VoxelModel(TILE, TILE, 1);
  const r = 15;
  const c = TILE - r;
  for (let y = c; y < TILE; y++)
    for (let x = c; x < TILE; x++) {
      const jitter = ragged ? valueNoise(x + y, 0, 4, TILE * 2, seed) * 2.5 - 1.2 : 0;
      if (Math.hypot(x + 0.5 - c, y + 0.5 - c) > r + jitter) m.set(x, y, 0, tile.get(x, y, 0));
    }
  return m;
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
    if (lx === 14 || ly === 14) return base === C.K3 ? C.K2 : C.T1; // bevel shadow
    // a hairline crack in some stones
    const crack = hash(bx, by, seed, 2) > 0.7 && Math.abs(lx - 3 - Math.floor(ly * 0.6 + hash(bx, by, seed, 3) * 6)) < 1 && ly > 3 && ly < 11;
    return crack ? C.T1 : base;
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
    for (let y = 0; y < len; y++) m.set(x, y, 0, y === len - 1 ? C.G1 : y === len - 2 ? C.G2 : C.G3);
  }
  return m;
}

export function foamEdge(seed: number): VoxelModel {
  const m = new VoxelModel(TILE, 10, 1);
  for (let x = 0; x < TILE; x++) {
    const len = 2 + Math.floor(valueNoise(x, 0, 8, TILE, seed) * 6);
    for (let y = 0; y < len; y++) {
      const c = y < len - 2 ? C.FOAM : (x + y) % 2 === 0 ? C.WA3 : -1;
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
