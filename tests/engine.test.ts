import { describe, expect, it } from 'vitest';
import { SliceAtlas } from '../src/engine/atlas';
import { C } from '../src/engine/palette';
import { valueNoise } from '../src/engine/rng';
import { VoxelModel } from '../src/engine/voxel';
import { buildAtlas } from '../src/art';
import { World } from '../src/game/world';

describe('SliceAtlas', () => {
  it('stores only non-empty slices with pixel-exact UVs', () => {
    const m = new VoxelModel(4, 3, 5);
    m.box(0, 0, 0, 3, 2, 0, C.STONE);
    m.set(1, 1, 3, C.GOLD);
    const a = new SliceAtlas(64);
    const s = a.add('t', m);
    expect(Array.from(s.sliceZ)).toEqual([0, 3]);
    const [u0, v0, u1, v1] = s.sliceUV;
    expect((u1 - u0) * 64).toBeCloseTo(4);
    expect((v1 - v0) * 64).toBeCloseTo(3);
  });

  it('throws when full instead of overlapping', () => {
    const a = new SliceAtlas(16);
    const m = new VoxelModel(10, 10, 4).box(0, 0, 0, 9, 9, 3, C.STONE);
    expect(() => a.add('big', m)).toThrow(/full/);
  });

  it('fits the whole game art set into a 4096 atlas', () => {
    const a = buildAtlas(4096);
    expect(a.usage).toBeLessThan(1);
    expect(a.models.size).toBeGreaterThan(40);
  });
});

describe('valueNoise', () => {
  it('is seamless across the period', () => {
    for (let y = 0; y < 32; y += 3) expect(valueNoise(0, y, 8, 32, 5)).toBeCloseTo(valueNoise(32, y, 8, 32, 5));
  });
});

describe('World collision', () => {
  it('slides along blocked tiles and keeps out of them', () => {
    const w = new World(4, 4);
    w.block(2, 0, 2, 3);
    const [x, y] = w.move(48, 48, 40, 10, 6);
    expect(x).toBe(48); // wall at x = 64..96 blocks the x step
    expect(y).toBe(58); // still slides in y
    expect(w.collides(16, 16, 6)).toBe(false);
    expect(w.collides(-1, 16, 6)).toBe(true); // outside the map counts as blocked
  });
});
