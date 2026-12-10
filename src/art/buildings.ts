import { C } from '../engine/palette';
import { hash, mulberry32 } from '../engine/rng';
import { VoxelModel } from '../engine/voxel';
import { TILE } from './ground';

const STOREY = 30; // voxels per storey (~2.8 m at 3 m per 32 px tile)

/** Rough ashlar masonry: courses of 4 voxels, blocks 8 long, staggered. */
function masonry(a: number, z: number, seed: number, light = C.STONE_L, mid = C.STONE, joint = C.STONE_D): number {
  const course = Math.floor(z / 4);
  if (z % 4 === 0 || (a + (course % 2) * 4) % 8 === 0) return joint;
  return hash(Math.floor((a + (course % 2) * 4) / 8), course, seed) > 0.55 ? light : mid;
}

export interface HouseOpts {
  tw: number;
  td: number;
  storeys: number;
  plaster: number;
  trim: number;
  roof: number;
  balcony: boolean;
  seed: number;
}

/**
 * Asturian town house: stone ground floor, plastered timber-framed upper floors,
 * painted window frames, an optional wooden corredor (balcony) on the front and a
 * clay-tile gable roof. Front (door, balcony) faces +y.
 */
export function makeHouse(o: HouseOpts): VoxelModel {
  const W = o.tw * TILE;
  const D = o.td * TILE;
  const wx0 = 3;
  const wx1 = W - 4;
  const wy0 = 3;
  const wy1 = D - 8; // deeper front margin leaves room for the balcony
  const wallTop = STOREY * o.storeys;
  const slope = 1.6;
  const ry0 = wy0 - 2;
  const ry1 = wy1 + 2;
  const roofRise = Math.ceil((ry1 - ry0) / 2 / slope) + 1;
  const H = wallTop + roofRise + 5;
  const m = new VoxelModel(W, D, H);
  const rnd = mulberry32(o.seed);

  // Walls (2-voxel shell).
  m.box(wx0, wy0, 0, wx1, wy1, wallTop - 1, (x, y, z) => {
    const shell = x < wx0 + 2 || x > wx1 - 2 || y < wy0 + 2 || y > wy1 - 2;
    if (!shell) return -1;
    const storey = Math.floor(z / STOREY);
    const zz = z % STOREY;
    const corner = (x <= wx0 + 1 || x >= wx1 - 1) && (y <= wy0 + 1 || y >= wy1 - 1);
    if (storey === 0) {
      if (corner) return Math.floor(z / 4) % 2 ? C.STONE_L : C.PLASTER_D; // quoins
      return masonry(x + y, z, o.seed);
    }
    if (zz < 2) return C.TIMBER;
    if (corner) return C.TIMBER_D;
    return o.plaster;
  });

  // Windows on every face of every storey.
  const faces: { along: number; len: number; put: (a: number, z: number, c: number) => void }[] = [
    { along: wx0, len: wx1 - wx0, put: (a, z, c) => (m.set(a, wy1, z, c), m.set(a, wy1 - 1, z, c)) },
    { along: wx0, len: wx1 - wx0, put: (a, z, c) => (m.set(a, wy0, z, c), m.set(a, wy0 + 1, z, c)) },
    { along: wy0, len: wy1 - wy0, put: (a, z, c) => (m.set(wx0, a, z, c), m.set(wx0 + 1, a, z, c)) },
    { along: wy0, len: wy1 - wy0, put: (a, z, c) => (m.set(wx1, a, z, c), m.set(wx1 - 1, a, z, c)) },
  ];
  const doorX = Math.floor((wx0 + wx1) / 2);
  for (let s = 0; s < o.storeys; s++) {
    faces.forEach((f, fi) => {
      const n = Math.max(1, Math.floor(f.len / 16));
      for (let i = 0; i < n; i++) {
        const a = f.along + Math.round(((i + 0.5) * f.len) / n);
        if (s === 0 && fi === 0 && Math.abs(a - doorX) < 9) continue; // door goes here
        if (s === 0 && rnd() < 0.3) continue;
        const z0 = s * STOREY + (s === 0 ? 10 : 9);
        const z1 = z0 + (s === 0 ? 8 : 11);
        for (let z = z0 - 1; z <= z1 + 1; z++)
          for (let da = -3; da <= 3; da++) {
            const frame = z === z0 - 1 || z === z1 + 1 || Math.abs(da) === 3;
            f.put(a + da, z, frame ? (s === 0 ? C.STONE_L : o.trim) : C.WINDOW);
          }
      }
    });
  }

  // Front door with a stone arch.
  for (let z = 0; z <= 24; z++)
    for (let dx = -5; dx <= 5; dx++) {
      const arch = z >= 21 - Math.round(Math.abs(dx) / 2);
      const c = Math.abs(dx) === 5 || arch ? C.STONE_L : dx === 0 ? C.TIMBER_D : C.TIMBER;
      if (z > 23 && Math.abs(dx) > 2) continue;
      m.set(doorX + dx, wy1, z, c);
      m.set(doorX + dx, wy1 - 1, z, c);
    }

  // Corredor: wooden balcony running along the first floor.
  if (o.balcony && o.storeys >= 2) {
    const zb = STOREY;
    const bx0 = wx0 + 4;
    const bx1 = wx1 - 4;
    m.box(bx0, wy1 + 1, zb - 1, bx1, wy1 + 5, zb, C.TIMBER);
    for (let x = bx0; x <= bx1; x += 7) m.box(x, wy1 + 1, zb - 4, x + 1, wy1 + 2, zb - 2, C.TIMBER_D);
    for (let x = bx0; x <= bx1; x++) {
      if ((x - bx0) % 3 === 0 || x === bx1) m.box(x, wy1 + 5, zb + 1, x, wy1 + 5, zb + 8, o.trim);
      m.set(x, wy1 + 5, zb + 9, C.TIMBER);
      m.set(x, wy1 + 4, zb + 9, C.TIMBER);
    }
    for (const x of [bx0, bx1]) m.box(x, wy1 + 5, zb + 1, x, wy1 + 5, wallTop - 1, C.TIMBER_D);
  }

  // Gable roof, ridge running along x.
  for (let i = 0; i < roofRise; i++) {
    const z = wallTop + i;
    const inset = Math.floor(i * slope);
    const ya = ry0 + inset;
    const yb = ry1 - inset;
    if (ya > yb) break;
    for (let y = ya; y <= yb; y++)
      for (let x = wx0 - 2; x <= wx1 + 2; x++) {
        const surface = y < ya + 3 || y > yb - 3 || ya + 4 >= yb;
        if (surface) {
          const ridge = ya + 3 >= yb;
          const tileRow = (x - wx0) % 3 === 0;
          let c = ridge ? C.ROOF_D : tileRow ? C.ROOF_D : o.roof;
          if (!ridge && !tileRow && hash(x, y, z, o.seed) > 0.85) c = C.ROOF_L;
          m.set(x, y, z, c);
        } else if (x >= wx0 && x <= wx1) {
          // Solid core: gable end walls, dark fill elsewhere. Slices cost the same filled
          // or hollow, and a solid roof never shows gaps when its slope faces the camera.
          m.set(x, y, z, x <= wx0 + 1 || x >= wx1 - 1 ? o.plaster : C.ROOF_D);
        }
      }
  }

  // Chimney.
  const cx = wx1 - 10;
  const cy = Math.floor((wy0 + wy1) / 2) + 2;
  m.box(cx, cy, wallTop, cx + 4, cy + 4, H - 1, (x, y, z) =>
    z >= H - 2 ? C.STONE_D : masonry(x + y, z, o.seed + 1, C.STONE, C.STONE_L, C.STONE_D),
  );
  m.box(cx + 1, cy + 1, H - 2, cx + 3, cy + 3, H - 1, C.WINDOW);
  return m;
}

