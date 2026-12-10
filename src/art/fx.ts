import { C } from '../engine/palette';
import { VoxelModel } from '../engine/voxel';

/** Horizontal sword-slash arc, drawn flat at hand height in front of the attacker. */
export function makeSlash(radius: number, frame: number): VoxelModel {
  const S = radius * 2 + 4;
  const m = new VoxelModel(S, S, 3);
  const c = S / 2;
  // arc sweeps from right-front to left-front; later frames show the tail
  const a0 = -0.3 - frame * 0.7;
  const a1 = a0 + 1.6;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dx, dy); // 0 = forward (+y)
      if (ang < -a1 || ang > -a0) continue;
      const t = (ang + a1) / (a1 - a0); // 0..1 along the arc
      const width = 2 + 5 * Math.sin(t * Math.PI);
      if (r > radius || r < radius - width) continue;
      const edge = r > radius - 1.5;
      m.set(x, y, 1, edge ? C.WHITE : t > 0.5 ? C.FI2 : C.M3);
      if (edge) m.set(x, y, 2, C.WHITE);
    }
  return m;
}

export function makeSpark(): VoxelModel {
  const m = new VoxelModel(3, 3, 3);
  m.box(1, 1, 0, 1, 1, 2, C.FI2);
  m.set(0, 1, 1, C.WHITE);
  m.set(2, 1, 1, C.WHITE);
  m.set(1, 0, 1, C.WHITE);
  m.set(1, 2, 1, C.WHITE);
  return m;
}

export function makeDust(): VoxelModel {
  const m = new VoxelModel(6, 6, 4);
  m.ellipsoid(3, 3, 2, 3, 3, 2, (x, y, z) => ((x + y + z) % 2 ? C.K4 : C.S3));
  return m;
}

export function makeCoin(): VoxelModel {
  const m = new VoxelModel(8, 3, 8);
  for (let z = 0; z < 8; z++)
    for (let x = 0; x < 8; x++) {
      const d = Math.hypot(x + 0.5 - 4, z + 0.5 - 4);
      if (d > 4) continue;
      m.set(x, 1, z, d > 3 ? C.AU0 : C.AU1);
      if (d < 3) m.set(x, 0, z, (x === 4 && z > 1 && z < 6) || (z === 4 && x > 2 && x < 6) ? C.AU2 : C.AU1);
      m.set(x, 2, z, d > 3 ? C.AU0 : C.AU1);
    }
  return m;
}

/** Small red heart that restores health. */
export function makeHeart(): VoxelModel {
  const m = new VoxelModel(9, 3, 9);
  const rows = ['.XX.XX...', 'XXXXXXX..', 'XXXXXXX..', '.XXXXX...', '..XXX....', '...X.....'];
  rows.forEach((row, r) => [...row].forEach((ch, x) => ch === 'X' && [0, 1, 2].forEach((y) => m.set(x + 1, y, 8 - r, r === 0 && y === 1 ? C.FL_P : C.CR2))));
  return m;
}
