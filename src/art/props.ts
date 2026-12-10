import { C } from '../engine/palette';
import { hash } from '../engine/rng';
import { VoxelModel } from '../engine/voxel';

export function makeBarrel(): VoxelModel {
  const m = new VoxelModel(14, 14, 17);
  for (let z = 0; z < 17; z++) {
    const bulge = 5.2 + Math.sin((z / 16) * Math.PI) * 1.2;
    m.cylinder(7, 7, bulge, z, z, (x) => (z === 2 || z === 14 ? C.M1 : z === 16 ? C.W1 : x % 3 === 0 ? C.W1 : x % 3 === 1 ? C.W2 : C.W3));
  }
  m.cylinder(7, 7, 4, 16, 16, C.W2);
  return m;
}

export function makeCrate(seed = 0): VoxelModel {
  const m = new VoxelModel(14, 14, 13);
  m.box(1, 1, 0, 12, 12, 11, (x, y, z) => {
    const edges = [x === 1 || x === 12, y === 1 || y === 12, z === 0 || z === 11].filter(Boolean).length;
    if (edges >= 2) return C.W1;
    if ((x + z) % 11 === 0 || (y + z) % 11 === 0) return C.W1;
    return hash(x, y, z, seed) > 0.5 ? C.W3 : C.W2;
  });
  if (seed % 2) for (let x = 3; x < 11; x++) for (let y = 3; y < 11; y++) if (hash(x, y, seed) > 0.4) m.set(x, y, 12, C.APPLE);
  return m;
}

/** Iron street lantern on a post, lit at night. */
export function makeLamp(): VoxelModel {
  const m = new VoxelModel(14, 14, 58);
  m.box(5, 5, 0, 8, 8, 3, C.K2);
  m.box(6, 6, 4, 7, 7, 44, C.M0);
  m.box(6, 6, 44, 11, 7, 45, C.M0);
  m.box(9, 5, 34, 12, 8, 43, (x, y, z) => (z === 34 || z === 43 || x === 9 || x === 12 || y === 5 || y === 8 ? C.M0 : C.FI2));
  m.box(10, 6, 36, 11, 7, 41, C.FI1);
  m.box(8, 4, 43, 13, 9, 44, C.M1);
  return m;
}

/** Torch on a pole with an iron brazier (for camps). */
export function makeTorch(): VoxelModel {
  const m = new VoxelModel(12, 12, 44);
  m.box(5, 5, 0, 6, 6, 34, C.W1);
  m.box(4, 4, 0, 7, 7, 1, C.K2);
  m.cylinder(6, 6, 4, 34, 36, C.M0);
  m.cylinder(6, 6, 3, 37, 38, C.FI0);
  m.cylinder(6, 6, 2, 39, 40, C.FI1);
  m.box(5, 5, 41, 6, 6, 43, C.FI2);
  return m;
}

export function makeWell(): VoxelModel {
  const m = new VoxelModel(40, 40, 54);
  m.cylinder(20, 20, 14, 0, 14, (x, y, z) => (z % 4 === 3 ? C.K1 : hash(Math.floor((x + y) / 4), Math.floor(z / 4)) > 0.5 ? C.K3 : C.K2));
  m.cylinder(20, 20, 14.5, 14, 15, C.K4);
  for (let z = 0; z <= 15; z++) for (let y = 9; y < 31; y++) for (let x = 9; x < 31; x++) if (Math.hypot(x + 0.5 - 20, y + 0.5 - 20) < 11) m.set(x, y, z, z < 11 ? C.WA1 : 0);
  m.box(5, 19, 15, 7, 21, 42, C.W1);
  m.box(33, 19, 15, 35, 21, 42, C.W1);
  m.box(5, 19, 36, 35, 21, 37, C.W2);
  m.box(19, 20, 24, 20, 20, 35, C.LI0);
  m.box(17, 18, 19, 22, 23, 24, (x, _y, z) => (z === 19 || x === 17 || x === 22 ? C.M1 : C.W2));
  for (let i = 0; i < 10; i++) m.box(2 + i, 8, 42 + i, 37 - i, 32, 42 + i, (x, y) => ((x + y) % 3 === 0 ? C.RF1 : i === 9 ? C.RF0 : C.RF2));
  return m;
}

/** Stone fountain with a basin and a spout. */
export function makeFountain(): VoxelModel {
  const m = new VoxelModel(48, 48, 40);
  m.cylinder(24, 24, 22, 0, 8, (x, y, z) => (z >= 7 ? C.T3 : (x + y + z) % 6 === 0 ? C.T1 : C.T2));
  m.cylinder(24, 24, 19, 2, 8, 0);
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) if (Math.hypot(x + 0.5 - 24, y + 0.5 - 24) < 19) for (let z = 1; z <= 6; z++) m.set(x, y, z, z === 6 ? (hash(x, y) > 0.8 ? C.WA3 : C.WA2) : C.WA1);
  m.cylinder(24, 24, 4, 7, 26, (_x, _y, z) => (z % 5 === 0 ? C.T3 : C.T2));
  m.cylinder(24, 24, 9, 24, 26, C.T3);
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) if (Math.hypot(x + 0.5 - 24, y + 0.5 - 24) < 7.5) m.set(x, y, 26, C.WA2);
  m.cylinder(24, 24, 2, 27, 34, C.T3);
  m.ellipsoid(24, 24, 36, 3, 3, 3, C.AU1);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
    for (let i = 0; i < 10; i++) m.set(Math.round(24 + dx * (9 + i)), Math.round(24 + dy * (9 + i)), Math.round(25 - i * i * 0.18), C.WA3);
  return m;
}

