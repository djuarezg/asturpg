import { C } from '../engine/palette';
import { hash, mulberry32 } from '../engine/rng';
import { VoxelModel } from '../engine/voxel';

/**
 * Trees are built from a trunk, branches and puffy leaf clusters. Each cluster is
 * cel-shaded on its own (lit from above and the south-east, with dithered bands),
 * which gives the stylised "cotton ball" foliage look.
 */

const R = {
  oak: [C.L0, C.L1, C.L2, C.L3, C.L4],
  light: [C.LL0, C.LL0, C.LL1, C.LL2, C.LL3],
  pine: [C.P0, C.P1, C.P2, C.P3],
  autumn: [C.A0, C.A1, C.A2, C.A3],
  grass: [C.G0, C.G1, C.G2, C.G3, C.G4],
};

function cluster(m: VoxelModel, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, ramp: number[], seed: number, accent?: { color: number; chance: number }): void {
  m.ellipsoid(
    cx, cy, cz, rx, ry, rz,
    (x, y, z) => {
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      const nz = (z + 0.5 - cz) / rz;
      if (accent && hash(x, y, z, seed + 5) < accent.chance && nz > -0.3) return accent.color;
      let l = 0.5 + nz * 0.42 + nx * 0.16 + ny * 0.1;
      l += (hash(x, y, z, seed) - 0.5) * 0.18;
      return ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor(l * ramp.length)))];
    },
    (x, y, z) => hash(x, y, z, seed + 9),
  );
}

const barkPaint = (seed: number, dark = C.B1, mid = C.B2, light = C.B3) => (x: number, y: number, z: number) => {
  const r = hash(x + y * 3, Math.floor(z / 3), seed);
  return r > 0.75 ? dark : r < 0.2 ? light : mid;
};

function trunk(m: VoxelModel, cx: number, cy: number, r0: number, r1: number, height: number, paint: (x: number, y: number, z: number) => number, lean: [number, number] = [0, 0]): void {
  for (let z = 0; z <= height; z++) {
    const t = z / height;
    const r = r0 + (r1 - r0) * t;
    m.cylinder(cx + lean[0] * t * t, cy + lean[1] * t * t, r, z, z, paint);
  }
  // root flare
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    m.line(cx, cy, 2, cx + Math.cos(a) * (r0 + 3), cy + Math.sin(a) * (r0 + 3), 0, 1.3, paint);
  }
}

function branch(m: VoxelModel, x0: number, y0: number, z0: number, a: number, len: number, rise: number, r: number, paint: (x: number, y: number, z: number) => number): [number, number, number] {
  const x1 = x0 + Math.cos(a) * len;
  const y1 = y0 + Math.sin(a) * len;
  const z1 = z0 + rise;
  m.line(x0, y0, z0, x1, y1, z1, r, paint);
  return [x1, y1, z1];
}

/** Carbayu (oak): gnarled trunk, wide spreading crown. Asturias' emblematic tree. */
export function makeOak(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 76;
  const m = new VoxelModel(W, W, 86);
  const c = W / 2;
  const bark = barkPaint(seed);
  trunk(m, c, c, 5, 3.5, 30, bark, [rnd() * 4 - 2, rnd() * 4 - 2]);
  const tips: [number, number, number][] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.8;
    tips.push(branch(m, c, c, 22 + rnd() * 8, a, 12 + rnd() * 8, 10 + rnd() * 8, 2, bark));
  }
  cluster(m, c, c, 56, 20, 20, 14, R.oak, seed);
  for (const [x, y, z] of tips) cluster(m, x, y, z + 6, 11 + rnd() * 4, 11 + rnd() * 4, 9 + rnd() * 3, R.oak, seed + 1);
  for (let i = 0; i < 4; i++) {
    const a = rnd() * Math.PI * 2;
    cluster(m, c + Math.cos(a) * 10, c + Math.sin(a) * 10, 66 + rnd() * 6, 10, 10, 8, R.oak, seed + 2);
  }
  return m;
}

