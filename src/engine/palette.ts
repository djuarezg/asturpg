// Shared indexed palette. Models store palette indices, so any instance can be
// recoloured by choosing a palette row (a remap) without new art in the atlas.
// Index 0 is empty. Ramps run dark → light.

const HEX = {
  EMPTY: '000000',
  // grass and foliage
  G0: '2a4d2c', G1: '3a6b33', G2: '4f8a3a', G3: '6fa845', G4: '93c45a',
  L0: '1f3d24', L1: '2d5a2d', L2: '417a35', L3: '5f9a40', L4: '86b84e',
  LL0: '3d6b2a', LL1: '5a8f32', LL2: '7fb03f', LL3: 'a8cf5a',
  P0: '16302b', P1: '1f4a3c', P2: '2d6650', P3: '45836a',
  A0: '7a2e1c', A1: 'b04a22', A2: 'd9772e', A3: 'f0a948',
  // wood and bark
  B0: '2e2019', B1: '4a3426', B2: '6b4c34', B3: '8a6a4c',
  BW: 'e8e4d8', BW_D: 'b9b4a6',
  W0: '3a2418', W1: '5a3a24', W2: '7a5434', W3: '9c7448',
  // ground
  D0: '4e3a2a', D1: '6e5236', D2: '8c6c48', D3: 'a88a60',
  S0: 'b8996a', S1: 'd4b886', S2: 'e8d3a2', S3: 'f4e6c4',
  K0: '3c3a40', K1: '5c5a60', K2: '7e7b7e', K3: 'a19d98', K4: 'c4beb3',
  T0: '5a4e42', T1: '7f705e', T2: 'a3927a', T3: 'c4b59a',
  // plasters (the PL ramp is the one that building rows recolour)
  PL0: 'b8ad96', PL1: 'd8cfba', PL2: 'efe8d6',
  O0: 'b07d3a', O1: 'd6a85c', O2: 'e8c47e',
  PK0: 'a8786e', PK1: 'cf9e8e', PK2: 'e8c0b0',
  BL0: '7f98ab', BL1: 'a6bccb', BL2: 'cddce5',
  GR0: '849e7e', GR1: 'aac49e', GR2: 'cfe0c3',
  // roofs (RF is recoloured to SL for slate roofs)
  RF0: '6e2a1c', RF1: '9a3e26', RF2: 'c25a34', RF3: 'de7c4c',
  SL0: '2c3038', SL1: '434a56', SL2: '5d6676', SL3: '7d8798',
  // painted trim (window shutters, balconies)
  TR0: '23406b', TR1: '35628f',
  // water
  WA0: '173a57', WA1: '1f5878', WA2: '2e7a96', WA3: '57a3b8', FOAM: 'e4f2f4',
  // metal and gold
  M0: '3a3f47', M1: '5e6670', M2: '8d97a2', M3: 'c6ced6',
  AU0: '9a6a1e', AU1: 'd9a93a', AU2: 'f4d470',
  // cloth
  CR0: '5e1a1e', CR1: '8f2a2a', CR2: 'c04038',
  CB0: '1c2c55', CB1: '2f4f8c', CB2: '4f78b8',
  CG0: '24401f', CG1: '3f6b3a', CG2: '5f9150',
  LE0: '4a2e1c', LE1: '6e4528', LE2: '96643a',
  LI0: 'bdb49c', LI1: 'e6dfc9',
  // people and creatures
  SK0: 'a8714d', SK1: 'd39a70', SK2: 'f0c49a',
  H0: '2a1c14', H1: '5a3a22', H2: 'a0703c', H3: 'd6b06a',
  F0: '3c3c44', F1: '5e5e68', F2: '8a8a94', F3: 'b8b8c0',
  FB0: '2e2018', FB1: '4a3424', FB2: '6a4c34', TUSK: 'efe6cf',
  TG0: '3e4a24', TG1: '5e6e32', TG2: '84964a',
  EYE_W: 'f4f0e8', EYE_D: '1a1418', EYE_R: 'e83a2a',
  IRIS_B: '3f6fa8', IRIS_G: '4f7f3a', IRIS_K: '5a3a26', BLUSH: 'e8907c', LIP: 'b0584c',
  // flowers, fruit
  FL_Y: 'f0d050', FL_W: 'f4f4ec', FL_P: 'd070a0', FL_B: '6a8ad8', FL_R: 'd04040', HYD: 'b48ad8',
  APPLE: 'c0392b',
  // windows (glow at night)
  WIN: '1e2430', WIN_L: '3a4a60',
  // light
  FI0: 'e06020', FI1: 'f0a030', FI2: 'ffe27a', WHITE: 'ffffff',
  SHADOW: '1c2026',
} as const;

