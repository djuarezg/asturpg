// The game's single shared palette. Index 0 is "empty" (transparent).
// Kept small and muted: Atlantic greens, wet stone, red clay roofs, sea blues.

const HEX: Record<string, string> = {
  EMPTY: '000000',
  GRASS_D: '3b6b35',
  GRASS: '4f8a3f',
  GRASS_L: '6da84d',
  FLOWER_Y: 'e8cf4a',
  FLOWER_W: 'eef0e6',
  DIRT_D: '5e4430',
  DIRT: '7a5a3a',
  DIRT_L: '96734b',
  SAND_D: 'c2a877',
  SAND: 'd9c38f',
  SAND_L: 'e9d9ab',
  COBBLE_D: '4a484d',
  COBBLE: '7d7a7c',
  COBBLE_L: '9e9a96',
  STONE_D: '5f574d',
  STONE: '8f8576',
  STONE_L: 'b3a894',
  PLASTER: 'e6dfcf',
  PLASTER_D: 'c9bfa9',
  OCHRE: 'd6a85c',
  TIMBER_D: '4a3020',
  TIMBER: '6e4a2e',
  TIMBER_L: '8c6440',
  ROOF_D: '8a3b26',
  ROOF: 'b04e30',
  ROOF_L: 'cc6a44',
  SLATE: '4b5360',
  SLATE_L: '66707e',
  WATER_D: '1f4d6b',
  WATER: '2d6e8e',
  WATER_L: '4f95b0',
  FOAM: 'dfeef2',
  LEAF_D: '2c5a2a',
  LEAF: '3e7a35',
  LEAF_L: '5c9a45',
  BARK_D: '3e2c20',
  BARK: '5a4030',
  METAL_D: '4c535b',
  METAL: '6f7780',
  METAL_L: 'aab4bd',
  CLOTH_R: '9c2f2f',
  CLOTH_B: '2f4f8c',
  CLOTH_G: '3f6b3a',
  SKIN: 'e0b48c',
  SKIN_D: 'b9875f',
  HAIR: '3a2a1e',
  HAIR_L: 'a0703c',
  GOLD: 'd9a93a',
  WINDOW: '262b36',
  PAINT_G: '3f7a5a',
  PAINT_B: '35628f',
  APPLE: 'c0392b',
  FIRE: 'f0a030',
  FIRE_L: 'ffe27a',
  SHADOW: '1c2026',
};

export const C = Object.fromEntries(Object.keys(HEX).map((k, i) => [k, i])) as {
  [K in keyof typeof HEX]: number;
};

export const PALETTE_RGB: [number, number, number][] = Object.values(HEX).map((h) => [
  parseInt(h.slice(0, 2), 16),
  parseInt(h.slice(2, 4), 16),
  parseInt(h.slice(4, 6), 16),
]);

/** Colours that should never be darkened by baked shading (light sources). */
export const EMISSIVE = new Set<number>([C.FIRE, C.FIRE_L]);