/** Castaño (chestnut): round crown dotted with pale burrs. */
export function makeChestnut(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 66;
  const m = new VoxelModel(W, W, 80);
  const c = W / 2;
  const bark = barkPaint(seed, C.B0, C.B1, C.B2);
  trunk(m, c, c, 4.5, 3, 26, bark);
  for (let i = 0; i < 4; i++) branch(m, c, c, 20, (i / 4) * Math.PI * 2 + rnd(), 10, 12, 1.6, bark);
  const burr = { color: C.LL3, chance: 0.04 };
  cluster(m, c, c, 50, 19, 19, 16, R.oak, seed, burr);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd();
    cluster(m, c + Math.cos(a) * 13, c + Math.sin(a) * 13, 44 + rnd() * 14, 9 + rnd() * 3, 9 + rnd() * 3, 8, R.oak, seed + i, burr);
  }
  return m;
}

/** Haya (beech): tall smooth grey trunk, light green oval crown. */
export function makeBeech(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 56;
  const m = new VoxelModel(W, W, 98);
  const c = W / 2;
  trunk(m, c, c, 3.5, 2.5, 50, (x, y, z) => (hash(x, y, Math.floor(z / 5), seed) > 0.8 ? C.K3 : C.K2));
  for (let i = 0; i < 4; i++) branch(m, c, c, 34 + i * 4, rnd() * 6.3, 8, 10, 1.3, () => C.K2);
  cluster(m, c, c, 66, 15, 15, 24, R.light, seed);
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    cluster(m, c + Math.cos(a) * 9, c + Math.sin(a) * 9, 50 + rnd() * 34, 8 + rnd() * 3, 8 + rnd() * 3, 9, R.light, seed + i);
  }
  return m;
}

/** Stylised fir: stacked drooping tiers. */
export function makePine(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 48;
  const m = new VoxelModel(W, W, 104);
  const c = W / 2;
  trunk(m, c, c, 2.8, 1.5, 96, barkPaint(seed));
  const tiers = 6;
  for (let t = 0; t < tiers; t++) {
    const base = 16 + t * 13;
    const r = 20 - t * 2.8;
    for (let z = 0; z < 14; z++) {
      const rr = r * (1 - z / 16);
      for (let y = Math.floor(c - rr); y <= c + rr; y++)
        for (let x = Math.floor(c - rr); x <= c + rr; x++) {
          const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
          if (d > rr) continue;
          // drooping edge: outer ring dips down
          const zz = base + z - Math.max(0, (d - rr * 0.6) * 0.35);
          if (zz < 0) continue;
          const shell = d > rr - 3 || z > 11;
          if (!shell && z > 0) continue;
          const l = 0.3 + z / 20 + (x - c) / (4 * r) + (hash(x, y, z, seed) - 0.5) * 0.3;
          m.set(x, y, Math.round(zz), R.pine[Math.max(0, Math.min(3, Math.floor(l * 4)))]);
        }
    }
    if (rnd() > 0.6) m.set(Math.round(c + r * 0.7), c, base + 2, C.B2); // pine cone
  }
  m.box(c - 1, c - 1, 100, c, c, 102, C.P3);
  return m;
}

/** Abedul (birch): slender white trunks with dark marks, airy light crown. */
export function makeBirch(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 46;
  const m = new VoxelModel(W, W, 86);
  const c = W / 2;
  const birch = (x: number, y: number, z: number) => (hash(x + y, Math.floor(z / 2), seed) > 0.82 ? C.EYE_D : hash(x, y, z) > 0.6 ? C.BW_D : C.BW);
  const stems: [number, number][] = [[-3, 1], [3, -2]];
  for (const [dx, dy] of stems) {
    for (let z = 0; z < 62; z++) m.cylinder(c + dx + Math.sin(z / 14 + dx) * 1.5, c + dy, 2, z, z, birch);
  }
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * 9;
    cluster(m, c + Math.cos(a) * d, c + Math.sin(a) * d, 46 + rnd() * 30, 7 + rnd() * 3, 7 + rnd() * 3, 8, R.light, seed + i, { color: C.A3, chance: 0.02 });
  }
  return m;
}

