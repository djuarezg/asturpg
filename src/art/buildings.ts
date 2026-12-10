import { C } from '../engine/palette';
import { bayer, hash, valueNoise } from '../engine/rng';
import { VoxelModel } from '../engine/voxel';

/**
 * Modular buildings, so any real OSM footprint can be assembled from a small set
 * of pieces. A wall piece covers one tile edge and one storey: 32 wide (x), 12 deep
 * (y, the wall is y 0..3 and decorations stick out to y 11) and 40 tall. It faces +y.
 * Colours use the PL (plaster), RF (roof) and TR (trim) ramps so palette rows can
 * repaint each building.
 */
export const STOREY = 40;
export const RISE = 14; // roof rise per tile of distance from the eave
export const PIECE_D = 12;

type Paint = (x: number, y: number, z: number) => number;

const ashlar = (seed: number, ramp = [C.T1, C.T2, C.T3], joint = C.T0): Paint => (x, _y, z) => {
  const course = Math.floor(z / 5);
  const off = (course % 2) * 5;
  if (z % 5 === 4 || (x + off) % 10 === 9) return joint;
  const r = hash(Math.floor((x + off) / 10), course, seed);
  return ramp[Math.floor(r * ramp.length)];
};

const plaster: Paint = (x, _y, z) => {
  // grime rising from the street, dithered out by z = 8
  if (z < 8 && ((8 - z) / 8) * 0.75 > bayer(x, z)) return C.PL0;
  // soft patches where the limewash is fresher or more worn
  const n = valueNoise(x, z, 8, 32, 17);
  if (n > 0.7) return n > 0.78 || bayer(x, z) < 0.5 ? C.PL2 : C.PL1;
  if (n < 0.2) return bayer(x, z) < 0.5 ? C.PL0 : C.PL1;
  return C.PL1;
};

function piece(): VoxelModel {
  return new VoxelModel(32, PIECE_D, STOREY);
}

/** Window with a stone or timber frame, glass with a glint. */
function windowAt(m: VoxelModel, x0: number, z0: number, w: number, h: number, frame: number, bars = false): void {
  for (let z = z0 - 1; z <= z0 + h; z++)
    for (let x = x0 - 1; x <= x0 + w; x++) {
      const edge = z === z0 - 1 || z === z0 + h || x === x0 - 1 || x === x0 + w;
      if (edge) {
        for (let y = 0; y <= 3; y++) m.set(x, y, z, frame);
        continue;
      }
      m.set(x, 3, z, 0);
      m.set(x, 0, z, C.WIN);
      m.set(x, 1, z, C.WIN);
      m.set(x, 2, z, (x - x0 === 1 && z - z0 > h - 4) || (x - x0 === 2 && z - z0 === h - 2) ? C.WIN_L : C.WIN);
      if (bars && (x - x0) % 3 === 1) m.set(x, 3, z, C.M1);
      if (!bars && w >= 6 && x - x0 === Math.floor(w / 2)) m.set(x, 3, z, frame === C.T3 ? C.T2 : C.W1);
    }
  for (let x = x0 - 2; x <= x0 + w + 1; x++) m.set(x, 4, z0 - 1, frame); // sill
}

function shutters(m: VoxelModel, x0: number, z0: number, w: number, h: number): void {
  for (const sx of [x0 - 5, x0 + w + 1])
    for (let z = z0; z < z0 + h; z++) for (let i = 0; i < 4; i++) m.set(sx + i, 4, z, z % 3 === 0 ? C.TR0 : C.TR1);
}

function flowerBox(m: VoxelModel, x0: number, w: number, z: number, seed: number): void {
  m.box(x0, 4, z - 2, x0 + w - 1, 6, z, C.W2);
  for (let x = x0; x < x0 + w; x++) {
    const r = hash(x, seed);
    m.set(x, 5, z + 1, C.G2);
    if (r > 0.35) m.set(x, 5, z + 2, r > 0.75 ? C.FL_R : r > 0.55 ? C.FL_P : C.G3);
    if (r > 0.85) m.set(x, 6, z + 1, C.G3);
  }
}

// Ground floors: dressed stone. -------------------------------------------------