/** Square stone clock tower with a slate pyramid spire. Fills 2×2 tiles. */
export function makeClockTower(seed: number): VoxelModel {
  const W = 64;
  const x0 = 16;
  const x1 = 47;
  const shaftTop = 138;
  const H = 190;
  const m = new VoxelModel(W, W, H);
  const mid = (x0 + x1) / 2;

  // Plinth.
  m.box(x0 - 3, x0 - 3, 0, x1 + 3, x1 + 3, 5, (x, y, z) => masonry(x + y, z, seed, C.STONE, C.STONE_D, C.STONE_D));
  // Shaft.
  m.box(x0, x0, 6, x1, x1, shaftTop, (x, y, z) => {
    const corner = (x <= x0 + 1 || x >= x1 - 1) && (y <= x0 + 1 || y >= x1 - 1);
    if (corner) return Math.floor(z / 4) % 2 ? C.STONE_L : C.PLASTER_D;
    return masonry(x + y, z, seed);
  });
  // Cornice bands.
  for (const zc of [60, 104]) m.box(x0 - 1, x0 - 1, zc, x1 + 1, x1 + 1, zc + 1, C.STONE_L);
  m.box(x0 - 2, x0 - 2, shaftTop + 1, x1 + 2, x1 + 2, shaftTop + 3, C.STONE_L);

  // Per-face details: arrow slits, belfry arches, clock face.
  const onFace = (fn: (put: (a: number, z: number, c: number) => void) => void) => {
    fn((a, z, c) => m.set(a, x1, z, c));
    fn((a, z, c) => m.set(a, x0, z, c));
    fn((a, z, c) => m.set(x0, a, z, c));
    fn((a, z, c) => m.set(x1, a, z, c));
  };
  onFace((put) => {
    for (const zs of [24, 76]) for (let z = zs; z < zs + 10; z++) put(Math.round(mid), z, C.WINDOW), put(Math.round(mid) + 1, z, C.WINDOW);
    // belfry: two arched openings
    for (const ax of [mid - 7, mid + 4]) {
      for (let z = 118; z <= 134; z++)
        for (let dx = 0; dx < 5; dx++) {
          if (z > 131 && (dx === 0 || dx === 4)) continue;
          put(Math.round(ax) + dx, z, C.WINDOW);
        }
    }
    // clock
    const cz = 90;
    for (let z = cz - 9; z <= cz + 9; z++)
      for (let a = Math.round(mid) - 9; a <= Math.round(mid) + 9; a++) {
        const r = Math.hypot(a + 0.5 - (mid + 0.5), z - cz);
        if (r > 8.5) continue;
        let c = r > 7 ? C.GOLD : C.PLASTER;
        const ang = Math.atan2(z - cz, a - mid);
        const tick = Math.round(ang / (Math.PI / 6)) * (Math.PI / 6);
        if (r < 7 && r > 5.5 && Math.abs(ang - tick) < 0.14) c = C.TIMBER_D;
        put(a, z, c);
      }
    for (let i = 0; i <= 5; i++) put(Math.round(mid), cz + i, C.TIMBER_D); // minute hand (to 12)
    for (let i = 0; i <= 4; i++) put(Math.round(mid) + i, cz, C.TIMBER_D); // hour hand (to 3)
  });

  // Slate pyramid spire with a gold finial.
  let i = 0;
  for (let z = shaftTop + 4; z < H - 6; z++, i++) {
    const a = x0 - 2 + Math.floor(i * 0.75);
    const b = x1 + 2 - Math.floor(i * 0.75);
    if (a > b) break;
    for (let y = a; y <= b; y++)
      for (let x = a; x <= b; x++) {
        const ridge = (x === y || x + y === a + b) ? C.SLATE_L : C.SLATE;
        m.set(x, y, z, ridge);
      }
  }
  const top = Math.floor(mid);
  m.box(top, top, H - 9, top + 1, top + 1, H - 1, C.GOLD);
  m.box(top - 2, top, H - 4, top + 3, top + 1, H - 4, C.GOLD);
  return m;
}