/** Market stall with a striped awning and goods. */
export function makeStall(seed: number): VoxelModel {
  const m = new VoxelModel(56, 32, 44);
  for (const x of [3, 51]) for (const y of [4, 27]) m.box(x, y, 0, x + 1, y + 1, 34, C.W1);
  m.box(3, 20, 12, 52, 28, 14, C.W2);
  m.box(3, 20, 0, 52, 20, 11, (x) => (x % 4 === 0 ? C.W1 : C.W2));
  for (let x = 5; x < 51; x++)
    for (let y = 21; y < 28; y++) {
      const r = hash(x, y, seed);
      const kind = Math.floor(x / 12) % 4;
      const goods = kind === 0 ? (r > 0.25 ? C.APPLE : C.G3) : kind === 1 ? (r > 0.4 ? C.M3 : C.WA3) : kind === 2 ? (r > 0.5 ? C.D3 : C.O1) : r > 0.5 ? C.FL_Y : C.FL_W;
      m.set(x, y, 15, goods);
      if (r > 0.6) m.set(x, y, 16, goods);
    }
  m.box(8, 6, 0, 15, 13, 9, (x, y, z) => (z === 9 ? C.W1 : (x + y) % 5 === 0 ? C.W1 : C.W2)); // crate
  for (let i = 0; i < 7; i++)
    m.box(1, 2 + i * 4, 35 + Math.min(i, 6 - i), 54, 5 + i * 4, 35 + Math.min(i, 6 - i), (x) => (Math.floor(x / 6) % 2 ? C.TR1 : C.LI1));
  return m;
}

export function makeBench(): VoxelModel {
  const m = new VoxelModel(34, 14, 16);
  for (const x of [3, 29]) m.box(x, 3, 0, x + 1, 10, 7, C.M0);
  m.box(2, 3, 7, 31, 10, 8, (x) => (x % 5 === 0 ? C.W1 : C.W3));
  m.box(2, 2, 9, 31, 3, 15, (_x, _y, z) => (z % 3 === 0 ? C.W1 : C.W2));
  return m;
}

export function makeCart(): VoxelModel {
  const m = new VoxelModel(40, 56, 30);
  m.box(6, 10, 10, 33, 45, 12, C.W2);
  for (const x of [6, 33]) m.box(x, 10, 13, x, 45, 22, (_x, y, z) => ((y + z) % 7 === 0 ? C.W1 : C.W3));
  m.box(6, 45, 13, 33, 45, 22, C.W3);
  for (const x of [3, 36])
    for (let a = 0; a < 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      m.set(x, Math.round(28 + Math.cos(t) * 10), Math.round(11 + Math.sin(t) * 10), C.W1);
      if (a % 8 === 0) for (let r = 0; r < 10; r++) m.set(x, Math.round(28 + Math.cos(t) * r), Math.round(11 + Math.sin(t) * r), C.W2);
    }
  m.box(18, 0, 10, 19, 10, 11, C.W1);
  m.box(21, 0, 10, 22, 10, 11, C.W1);
  for (let x = 8; x < 32; x++) for (let y = 12; y < 44; y++) if (hash(x, y) > 0.45) m.set(x, y, 13 + Math.floor(hash(y, x) * 4), C.O1); // hay
  return m;
}

/** Fishing boat (lancha) pulled up on the sand. */
export function makeBoat(paint: number): VoxelModel {
  const W = 26;
  const D = 60;
  const m = new VoxelModel(W, D, 18);
  for (let z = 0; z < 13; z++)
    for (let y = 0; y < D; y++) {
      const t = (y - D * 0.55) / (D * 0.5);
      const half = 11 * Math.sqrt(Math.max(0, 1 - t * t)) * (0.5 + 0.5 * (z / 12));
      for (let x = 0; x < W; x++) {
        const dx = Math.abs(x + 0.5 - W / 2);
        if (dx > half) continue;
        const shell = dx > half - 1.6 || z === 0;
        if (!shell && z > 1) continue;
        m.set(x, y, z, z >= 9 ? paint : z === 8 ? C.LI1 : z <= 1 && !shell ? C.W1 : z % 3 === 0 ? C.W1 : C.W2);
      }
    }
  for (const y of [20, 38]) m.box(4, y, 8, 21, y + 2, 8, C.W3);
  m.box(12, 2, 13, 13, 6, 16, paint);
  m.box(5, 26, 2, 20, 30, 3, C.LI0); // folded net
  return m;
}

/** Blob used by the shadow pass (drawn translucent). */
export function makeShadow(w: number, d: number): VoxelModel {
  const m = new VoxelModel(w, d, 1);
  for (let y = 0; y < d; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2);
      const dy = (y + 0.5 - d / 2) / (d / 2);
      if (dx * dx + dy * dy <= 1) m.set(x, y, 0, C.SHADOW);
    }
  return m;
}