function stoneBase(seed: number): VoxelModel {
  const m = piece();
  m.box(0, 0, 0, 31, 3, STOREY - 1, ashlar(seed));
  m.box(0, 0, 0, 31, 4, 2, ashlar(seed, [C.K1, C.K2], C.K0)); // plinth
  m.box(0, 0, STOREY - 2, 31, 4, STOREY - 1, (x) => (x % 2 ? C.T3 : C.T2)); // cornice
  return m;
}

export function groundPlain(seed: number): VoxelModel {
  const m = stoneBase(seed);
  windowAt(m, 13, 16, 6, 6, C.T3, true);
  return m;
}

export function groundWindow(seed: number): VoxelModel {
  const m = stoneBase(seed);
  windowAt(m, 11, 12, 10, 14, C.T3, true);
  return m;
}

export function groundDoor(seed: number): VoxelModel {
  const m = stoneBase(seed);
  const cx = 16;
  for (let z = 0; z <= 32; z++)
    for (let dx = -8; dx <= 7; dx++) {
      const ax = Math.abs(dx + 0.5);
      const archTop = 23 + Math.sqrt(Math.max(0, 64 - ax * ax)) * 0.9;
      if (z > archTop + 2) continue;
      const voussoir = z > archTop - 1 || ax > 6;
      if (voussoir) {
        for (let y = 0; y <= 3; y++) m.set(cx + dx, y, z, Math.floor((dx + 8) / 2 + z / 3) % 2 ? C.T3 : C.T2);
        continue;
      }
      m.set(cx + dx, 3, z, 0);
      const plank = Math.floor((dx + 8) / 3);
      m.set(cx + dx, 2, z, (dx + 8) % 3 === 0 ? C.W0 : plank % 2 ? C.W2 : C.W1);
      if (z % 8 === 4 && (dx + 8) % 3 === 1) m.set(cx + dx, 3, z, C.M2); // studs
    }
  m.set(cx + 4, 3, 13, C.AU1); // handle
  m.box(cx - 9, 4, 0, cx + 8, 7, 1, C.K2); // step
  // hanging lantern
  m.box(cx + 10, 4, 30, cx + 11, 7, 30, C.M0);
  m.box(cx + 10, 6, 25, cx + 12, 8, 29, C.M0);
  m.box(cx + 11, 7, 26, cx + 11, 8, 28, C.FI1);
  return m;
}

export function groundShop(seed: number): VoxelModel {
  const m = stoneBase(seed);
  for (let z = 3; z <= 24; z++)
    for (let x = 6; x <= 25; x++) {
      const frame = x === 6 || x === 25 || z === 24;
      for (let y = 0; y <= 3; y++) m.set(x, y, z, frame ? C.W1 : y < 2 ? C.WIN : 0);
    }
  // counter with goods
  m.box(5, 4, 0, 26, 8, 9, (x, _y, z) => (z === 9 ? C.W3 : (x + z) % 4 === 0 ? C.W0 : C.W2));
  for (let x = 6; x < 26; x++)
    for (let y = 4; y <= 8; y++) {
      const r = hash(x, y, seed);
      const goods = x < 13 ? (r > 0.3 ? C.APPLE : C.G3) : x < 20 ? (r > 0.4 ? C.D3 : C.D2) : r > 0.5 ? C.M3 : C.WA3;
      m.set(x, y, 10, goods);
      if (r > 0.7) m.set(x, y, 11, goods);
    }
  // striped awning
  for (let y = 4; y <= 11; y++) {
    const z = 30 - Math.floor((y - 4) * 0.6);
    for (let x = 3; x <= 28; x++) m.set(x, y, z, Math.floor(x / 4) % 2 ? C.TR1 : C.LI1);
    if (y === 11) for (let x = 3; x <= 28; x++) m.set(x, y, z - 1, Math.floor(x / 4) % 2 ? C.TR0 : C.LI0);
  }
  return m;
}

