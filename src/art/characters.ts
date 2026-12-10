import { C } from '../engine/palette';
import { VoxelModel } from '../engine/voxel';

/**
 * Characters are 16×12×28 voxels, a bit larger than true scale so they read
 * well at 32 px per tile. Front faces +y. Frames: 0 idle, 1 and 2 walk.
 */
export interface Outfit {
  body: number;
  bodyTrim: number;
  legs: number;
  arms: number;
  hair: number;
  helmet?: number;
  cape?: number;
  dress?: boolean;
  emblem?: boolean;
  sword?: boolean;
}

export const HERO: Outfit = {
  body: C.CLOTH_B,
  bodyTrim: C.GOLD,
  legs: C.METAL,
  arms: C.METAL,
  hair: C.HAIR,
  helmet: C.METAL_L,
  cape: C.CLOTH_R,
  emblem: true,
  sword: true,
};

export function makeCharacter(o: Outfit, frame: 0 | 1 | 2): VoxelModel {
  const m = new VoxelModel(16, 12, 28);
  const step = frame === 0 ? 0 : frame === 1 ? 2 : -2;
  const cy = 6;

  // legs and boots
  if (o.dress) {
    for (let z = 0; z <= 11; z++) {
      const r = 4.5 - z * 0.12;
      m.box(Math.round(8 - r), Math.round(cy - r * 0.7), z, Math.round(7 + r), Math.round(cy - 1 + r * 0.7), z, z === 0 ? C.TIMBER_D : o.body);
    }
  } else {
    m.box(5, cy - 1 + step, 0, 7, cy + 1 + step, 9, (_x, _y, z) => (z < 3 ? C.TIMBER_D : o.legs));
    m.box(9, cy - 1 - step, 0, 11, cy + 1 - step, 9, (_x, _y, z) => (z < 3 ? C.TIMBER_D : o.legs));
  }
  // torso
  m.box(4, cy - 2, 10, 12, cy + 2, 19, o.arms);
  m.box(5, cy - 2, 9, 11, cy + 2, 19, o.body); // tabard
  m.box(4, cy - 2, 10, 12, cy + 2, 10, C.TIMBER_D); // belt
  m.set(8, cy + 2, 10, C.GOLD);
  if (o.emblem) {
    // gold cross on the chest
    m.box(8, cy + 2, 12, 8, cy + 2, 17, o.bodyTrim);
    m.box(6, cy + 2, 15, 10, cy + 2, 15, o.bodyTrim);
  } else {
    m.box(5, cy + 2, 18, 11, cy + 2, 19, o.bodyTrim);
  }
  // arms swing opposite to legs
  for (const [x, s] of [[2, -step], [13, step]] as const) {
    m.box(x, cy - 1 + s, 12, x + 1, cy + 1 + s, 19, o.arms);
    m.box(x, cy - 1 + s, 11, x + 1, cy + 1 + s, 11, C.SKIN);
  }
  if (o.sword) {
    const s = step;
    m.box(14, cy + s, 2, 14, cy + s, 10, C.METAL_L);
    m.box(13, cy + s, 11, 15, cy + s, 11, C.GOLD);
  }
  // head
  m.box(5, cy - 2, 20, 11, cy + 2, 25, C.SKIN);
  m.set(6, cy + 2, 23, C.WINDOW);
  m.set(10, cy + 2, 23, C.WINDOW);
  m.set(8, cy + 2, 22, C.SKIN_D);
  if (o.helmet) {
    m.box(5, cy - 2, 25, 11, cy + 2, 27, o.helmet);
    m.box(5, cy - 2, 20, 11, cy - 2, 25, o.helmet);
    m.box(8, cy + 2, 21, 8, cy + 2, 25, o.helmet); // nasal guard
  } else {
    m.box(5, cy - 2, 25, 11, cy + 2, 26, o.hair);
    m.box(5, cy - 2, 18, 11, cy - 2, 25, o.hair);
  }
  if (o.cape) m.box(4, cy - 3, 7, 12, cy - 3, 19, (_x, _y, z) => (z < 7 + Math.abs(step) ? -1 : o.cape!));
  return m;
}
