import { C } from '../engine/palette';
import { hash, mulberry32 } from '../engine/rng';
import { VoxelModel } from '../engine/voxel';

const leaves = (seed: number, apples = 0) => (x: number, y: number, z: number) => {
  const r = hash(x, y, z, seed);
  if (apples && r > 1 - apples) return C.APPLE;
  const lift = z / 60;
  const t = r * 0.6 + lift * 0.6;
  return t < 0.35 ? C.LEAF_D : t > 0.72 ? C.LEAF_L : C.LEAF;
};
const bark = (seed: number) => (x: number, y: number, z: number) =>
  hash(x + y, Math.floor(z / 3), seed) > 0.6 ? C.BARK_D : C.BARK;
const rough = (seed: number) => (x: number, y: number, z: number) => hash(x, y, z, seed + 99);

/** Chestnut (castaño): thick trunk, broad lumpy crown. */
export function makeChestnut(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 48;
  const H = 64;
  const m = new VoxelModel(W, W, H);
  const c = W / 2;
  m.cylinder(c, c, 3.5, 0, 26, bark(seed));
  m.cylinder(c, c, 5, 0, 1, bark(seed));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd();
    m.line(c, c, 18 + i * 2, c + Math.cos(a) * 10, c + Math.sin(a) * 10, 32 + rnd() * 6, 1.5, bark(seed));
  }
  m.ellipsoid(c, c, 42, 15, 15, 12, leaves(seed), rough(seed));
  for (let i = 0; i < 6; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 8 + rnd() * 5;
    m.ellipsoid(c + Math.cos(a) * d, c + Math.sin(a) * d, 36 + rnd() * 12, 8 + rnd() * 3, 8 + rnd() * 3, 7, leaves(seed), rough(seed));
  }
  return m;
}

/** Apple tree for the pomaradas (cider orchards). */
export function makeAppleTree(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 36;
  const H = 42;
  const m = new VoxelModel(W, W, H);
  const c = W / 2;
  m.cylinder(c, c, 2, 0, 14, bark(seed));
  m.line(c, c, 12, c + 5, c - 3, 20, 1.2, bark(seed));
  m.line(c, c, 12, c - 5, c + 2, 20, 1.2, bark(seed));
  m.ellipsoid(c, c, 26, 12, 12, 9, leaves(seed, 0.035), rough(seed));
  for (let i = 0; i < 3; i++) {
    const a = rnd() * Math.PI * 2;
    m.ellipsoid(c + Math.cos(a) * 6, c + Math.sin(a) * 6, 24 + rnd() * 6, 7, 7, 6, leaves(seed, 0.035), rough(seed));
  }
  return m;
}

export function makeBush(seed: number): VoxelModel {
  const m = new VoxelModel(20, 20, 14);
  m.ellipsoid(10, 10, 5, 8, 8, 7, leaves(seed), rough(seed));
  return m;
}

export function makeRock(seed: number): VoxelModel {
  const m = new VoxelModel(18, 16, 10);
  m.ellipsoid(9, 8, 2, 8, 7, 7, (x, y, z) => (hash(x, y, z, seed) > 0.6 ? C.STONE_L : C.STONE), rough(seed));
  return m;
}