export function groundBarn(seed: number): VoxelModel {
  const m = piece();
  m.box(0, 0, 0, 31, 3, STOREY - 1, (x, _y, z) => (x % 5 === 4 ? C.W0 : hash(Math.floor(x / 5), Math.floor(z / 9), seed) > 0.5 ? C.W2 : C.W1));
  m.box(0, 0, 0, 31, 4, 2, C.K1);
  for (let z = 3; z <= 26; z++)
    for (let x = 8; x <= 23; x++) m.set(x, 3, z, x === 15 || x === 16 ? C.W0 : (x + z) % 9 === 0 || (x - z + 45) % 9 === 0 ? C.W3 : C.W2);
  return m;
}

// Upper floors: plaster with timber. ---------------------------------------------

function upperBase(): VoxelModel {
  const m = piece();
  m.box(0, 0, 0, 31, 3, STOREY - 1, plaster);
  m.box(0, 0, 0, 31, 4, 2, C.W1); // jettied floor beam
  for (let x = 2; x < 32; x += 8) m.box(x, 5, 0, x + 1, 5, 1, C.W0); // joist ends
  return m;
}

export function upperWindow(seed: number): VoxelModel {
  const m = upperBase();
  windowAt(m, 12, 13, 8, 13, C.W1);
  shutters(m, 12, 13, 8, 13);
  flowerBox(m, 11, 10, 10, seed);
  return m;
}

export function upperDouble(seed: number): VoxelModel {
  const m = upperBase();
  windowAt(m, 5, 14, 6, 12, C.W1);
  windowAt(m, 21, 14, 6, 12, C.W1);
  m.box(14, 3, 6, 17, 3, 32, C.W1);
  flowerBox(m, 4, 8, 11, seed);
  flowerBox(m, 20, 8, 11, seed + 1);
  return m;
}

/** Corredor: the wooden gallery balcony typical of Asturian houses. */
export function upperBalcony(seed: number): VoxelModel {
  const m = upperBase();
  windowAt(m, 11, 4, 10, 24, C.W1);
  m.box(0, 4, 0, 31, 10, 2, C.W2);
  for (let x = 0; x <= 31; x++) {
    if (x % 2 === 0) m.box(x, 10, 3, x, 10, 13, C.TR1);
    m.set(x, 10, 14, C.W2);
    m.set(x, 9, 14, C.W2);
  }
  m.box(0, 4, 3, 1, 10, STOREY - 1, C.W1);
  m.box(30, 4, 3, 31, 10, STOREY - 1, C.W1);
  m.box(0, 4, STOREY - 3, 31, 10, STOREY - 1, C.W1);
  if (hash(seed, 3) > 0.4)
    for (const x of [6, 25]) {
      m.box(x - 1, 9, 15, x + 1, 10, 17, C.D1);
      m.box(x - 1, 9, 18, x + 1, 10, 19, hash(x, seed) > 0.5 ? C.FL_R : C.FL_P);
    }
  if (hash(seed, 9) > 0.6)
    for (let x = 3; x < 29; x++) {
      m.set(x, 8, 31, C.LI0);
      if (x % 6 < 3 && x > 5 && x < 27) m.box(x, 8, 25, x, 8, 30, [C.LI1, C.CB2, C.CR2][Math.floor(x / 6) % 3]);
    }
  return m;
}

export function upperTimber(): VoxelModel {
  const m = upperBase();
  const beam = C.W1;
  m.box(0, 3, 0, 1, 4, STOREY - 1, beam);
  m.box(30, 3, 0, 31, 4, STOREY - 1, beam);
  m.box(15, 3, 0, 16, 4, STOREY - 1, beam);
  m.box(0, 3, 19, 31, 4, 20, beam);
  for (let i = 0; i < 17; i++) {
    m.box(1 + i, 3, 2 + i, 2 + i, 4, 2 + i, beam);
    m.box(30 - i, 3, 2 + i, 29 - i, 4, 2 + i, beam);
  }
  windowAt(m, 5, 25, 6, 9, C.W1);
  windowAt(m, 21, 25, 6, 9, C.W1);
  return m;
}

