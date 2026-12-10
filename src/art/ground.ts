import { C } from '../engine/palette';
import { hash, mulberry32, valueNoise } from '../engine/rng';
import { VoxelModel } from '../engine/voxel';

/** Ground tiles: 32×32 px, one slice, all seamless. */
export const TILE = 32;

function flat(fn: (x: number, y: number) => number): VoxelModel {
  const m = new VoxelModel(TILE, TILE, 1);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) m.set(x, y, 0, fn(x, y));
  return m;
}

export function grassTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 8, TILE, 11) * 0.7 + hash(x, y, seed) * 0.3;
    if (hash(x, y, seed, 7) > 0.994) return hash(x, y, seed, 8) > 0.5 ? C.FLOWER_Y : C.FLOWER_W;
    return n < 0.33 ? C.GRASS_D : n > 0.68 ? C.GRASS_L : C.GRASS;
  });
}

export function sandTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 4, TILE, 21) * 0.5 + hash(x, y, seed) * 0.5;
    return n < 0.3 ? C.SAND_D : n > 0.78 ? C.SAND_L : C.SAND;
  });
}

export function dirtTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 4, TILE, 31) * 0.6 + hash(x, y, seed) * 0.4;
    if (hash(x, y, seed, 3) > 0.985) return C.STONE;
    return n < 0.3 ? C.DIRT_D : n > 0.72 ? C.DIRT_L : C.DIRT;
  });
}

export function waterTile(seed: number): VoxelModel {
  return flat((x, y) => {
    const n = valueNoise(x, y, 8, TILE, 41);
    const wave = valueNoise(x, y * 3, 16, TILE * 3, seed);
    if (wave > 0.82 && hash(x, y, seed) > 0.4) return C.WATER_L;
    return n < 0.35 ? C.WATER_D : C.WATER;
  });
}

/** Water touching the shore: foam band along the south edge. */
export function shoreTile(seed: number): VoxelModel {
  const base = waterTile(seed);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const edge = TILE - 1 - y + valueNoise(x, 0, 8, TILE, seed) * 6;
      if (edge < 3) base.set(x, y, 0, C.FOAM);
      else if (edge < 7 && hash(x, y, seed) > 0.55) base.set(x, y, 0, C.WATER_L);
    }
  return base;
}

/** Cobblestones laid in four courses of irregular stones that wrap seamlessly. */
export function cobbleTile(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const m = new VoxelModel(TILE, TILE, 1);
  const course = 8;
  for (let row = 0; row < TILE / course; row++) {
    // split 32 px into stones of 5..9 px, then rotate the row by a random offset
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
      const col = tone < 0.3 ? C.STONE : tone < 0.75 ? C.COBBLE : C.COBBLE_L;
      for (let dy = 0; dy < course; dy++)
        for (let dx = 0; dx < w; dx++) {
          const x = (x0 + dx + shift) % TILE;
          const y = row * course + dy;
          const mortar = dy === course - 1 || dx === w - 1;
          const corner = (dy === 0 && dx === 0) || (dy === course - 2 && dx === w - 2);
          let c = mortar ? C.COBBLE_D : col;
          if (!mortar && corner) c = C.COBBLE_D;
          else if (!mortar && dy === 0) c = col === C.COBBLE_L ? C.STONE_L : C.COBBLE_L;
          m.set(x, y, 0, c);
        }
      x0 += w;
    }
  }
  return m;
}