export type ColorName = keyof typeof HEX;
const NAMES = Object.keys(HEX) as ColorName[];

export const C = Object.fromEntries(NAMES.map((k, i) => [k, i])) as { [K in ColorName]: number };
export const PALETTE_SIZE = 256;
if (NAMES.length > PALETTE_SIZE) throw new Error('palette too large');

export const PALETTE_RGB: [number, number, number][] = NAMES.map((k) => {
  const h = HEX[k];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
});

/** Per-colour shader flags, stored in the palette texture's alpha channel. */
export const FLAG = { NONE: 0, EMISSIVE: 1, WINDOW: 2, WATER: 3 } as const;
const flags = new Uint8Array(PALETTE_SIZE);
for (const k of ['FI0', 'FI1', 'FI2', 'WHITE'] as const) flags[C[k]] = FLAG.EMISSIVE;
for (const k of ['WIN', 'WIN_L'] as const) flags[C[k]] = FLAG.WINDOW;
for (const k of ['WA0', 'WA1', 'WA2', 'WA3'] as const) flags[C[k]] = FLAG.WATER;
export const PALETTE_FLAGS = flags;

/** Colours that baked shading should leave untouched. */
export const UNSHADED = new Set<number>([C.FI0, C.FI1, C.FI2, C.WHITE]);

// ---------------------------------------------------------------------------
// Palette rows: row 0 is the identity; each further row remaps some indices.

export type Remap = Partial<Record<ColorName, ColorName>>;
const rows: Uint8Array[] = [Uint8Array.from({ length: PALETTE_SIZE }, (_, i) => i)];
const rowKeys = new Map<string, number>([['', 0]]);
let version = 1;

/** Returns the palette row for a remap, creating it on first use. */
export function paletteRow(remap: Remap): number {
  const entries = Object.entries(remap).sort(([a], [b]) => a.localeCompare(b));
  const key = entries.map(([a, b]) => `${a}:${b}`).join(',');
  const known = rowKeys.get(key);
  if (known !== undefined) return known;
  const row = Uint8Array.from({ length: PALETTE_SIZE }, (_, i) => i);
  for (const [from, to] of entries) row[C[from as ColorName]] = C[to as ColorName];
  rows.push(row);
  rowKeys.set(key, rows.length - 1);
  version++;
  return rows.length - 1;
}

/** RGBA texture data, PALETTE_SIZE wide and one row per remap. */
export function paletteTexture(): { data: Uint8Array; rows: number; version: number } {
  const data = new Uint8Array(PALETTE_SIZE * rows.length * 4);
  rows.forEach((row, r) => {
    for (let i = 0; i < PALETTE_SIZE; i++) {
      const src = row[i];
      const [cr, cg, cb] = PALETTE_RGB[src] ?? [0, 0, 0];
      const o = (r * PALETTE_SIZE + i) * 4;
      data[o] = cr;
      data[o + 1] = cg;
      data[o + 2] = cb;
      data[o + 3] = flags[src];
    }
  });
  return { data, rows: rows.length, version };
}

export function paletteVersion(): number {
  return version;
}

// Building colour schemes ----------------------------------------------------

const PLASTERS: Remap[] = [
  {},
  { PL0: 'O0', PL1: 'O1', PL2: 'O2' },
  { PL0: 'PK0', PL1: 'PK1', PL2: 'PK2' },
  { PL0: 'BL0', PL1: 'BL1', PL2: 'BL2' },
  { PL0: 'GR0', PL1: 'GR1', PL2: 'GR2' },
  { PL0: 'T1', PL1: 'T2', PL2: 'T3' }, // dressed stone
];
const ROOFS: Remap[] = [{}, { RF0: 'SL0', RF1: 'SL1', RF2: 'SL2', RF3: 'SL3' }];
const TRIMS: Remap[] = [
  {},
  { TR0: 'CG0', TR1: 'CG1' },
  { TR0: 'CR0', TR1: 'CR1' },
  { TR0: 'W1', TR1: 'W2' },
];
export const PLASTER_COUNT = PLASTERS.length;
export const PLASTER_STONE = 5;

export function buildingRow(plaster: number, roof: number, trim: number): number {
  return paletteRow({
    ...PLASTERS[plaster % PLASTERS.length],
    ...ROOFS[roof % ROOFS.length],
    ...TRIMS[trim % TRIMS.length],
  });
}