export function upperBanner(): VoxelModel {
  const m = upperBase();
  windowAt(m, 4, 15, 6, 11, C.W1);
  // heraldic banner: blue with a gold cross
  m.box(17, 4, 34, 28, 4, 34, C.W0);
  for (let z = 10; z < 34; z++)
    for (let x = 18; x <= 27; x++) {
      if (z < 13 && Math.abs(x - 22.5) > (z - 10) * 1.7) continue;
      const cross = ((x === 22 || x === 23) && z > 14 && z < 31) || (z >= 24 && z <= 25 && x > 19 && x < 26);
      m.set(x, 5, z, cross ? C.AU1 : C.CB1);
    }
  return m;
}

// Churches: everything in dressed stone, double-height. -------------------------------

export function churchDoor(seed: number): VoxelModel {
  const m = new VoxelModel(32, PIECE_D, STOREY * 2);
  m.box(0, 0, 0, 31, 3, STOREY * 2 - 1, ashlar(seed));
  for (let ring = 0; ring < 3; ring++) {
    const r = 11 - ring * 2;
    for (let z = 0; z <= 42; z++)
      for (let x = 16 - r; x < 16 + r; x++) {
        const ax = Math.abs(x + 0.5 - 16);
        const top = 26 + Math.sqrt(Math.max(0, r * r - ax * ax));
        if (z > top) continue;
        const y = 6 - ring;
        m.set(x, y, z, ring === 2 ? C.W1 : ring % 2 ? C.T3 : C.T2);
        for (let yy = y + 1; yy <= 6; yy++) m.set(x, yy, z, 0);
      }
  }
  for (let z = 50; z <= 66; z++)
    for (let x = 8; x <= 24; x++) {
      const d = Math.hypot(x - 16, z - 58);
      if (d > 8) continue;
      const a = Math.atan2(z - 58, x - 16);
      m.set(x, 3, z, d > 7 ? C.T3 : d < 2 ? C.AU1 : Math.floor((a + Math.PI) / (Math.PI / 4)) % 2 ? C.CB2 : C.CR2);
    }
  return m;
}

export function churchLancet(seed: number): VoxelModel {
  const m = new VoxelModel(32, PIECE_D, STOREY * 2);
  m.box(0, 0, 0, 31, 3, STOREY * 2 - 1, ashlar(seed));
  for (let z = 14; z <= 58; z++)
    for (let x = 12; x <= 19; x++) {
      const ax = Math.abs(x + 0.5 - 16);
      if (z > 50 + Math.sqrt(Math.max(0, 16 - ax * ax)) * 1.4) continue;
      const frame = ax > 3;
      m.set(x, 3, z, frame ? C.T3 : (x + Math.floor(z / 3)) % 3 === 0 ? C.AU1 : z % 6 < 3 ? C.CB2 : C.CR2);
    }
  for (let z = 0; z < 66; z++) {
    const depth = Math.max(1, 8 - Math.floor(z / 9));
    m.box(0, 4, z, 3, 3 + depth, z, ashlar(seed + 1));
  }
  return m;
}

/** Corner piece: stone quoins on ground floors, a timber post above. */
export function quoin(timber: boolean): VoxelModel {
  const m = new VoxelModel(8, 8, STOREY);
  m.box(0, 0, 0, 7, 7, STOREY - 1, (_x, _y, z) => (timber ? (z < 3 ? C.W1 : C.W0) : Math.floor(z / 5) % 2 ? C.T3 : C.PL2));
  return m;
}

// Roofs ---------------------------------------------------------------------------

export type RoofShape = 'slope' | 'outer' | 'inner' | 'ridge' | 'end' | 'peak' | 'flat';
export const ROOF_SHAPES: RoofShape[] = ['slope', 'outer', 'inner', 'ridge', 'end', 'peak', 'flat'];
export const EAVE = 5;

function roofHeight(shape: RoofShape, u: number, v: number): number {
  const s = 1 - v; // canonical lower side is +y (v → 1)
  switch (shape) {
    case 'slope':
      return s;
    case 'outer':
      return Math.min(1 - u, s);
    case 'inner':
      return Math.max(1 - u, s);
    case 'ridge':
      return 1 - Math.abs(2 * v - 1);
    case 'end':
      return Math.min(1 - Math.abs(2 * v - 1), 1 - u);
    case 'peak':
      return Math.min(1 - Math.abs(2 * u - 1), 1 - Math.abs(2 * v - 1));
    case 'flat':
      return 1;
  }
}