/** Ciprés (cypress): a dark flame-shaped column. */
export function makeCypress(seed: number): VoxelModel {
  const m = new VoxelModel(26, 26, 88);
  m.box(12, 12, 0, 13, 13, 6, C.B1);
  for (let z = 4; z < 86; z++) {
    const t = (z - 4) / 82;
    const r = 9.5 * Math.sin(Math.PI * Math.pow(t, 0.75)) + 0.5;
    m.cylinder(13 + Math.sin(z / 9) * 0.7, 13, r, z, z, (x, y, zz) => {
      const l = 0.35 + (x - 13) / 30 + t * 0.4 + (hash(x, y, zz, seed) - 0.5) * 0.35;
      return R.oak[Math.max(0, Math.min(3, Math.floor(l * 4)))];
    });
  }
  return m;
}

/** Palmera: ringed curving trunk and drooping fronds (Gijón's seafront palms). */
export function makePalm(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 70;
  const m = new VoxelModel(W, W, 92);
  const c = W / 2;
  const lean = rnd() * Math.PI * 2;
  let tx = c;
  let ty = c;
  for (let z = 0; z < 74; z++) {
    const t = z / 74;
    tx = c + Math.cos(lean) * t * t * 8;
    ty = c + Math.sin(lean) * t * t * 8;
    m.cylinder(tx, ty, 3.2 - t * 0.8, z, z, z % 4 === 0 ? C.B1 : z % 4 === 1 ? C.B3 : C.B2);
  }
  const top = 74;
  cluster(m, tx, ty, top, 4, 4, 3, [C.B2, C.D2, C.D3], seed);
  for (let f = 0; f < 9; f++) {
    const a = (f / 9) * Math.PI * 2 + rnd() * 0.3;
    const len = 24 + rnd() * 6;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const x = tx + Math.cos(a) * i;
      const y = ty + Math.sin(a) * i;
      const z = top + 6 * Math.sin(t * Math.PI * 0.8) - t * t * 18;
      m.set(Math.round(x), Math.round(y), Math.round(z), C.G1);
      // leaflets on both sides
      const w = Math.round(4 * (1 - t) + 1);
      for (let s = 1; s <= w; s++)
        for (const side of [-1, 1]) {
          const lx = x - Math.sin(a) * s * side;
          const ly = y + Math.cos(a) * s * side;
          m.set(Math.round(lx), Math.round(ly), Math.round(z - s * 0.5), s === w ? C.G2 : hash(i, s, f) > 0.5 ? C.G3 : C.G4);
        }
    }
  }
  return m;
}

/** Manzano (apple tree) for the pomaradas, with red apples. */
export function makeApple(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 46;
  const m = new VoxelModel(W, W, 54);
  const c = W / 2;
  const bark = barkPaint(seed);
  trunk(m, c, c, 2.6, 2, 14, bark);
  for (let i = 0; i < 3; i++) branch(m, c, c, 12, (i / 3) * 6.28 + rnd(), 8, 9, 1.3, bark);
  const fruit = { color: C.APPLE, chance: 0.04 };
  cluster(m, c, c, 32, 14, 14, 10, R.oak, seed, fruit);
  for (let i = 0; i < 4; i++) {
    const a = rnd() * 6.28;
    cluster(m, c + Math.cos(a) * 8, c + Math.sin(a) * 8, 28 + rnd() * 8, 8, 8, 7, R.oak, seed + i, fruit);
  }
  return m;
}

