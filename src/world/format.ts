// Shared between the map generator (tools/mapgen) and the game. Plain constants only,
// so Node can run the generator with type stripping.

export const GROUND = {
  GRASS: 0,
  LUSH: 1,
  FOREST: 2,
  SAND: 3,
  WATER: 4,
  DEEP: 5,
  COBBLE: 6,
  PLAZA: 7,
  DIRT: 8,
  PIER: 9,
  ROCK: 10,
} as const;
export type GroundId = (typeof GROUND)[keyof typeof GROUND];
export const GROUND_NAMES = ['grass', 'lush', 'forest', 'sand', 'water', 'deep', 'cobble', 'plaza', 'dirt', 'pier', 'rock'] as const;
export const isWater = (g: number) => g === GROUND.WATER || g === GROUND.DEEP;

export const STYLE = { HOUSE: 0, STONE: 1, CHURCH: 2, SHED: 3, FISHER: 4, LANDMARK: 5 } as const;

/** One building: storeys, style, plaster scheme, roof material (0 clay, 1 slate), trim scheme. */
export type BuildingMeta = [storeys: number, style: number, plaster: number, roof: number, trim: number];

export type TreeSpot = [x: number, y: number, species: number];
export type PropSpot = [x: number, y: number, kind: string, yaw: number];
export type SpawnSpot = [x: number, y: number, kind: string];
export type Poi = [x: number, y: number, name: string, radius: number];

export interface MapMeta {
  version: 1;
  name: string;
  w: number;
  h: number;
  metresPerTile: number;
  /** [west, north] lon/lat of tile (0,0) and degrees per tile in each axis. */
  origin: [number, number];
  degPerTile: [number, number];
  source: string;
  buildings: BuildingMeta[];
  trees: TreeSpot[];
  props: PropSpot[];
  spawns: SpawnSpot[];
  pois: Poi[];
  start: [number, number];
}