/** Which canonical sides overhang (lower neighbours) for each shape: +x, +y, -x, -y. */
const LOWER: Record<RoofShape, [boolean, boolean, boolean, boolean]> = {
  slope: [false, true, false, false],
  outer: [true, true, false, false],
  inner: [false, false, false, false],
  ridge: [false, true, false, true],
  end: [true, true, false, true],
  peak: [true, true, true, true],
  flat: [false, false, false, false],
};

/**
 * One tile of roof at one level. The model spans 32+2·EAVE so eaves can overhang
 * the lower sides; z index 0 sits EAVE below the roof's base.
 */
export function roofPiece(shape: RoofShape, eave: boolean, seed: number): VoxelModel {
  const S = 32 + EAVE * 2;
  const m = new VoxelModel(S, S, RISE + EAVE + 3);
  const [px, py, nx, ny] = LOWER[shape];
  for (let gy = 0; gy < S; gy++)
    for (let gx = 0; gx < S; gx++) {
      const x = gx - EAVE;
      const y = gy - EAVE;
      const outX = x < 0 ? (nx ? 1 : -1) : x >= 32 ? (px ? 1 : -1) : 0;
      const outY = y < 0 ? (ny ? 1 : -1) : y >= 32 ? (py ? 1 : -1) : 0;
      if (outX < 0 || outY < 0) continue;
      const overhang = outX > 0 || outY > 0;
      if (overhang && !eave) continue;
      const u = (x + 0.5) / 32;
      const v = (y + 0.5) / 32;
      const hTop = roofHeight(shape, u, v) * RISE;
      const top = Math.round(hTop) + EAVE;
      const bottom = overhang ? top - 2 : EAVE;
      for (let z = Math.max(0, bottom); z <= top; z++) {
        let c = C.RF0;
        if (z >= top - 1) {
          // clay tiles: courses follow the contour, barrel tiles run down the slope
          const e = 0.03;
          const gu = roofHeight(shape, u + e, v) - roofHeight(shape, u - e, v);
          const gv = roofHeight(shape, u, v + e) - roofHeight(shape, u, v - e);
          const across = Math.abs(gu) > Math.abs(gv) ? gy : gx;
          const row = Math.floor(top / 3);
          const k = (across + (row % 2) * 2) % 4;
          const tile = Math.floor((across + (row % 2) * 2) / 4);
          c = k === 0 ? C.RF1 : k === 2 ? C.RF3 : C.RF2;
          if (top % 3 === 0) c = C.RF1; // shadow under each course
          if (hash(tile, row, seed) > 0.9 && c !== C.RF1) c = c === C.RF3 ? C.RF2 : C.RF1; // an older tile
          if (z === top - 1) c = C.RF1;
          if (shape !== 'flat' && hTop > RISE - 1.5) c = z === top ? C.RF2 : C.RF0; // ridge cap
        }
        m.set(gx, gy, z, c);
      }
      if (overhang && (gx === 0 || gy === 0 || gx === S - 1 || gy === S - 1)) m.set(gx, gy, Math.max(0, top - 3), C.W1);
    }
  return m;
}

export function chimney(seed: number): VoxelModel {
  const m = new VoxelModel(10, 10, 22);
  m.box(1, 1, 0, 8, 8, 18, ashlar(seed, [C.K2, C.K3], C.K1));
  m.box(0, 0, 18, 9, 9, 19, C.K3);
  m.box(2, 2, 19, 7, 7, 21, C.K1);
  m.box(3, 3, 20, 6, 6, 21, C.EYE_D);
  return m;
}

// Landmarks ----------------------------------------------------------------------

type FacePut = (a: number, z: number, c: number) => void;
function faces(m: VoxelModel, lo: number, hi: number, fn: (put: FacePut) => void): void {
  fn((a, z, c) => m.set(a, hi, z, c));
  fn((a, z, c) => m.set(a, lo, z, c));
  fn((a, z, c) => m.set(lo, a, z, c));
  fn((a, z, c) => m.set(hi, a, z, c));
}