/** Arce (maple) in autumn reds, for colour accents in parks. */
export function makeMaple(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const W = 60;
  const m = new VoxelModel(W, W, 76);
  const c = W / 2;
  const bark = barkPaint(seed, C.B0, C.B1, C.B2);
  trunk(m, c, c, 3.5, 2.5, 30, bark);
  for (let i = 0; i < 4; i++) branch(m, c, c, 24, (i / 4) * 6.28 + rnd(), 10, 12, 1.5, bark);
  cluster(m, c, c, 52, 17, 17, 15, R.autumn, seed);
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.28;
    cluster(m, c + Math.cos(a) * 12, c + Math.sin(a) * 12, 46 + rnd() * 14, 9, 9, 8, R.autumn, seed + i);
  }
  return m;
}

/** Hortensias: Asturian hydrangea bushes covered in blue or pink flower balls. */
export function makeHydrangea(seed: number, pink: boolean): VoxelModel {
  const rnd = mulberry32(seed);
  const m = new VoxelModel(28, 28, 18);
  cluster(m, 14, 14, 7, 12, 12, 8, R.grass, seed);
  for (let i = 0; i < 9; i++) {
    const a = rnd() * 6.28;
    const d = rnd() * 8;
    m.ellipsoid(14 + Math.cos(a) * d, 14 + Math.sin(a) * d, 10 + rnd() * 4, 3, 3, 2.5, (x, y, z) =>
      hash(x, y, z) > 0.5 ? (pink ? C.FL_P : C.FL_B) : pink ? C.PK2 : C.HYD,
    );
  }
  return m;
}

export function makeBush(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const m = new VoxelModel(24, 24, 16);
  cluster(m, 12, 12, 6, 10, 10, 7, R.grass, seed);
  for (let i = 0; i < 3; i++) cluster(m, 12 + rnd() * 8 - 4, 12 + rnd() * 8 - 4, 9, 6, 6, 5, R.grass, seed + i);
  return m;
}

export function makeFern(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const m = new VoxelModel(22, 22, 9);
  for (let f = 0; f < 7; f++) {
    const a = (f / 7) * 6.28 + rnd() * 0.4;
    for (let i = 0; i < 10; i++) {
      const z = Math.round(Math.sin((i / 10) * Math.PI) * 7);
      m.set(Math.round(11 + Math.cos(a) * i), Math.round(11 + Math.sin(a) * i), z, i > 7 ? C.G4 : C.G2);
      if (i % 2 === 0) m.set(Math.round(11 + Math.cos(a) * i - Math.sin(a)), Math.round(11 + Math.sin(a) * i + Math.cos(a)), Math.max(0, z - 1), C.G3);
    }
  }
  return m;
}

export function makeRock(seed: number): VoxelModel {
  const rnd = mulberry32(seed);
  const m = new VoxelModel(26, 22, 14);
  m.ellipsoid(13, 11, 2, 11, 9, 10, (x, y, z) => {
    const l = 0.4 + z / 18 + (hash(x, y, z, seed) - 0.5) * 0.3;
    return l > 0.8 ? C.K4 : l > 0.6 ? C.K3 : l > 0.4 ? C.K2 : C.K1;
  }, (x, y, z) => hash(x, y, z, seed));
  if (rnd() > 0.4) m.ellipsoid(10, 9, 9, 5, 4, 2, (x, y, z) => (hash(x, y, z) > 0.4 ? C.G3 : C.G2)); // moss
  return m;
}

export const TREE_SPECIES = ['oak', 'chestnut', 'beech', 'pine', 'birch', 'cypress', 'palm', 'apple', 'maple'] as const;
export type TreeSpecies = (typeof TREE_SPECIES)[number];
export const TREE_BUILDERS: Record<TreeSpecies, (seed: number) => VoxelModel> = {
  oak: makeOak,
  chestnut: makeChestnut,
  beech: makeBeech,
  pine: makePine,
  birch: makeBirch,
  cypress: makeCypress,
  palm: makePalm,
  apple: makeApple,
  maple: makeMaple,
};
/** Shadow radius per species, in voxels. */
export const TREE_SHADOW: Record<TreeSpecies, number> = {
  oak: 30, chestnut: 28, beech: 22, pine: 18, birch: 16, cypress: 9, palm: 22, apple: 18, maple: 24,
};