/** Hórreo: Asturian granary raised on four stone pillars, with a hipped tile roof. */
export function makeHorreo(seed: number): VoxelModel {
  const W = 56;
  const H = 66;
  const m = new VoxelModel(W, W, H);
  const p0 = 12;
  const p1 = 40;
  // pegoyos (tapered pillars) and muelas (flat capstones)
  for (const px of [p0, p1])
    for (const py of [p0, p1]) {
      for (let z = 0; z <= 16; z++) {
        const r = z < 3 ? 3 : 2;
        m.box(px - r + 1, py - r + 1, z, px + r, py + r, z, (x, y, zz) => masonry(x + y, zz, seed, C.STONE_L, C.STONE, C.STONE));
      }
      m.box(px - 3, py - 3, 17, px + 4, py + 4, 18, C.STONE_L);
    }
  // wooden chamber
  const b0 = 7;
  const b1 = 48;
  m.box(b0, b0, 19, b1, b1, 21, C.TIMBER_D);
  m.box(b0 + 1, b0 + 1, 22, b1 - 1, b1 - 1, 40, (x, y) => {
    const a = x + y;
    return Math.floor(a / 4) % 2 ? C.TIMBER : C.TIMBER_L;
  });
  // door and carved band on the front
  m.box(25, b1 - 1, 22, 31, b1 - 1, 36, C.TIMBER_D);
  for (let x = b0 + 2; x < b1 - 1; x += 4) m.set(x, b1 - 1, 39, C.OCHRE);
  // corredor around the front
  m.box(b0, b1 + 1, 20, b1, b1 + 4, 21, C.TIMBER);
  for (let x = b0; x <= b1; x += 3) m.box(x, b1 + 4, 22, x, b1 + 4, 27, C.TIMBER_D);
  m.box(b0, b1 + 4, 28, b1, b1 + 4, 28, C.TIMBER);
  // hipped roof
  for (let i = 0; ; i++) {
    const z = 41 + i;
    const a = 2 + i;
    const b = 53 - i;
    if (a > b || z >= H - 4) break;
    for (let y = a; y <= b; y++)
      for (let x = a; x <= b; x++) {
        const edge = x <= a + 1 || x >= b - 1 || y <= a + 1 || y >= b - 1;
        const stripe = (x + y) % 3 === 0;
        m.set(x, y, z, !edge ? C.ROOF_D : stripe ? C.ROOF_D : hash(x, y, z) > 0.85 ? C.ROOF_L : C.ROOF);
      }
  }
  // pináculo finial
  m.box(27, 27, H - 8, 28, 28, H - 1, C.STONE_L);
  return m;
}