/** Plastered clock tower (Torre del Reloj) with stone quoins, clock faces, belfry and tiled spire. */
export function makeClockTower(seed: number): VoxelModel {
  const W = 64;
  const x0 = 14;
  const x1 = 49;
  const shaftTop = 150;
  const H = 210;
  const m = new VoxelModel(W, W, H);
  const mid = (x0 + x1) / 2;
  m.box(x0 - 3, x0 - 3, 0, x1 + 3, x1 + 3, 6, ashlar(seed, [C.K2, C.K3], C.K1));
  m.box(x0, x0, 7, x1, x1, shaftTop, (x, y, z) => {
    const corner = (x <= x0 + 2 || x >= x1 - 2) && (y <= x0 + 2 || y >= x1 - 2);
    if (corner) return Math.floor(z / 6) % 2 ? C.T3 : C.T2;
    return plaster(x, y, z);
  });
  for (const zc of [50, 100]) m.box(x0 - 1, x0 - 1, zc, x1 + 1, x1 + 1, zc + 2, C.T3);
  m.box(x0 - 3, x0 - 3, shaftTop + 1, x1 + 3, x1 + 3, shaftTop + 4, C.T3);
  faces(m, x0, x1, (put) => {
    for (const zs of [22, 70])
      for (let z = zs; z < zs + 14; z++)
        for (let a = Math.round(mid) - 2; a <= Math.round(mid) + 1; a++) put(a, z, Math.abs(a + 0.5 - mid) > 1.5 ? C.T3 : C.WIN);
    for (const ax of [mid - 9, mid + 3])
      for (let z = 128; z <= 146; z++)
        for (let dx = 0; dx < 7; dx++) {
          if (z > 143 && (dx === 0 || dx === 6)) continue;
          put(Math.round(ax) + dx, z, dx === 0 || dx === 6 ? C.T3 : C.EYE_D);
        }
    const cz = 112;
    for (let z = cz - 11; z <= cz + 11; z++)
      for (let a = Math.round(mid) - 11; a <= Math.round(mid) + 11; a++) {
        const r = Math.hypot(a + 0.5 - (mid + 0.5), z - cz);
        if (r > 10.5) continue;
        let c = r > 9 ? C.AU1 : C.LI1;
        const ang = Math.atan2(z - cz, a - mid);
        const tick = Math.round(ang / (Math.PI / 6)) * (Math.PI / 6);
        if (r < 9 && r > 7 && Math.abs(ang - tick) < 0.13) c = C.EYE_D;
        put(a, z, c);
      }
    for (let i = 0; i <= 7; i++) put(Math.round(mid), cz + i, C.EYE_D);
    for (let i = 0; i <= 5; i++) put(Math.round(mid) + i, cz, C.EYE_D);
  });
  m.ellipsoid(mid + 0.5, mid + 0.5, 136, 6, 6, 7, C.AU0);
  let i = 0;
  for (let z = shaftTop + 5; z < H - 8; z++, i++) {
    const a = x0 - 3 + Math.floor(i * 0.72);
    const b = x1 + 3 - Math.floor(i * 0.72);
    if (a > b) break;
    for (let y = a; y <= b; y++)
      for (let x = a; x <= b; x++) {
        const edge = x <= a + 1 || x >= b - 1 || y <= a + 1 || y >= b - 1;
        const ridge = x === y || x + y === a + b;
        m.set(x, y, z, !edge || ridge ? C.RF0 : z % 3 === 0 ? C.RF1 : (x + y) % 4 === 0 ? C.RF3 : C.RF2);
      }
  }
  const t = Math.floor(mid);
  m.box(t, t, H - 12, t + 1, t + 1, H - 1, C.AU1);
  m.box(t - 3, t, H - 6, t + 4, t + 1, H - 5, C.AU1);
  return m;
}

