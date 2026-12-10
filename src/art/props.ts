import { C } from '../engine/palette';
import { hash } from '../engine/rng';
import { VoxelModel } from '../engine/voxel';

export function makeBarrel(): VoxelModel {
  const m = new VoxelModel(12, 12, 14);
  m.cylinder(6, 6, 5, 0, 13, (x, _y, z) => {
    if (z === 2 || z === 11) return C.METAL_D;
    if (z === 13) return C.TIMBER_D;
    return x % 3 === 0 ? C.TIMBER_D : C.TIMBER;
  });
  m.cylinder(6, 6, 5.6, 6, 7, C.TIMBER);
  return m;
}

export function makeCrate(): VoxelModel {
  const m = new VoxelModel(12, 12, 11);
  m.box(1, 1, 0, 10, 10, 10, (x, y, z) => {
    const edge = [x === 1 || x === 10, y === 1 || y === 10, z === 0 || z === 10].filter(Boolean).length >= 2;
    return edge ? C.TIMBER_D : (x + z) % 4 === 0 ? C.TIMBER_D : C.TIMBER_L;
  });
  return m;
}

/** Torch post: wooden pole topped by an iron brazier. */
export function makeTorch(): VoxelModel {
  const m = new VoxelModel(10, 10, 40);
  m.box(4, 4, 0, 5, 5, 30, C.TIMBER_D);
  m.box(3, 3, 0, 6, 6, 1, C.STONE);
  m.cylinder(5, 5, 4, 31, 33, C.METAL_D);
  m.cylinder(5, 5, 3, 34, 35, C.FIRE);
  m.cylinder(5, 5, 2, 36, 37, C.FIRE_L);
  m.box(4, 5, 38, 5, 5, 39, C.FIRE_L);
  return m;
}

/** Village well with a little tile roof. */
export function makeWell(): VoxelModel {
  const m = new VoxelModel(34, 34, 44);
  m.cylinder(17, 17, 12, 0, 12, (x, y, z) => (hash(Math.floor((x + y) / 4), Math.floor(z / 3)) > 0.5 ? C.STONE_L : C.STONE));
  for (let z = 0; z <= 12; z++)
    for (let y = 8; y < 26; y++) for (let x = 8; x < 26; x++) if (Math.hypot(x + 0.5 - 17, y + 0.5 - 17) < 9) m.set(x, y, z, z < 10 ? C.WATER_D : 0);
  m.box(5, 16, 12, 6, 17, 34, C.TIMBER_D);
  m.box(27, 16, 12, 28, 17, 34, C.TIMBER_D);
  m.box(5, 16, 28, 28, 17, 28, C.TIMBER);
  m.box(16, 16, 20, 17, 17, 27, C.METAL); // rope
  m.box(15, 15, 17, 18, 18, 20, C.TIMBER); // bucket
  for (let i = 0; i < 8; i++) m.box(2 + i, 6, 35 + i, 31 - i, 27, 35 + i, (x, y) => ((x + y) % 3 === 0 ? C.ROOF_D : C.ROOF));
  return m;
}

/** Market stall with a striped awning and a counter of apples and fish. */
export function makeStall(): VoxelModel {
  const m = new VoxelModel(48, 28, 36);
  for (const x of [3, 44]) for (const y of [4, 23]) m.box(x, y, 0, x + 1, y + 1, 28, C.TIMBER_D);
  m.box(3, 18, 10, 45, 24, 12, C.TIMBER);
  m.box(3, 18, 0, 45, 18, 9, C.TIMBER_D);
  for (let x = 5; x < 43; x++)
    for (let y = 19; y < 24; y++) {
      if (x < 24) m.set(x, y, 13, hash(x, y) > 0.3 ? C.APPLE : C.LEAF);
      else if ((x + y) % 4 === 0) m.set(x, y, 13, C.METAL_L);
    }
  for (let i = 0; i < 6; i++)
    m.box(1, 2 + i * 4, 29 + Math.min(i, 5 - i), 46, 5 + i * 4, 29 + Math.min(i, 5 - i), (x) =>
      Math.floor(x / 6) % 2 ? C.CLOTH_R : C.PLASTER,
    );
  return m;
}

/** Small fishing boat (lancha) pulled up on the sand. Bow points -y. */
export function makeBoat(paint: number): VoxelModel {
  const W = 20;
  const D = 48;
  const m = new VoxelModel(W, D, 14);
  for (let z = 0; z < 10; z++)
    for (let y = 0; y < D; y++) {
      const t = (y - D * 0.55) / (D * 0.5);
      const half = 8.5 * Math.sqrt(Math.max(0, 1 - t * t)) * (0.55 + 0.45 * (z / 9));
      for (let x = 0; x < W; x++) {
        const dx = Math.abs(x + 0.5 - W / 2);
        if (dx > half) continue;
        const shell = dx > half - 1.5 || z === 0;
        if (!shell && z > 1) continue;
        m.set(x, y, z, z >= 7 ? paint : z === 6 ? C.PLASTER : z <= 1 && !shell ? C.TIMBER_D : C.TIMBER);
      }
    }
  for (const y of [16, 30]) m.box(3, y, 6, 16, y + 2, 6, C.TIMBER_L);
  m.box(9, 3, 10, 10, 6, 12, paint); // stem post
  return m;
}

/** Dithered blob shadow for characters. */
export function makeShadow(w: number, d: number): VoxelModel {
  const m = new VoxelModel(w, d, 1);
  for (let y = 0; y < d; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2);
      const dy = (y + 0.5 - d / 2) / (d / 2);
      if (dx * dx + dy * dy <= 1 && (x + y) % 2 === 0) m.set(x, y, 0, C.SHADOW);
    }
  return m;
}
