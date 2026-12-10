import { describe, expect, it } from 'vitest';
import { SliceAtlas, SLICE_STRIDE } from '../src/engine/atlas';
import { buildingRow, C, paletteRow } from '../src/engine/palette';
import { bake, type Part } from '../src/engine/rig';
import { hash, mulberry32 } from '../src/engine/rng';
import { VoxelModel } from '../src/engine/voxel';

describe('rng', () => {
  it('is deterministic', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
    expect(hash(1, 2, 3)).toBe(hash(1, 2, 3));
    expect(hash(1, 2, 3)).not.toBe(hash(3, 2, 1));
  });
});

describe('palette', () => {
  it('reuses rows for equal remaps', () => {
    const a = paletteRow({ CR0: 'CB0', CR1: 'CB1' });
    const b = paletteRow({ CR1: 'CB1', CR0: 'CB0' });
    expect(a).toBe(b);
    expect(a).toBeGreaterThan(0);
  });
  it('gives buildings distinct rows', () => {
    expect(buildingRow(0, 0, 0)).not.toBe(buildingRow(1, 1, 2));
  });
});

describe('atlas', () => {
  it('crops each slice to its content and skips empty ones', () => {
    const m = new VoxelModel(16, 16, 4);
    m.box(4, 4, 0, 7, 9, 0, C.W1);
    m.box(2, 2, 2, 3, 3, 2, C.W1);
    const atlas = new SliceAtlas(256, 1);
    const sm = atlas.add('box', m);
    expect(sm.count).toBe(2);
    // first slice: 4×6 texels centred at (6, 7) relative to model centre (8, 8)
    expect(sm.slice[0]).toBe(0);
    expect(sm.slice[2]).toBeCloseTo(6 - 8);
    expect(sm.slice[3]).toBeCloseTo(7 - 8);
    expect(sm.slice[4]).toBeCloseTo(2);
    expect(sm.slice[5]).toBeCloseTo(3);
    expect(sm.slice[SLICE_STRIDE]).toBe(2);
    expect(() => atlas.add('box', m)).toThrow();
  });
});

describe('rig', () => {
  it('rotates a hanging limb forward with positive rx', () => {
    const limb = new VoxelModel(3, 3, 10);
    limb.box(0, 0, 0, 2, 2, 9, C.W1);
    const parts: Part[] = [{ name: 'arm', model: limb, pivot: [1, 1, 9], at: [10, 10, 15] }];
    const rest = bake(parts, {}, 21, 21, 20);
    const swung = bake(parts, { arm: { r: [Math.PI / 2, 0, 0] } }, 21, 21, 20);
    const count = (m: VoxelModel) => {
      let n = 0;
      for (let z = 0; z < m.h; z++) for (let y = 0; y < m.d; y++) for (let x = 0; x < m.w; x++) if (m.get(x, y, z)) n++;
      return n;
    };
    expect(count(rest)).toBe(90);
    // hanging down at rest, pointing towards +y after the swing
    expect(rest.get(10, 10, 6)).toBeTruthy();
    expect(swung.get(10, 10, 6)).toBeFalsy();
    expect(swung.get(10, 16, 15)).toBeTruthy();
  });
});

describe('voxel shapes', () => {
  it('fills a tapered capsule wider at the start', () => {
    const m = new VoxelModel(12, 12, 20);
    m.capsule(6, 6, 2, 6, 6, 17, 4, 1.5, C.W1);
    const width = (z: number) => {
      let n = 0;
      for (let x = 0; x < 12; x++) if (m.get(x, 6, z)) n++;
      return n;
    };
    expect(width(3)).toBeGreaterThan(width(16));
    expect(m.get(6, 6, 10)).toBe(C.W1);
  });
  it('paints the front surface of a sphere', () => {
    const m = new VoxelModel(10, 10, 10);
    m.ellipsoid(5, 5, 5, 4, 4, 4, C.W1);
    const y = m.front(5, 5, C.EYE_D);
    expect(y).toBe(8);
    expect(m.get(5, 8, 5)).toBe(C.EYE_D);
    expect(m.front(0, 0, C.EYE_D)).toBe(-1);
  });
});