/** Church bell tower in stone with a slate spire and an iron cross. */
export function makeBellTower(seed: number): VoxelModel {
  const W = 52;
  const x0 = 10;
  const x1 = 41;
  const top = 132;
  const H = 196;
  const m = new VoxelModel(W, W, H);
  const mid = (x0 + x1) / 2;
  m.box(x0, x0, 0, x1, x1, top, ashlar(seed));
  m.box(x0 - 2, x0 - 2, top + 1, x1 + 2, x1 + 2, top + 3, C.T3);
  faces(m, x0, x1, (put) => {
    for (let z = 104; z <= 128; z++)
      for (let dx = -5; dx <= 5; dx++) {
        const ax = Math.abs(dx);
        if (z > 122 + Math.sqrt(Math.max(0, 25 - ax * ax))) continue;
        put(Math.round(mid) + dx, z, ax === 5 ? C.T3 : C.EYE_D);
      }
    for (let z = 40; z < 56; z++) put(Math.round(mid), z, C.WIN);
  });
  m.ellipsoid(mid + 0.5, mid + 0.5, 112, 6, 6, 7, C.AU0);
  let i = 0;
  for (let z = top + 4; z < H - 12; z++, i++) {
    const a = x0 - 1 + Math.floor(i * 0.3);
    const b = x1 + 1 - Math.floor(i * 0.3);
    if (a > b) break;
    for (let y = a; y <= b; y++)
      for (let x = a; x <= b; x++) {
        const edge = x <= a + 1 || x >= b - 1 || y <= a + 1 || y >= b - 1;
        m.set(x, y, z, !edge ? C.SL0 : (x + y + z) % 5 === 0 ? C.SL3 : z % 3 === 0 ? C.SL1 : C.SL2);
      }
  }
  const t = Math.floor(mid);
  m.box(t, t, H - 13, t + 1, t + 1, H - 1, C.M2);
  m.box(t - 3, t, H - 7, t + 4, t + 1, H - 6, C.M2);
  return m;
}

/** Hórreo: granary raised on stone pillars, with a hipped tile roof and a corredor. */
export function makeHorreo(seed: number): VoxelModel {
  const W = 60;
  const H = 70;
  const m = new VoxelModel(W, W, H);
  for (const px of [13, 44])
    for (const py of [13, 44]) {
      for (let z = 0; z <= 18; z++) m.cylinder(px + 0.5, py + 0.5, 2.6 - z * 0.05, z, z, ashlar(seed, [C.T2, C.T3], C.T1));
      m.cylinder(px + 0.5, py + 0.5, 4.5, 19, 20, C.T3);
    }
  const b0 = 8;
  const b1 = 51;
  m.box(b0, b0, 21, b1, b1, 23, C.W0);
  m.box(b0 + 1, b0 + 1, 24, b1 - 1, b1 - 1, 44, (x, y) => (Math.floor((x + y) / 4) % 2 ? C.W2 : C.W3));
  m.box(27, b1 - 1, 24, 32, b1 - 1, 40, C.W1);
  for (let x = b0 + 2; x < b1 - 1; x += 3) m.set(x, b1 - 1, 42, x % 2 ? C.AU1 : C.CR1);
  m.box(b0, b1 + 1, 22, b1, b1 + 5, 23, C.W2);
  for (let x = b0; x <= b1; x += 3) m.box(x, b1 + 5, 24, x, b1 + 5, 30, C.W1);
  m.box(b0, b1 + 5, 31, b1, b1 + 5, 31, C.W2);
  for (let i = 0; ; i++) {
    const z = 45 + i;
    const a = 3 + i;
    const b = 56 - i;
    if (a > b || z >= H - 6) break;
    for (let y = a; y <= b; y++)
      for (let x = a; x <= b; x++) {
        const edge = x <= a + 1 || x >= b - 1 || y <= a + 1 || y >= b - 1;
        m.set(x, y, z, !edge ? C.RF0 : z % 3 === 0 ? C.RF1 : (x + y) % 4 === 0 ? C.RF3 : C.RF2);
      }
  }
  m.box(29, 29, H - 9, 30, 30, H - 1, C.T3);
  return m;
}

export const WALL_PIECES = {
  g_plain: groundPlain,
  g_window: groundWindow,
  g_door: groundDoor,
  g_shop: groundShop,
  g_barn: groundBarn,
  u_window: upperWindow,
  u_double: upperDouble,
  u_balcony: upperBalcony,
  u_timber: upperTimber,
  u_banner: upperBanner,
  c_door: churchDoor,
  c_lancet: churchLancet,
} as const;
export type WallPiece = keyof typeof WALL_PIECES;
