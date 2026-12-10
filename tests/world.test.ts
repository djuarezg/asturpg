import { describe, expect, it } from 'vitest';
import { GROUND, STYLE, type MapMeta } from '../src/world/format';
import { WorldMap } from '../src/world/map';

function tinyWorld(): WorldMap {
  const w = 12;
  const h = 10;
  const bin = new Uint8Array(w * h * 3);
  const ids = new Uint16Array(w * h);
  bin.fill(GROUND.GRASS, 0, w * h);
  // a 6×5 building at (2,2)
  for (let y = 2; y < 7; y++) for (let x = 2; x < 8; x++) ids[y * w + x] = 1;
  // a strip of water on the right
  for (let y = 0; y < h; y++) bin[y * w + 11] = GROUND.WATER;
  bin.set(new Uint8Array(ids.buffer), w * h);
  const meta: MapMeta = {
    version: 1, name: 't', w, h, metresPerTile: 4, origin: [0, 0], degPerTile: [1, 1], source: '',
    buildings: [[2, STYLE.HOUSE, 0, 0, 0]], trees: [[9.5, 8.5, 0]], props: [], spawns: [], pois: [[1, 1, 'Plaza', 5]], start: [1, 1],
  };
  return new WorldMap(meta, bin);
}

describe('WorldMap', () => {
  const W = tinyWorld();

  it('blocks buildings, water and trees', () => {
    expect(W.isFree(0, 0)).toBe(true);
    expect(W.isFree(3, 3)).toBe(false);
    expect(W.isFree(11, 0)).toBe(false);
    expect(W.isFree(9, 8)).toBe(false);
    expect(W.isFree(-1, 0)).toBe(false);
  });

  it('computes roof levels from the footprint edge', () => {
    const lvl = (x: number, y: number) => W.roofLevel[y * W.w + x];
    expect(lvl(2, 2)).toBe(1);
    expect(lvl(3, 3)).toBe(2);
    expect(lvl(4, 4)).toBe(3);
    expect(lvl(0, 0)).toBe(0);
  });

  it('slides along walls', () => {
    // moving diagonally into the building's west wall keeps the y motion
    const [x, y] = W.move(1.5 * 32, 4 * 32, 20, 10, 6);
    expect(x).toBe(1.5 * 32);
    expect(y).toBe(4 * 32 + 10);
  });

  it('finds free tiles and names places', () => {
    expect(W.nearestFree(4, 4)).not.toBeNull();
    expect(W.placeName(2, 1)).toBe('Plaza');
    expect(W.placeName(11, 9)).toBe('');
  });

  it('checks line of sight', () => {
    expect(W.clearPath(16, 16, 16, 9 * 32)).toBe(true);
    expect(W.clearPath(16, 4 * 32, 9 * 32, 4 * 32)).toBe(false);
  });
});

describe('generated Gijón map', async () => {
  const { readFileSync } = await import('node:fs');
  const { gunzipSync } = await import('node:zlib');
  const meta = JSON.parse(readFileSync('public/world/gijon.json', 'utf8')) as MapMeta;
  const W = new WorldMap(meta, new Uint8Array(gunzipSync(readFileSync('public/world/gijon.bin'))));

  it('starts the hero on a free tile in the Plaza Mayor', () => {
    expect(W.isFree(Math.floor(meta.start[0]), Math.floor(meta.start[1]))).toBe(true);
    expect(W.placeName(meta.start[0], meta.start[1])).toBe('Plaza Mayor');
  });

  it('has sea, beach, buildings and trees in sensible amounts', () => {
    let sea = 0;
    let sand = 0;
    let built = 0;
    for (let i = 0; i < W.w * W.h; i++) {
      if (W.ground[i] === GROUND.WATER || W.ground[i] === GROUND.DEEP) sea++;
      if (W.ground[i] === GROUND.SAND) sand++;
      if (W.building[i]) built++;
    }
    const n = W.w * W.h;
    expect(sea / n).toBeGreaterThan(0.1);
    expect(sea / n).toBeLessThan(0.5);
    expect(sand).toBeGreaterThan(1000);
    expect(built / n).toBeGreaterThan(0.1);
    expect(meta.buildings.length).toBeGreaterThan(3000);
    expect(meta.trees.length).toBeGreaterThan(1000);
    expect(new Set(meta.spawns.map((s) => s[2]))).toEqual(new Set(['trasgu', 'wolf', 'boar', 'bandit']));
  });
});
