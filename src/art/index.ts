import { SliceAtlas } from '../engine/atlas';
import { C } from '../engine/palette';
import { GROUND_NAMES } from '../world/format';
import { chimney, makeBellTower, makeClockTower, makeHorreo, quoin, roofPiece, ROOF_SHAPES, WALL_PIECES } from './buildings';
import { allRigs, bakeRig } from './characters';
import { makeCoin, makeDust, makeHeart, makeSlash, makeSpark } from './fx';
import {
  cobbleTile, cornerPiece, dirtTile, flowerPatch, foamEdge, forestTile, grassEdge, grassTile, grassTuft, pebbles, pierTile, plazaTile, rockTile, sandTile, waterTile,
} from './ground';
import { makeBush, makeFern, makeHydrangea, makeRock, TREE_BUILDERS, TREE_SPECIES } from './nature';
import { makeBarrel, makeBench, makeBoat, makeCart, makeCrate, makeFountain, makeLamp, makeShadow, makeStall, makeTorch, makeWell } from './props';

export const GROUND_VARIANTS = 4;
/** Ground types that get diagonal corner pieces where tiles form a staircase. */
export const CORNER_GROUNDS: readonly (typeof GROUND_NAMES)[number][] = ['grass', 'lush', 'forest', 'sand', 'dirt', 'cobble', 'plaza', 'water', 'deep'];

/** Frame counts and timing for every baked animation: ANIMS[rig][anim]. */
export const ANIMS: Record<string, Record<string, { frames: number; fps: number; loop: boolean }>> = {};
export const TREE_VARIANTS = 2;
export const SHADOW_SIZES = [10, 14, 18, 22, 26, 30];

const GROUND_BUILDERS: Record<(typeof GROUND_NAMES)[number], (seed: number) => import('../engine/voxel').VoxelModel> = {
  grass: (s) => grassTile(s),
  lush: (s) => grassTile(s, true),
  forest: forestTile,
  sand: sandTile,
  water: (s) => waterTile(s),
  deep: (s) => waterTile(s, true),
  cobble: cobbleTile,
  plaza: plazaTile,
  dirt: dirtTile,
  pier: pierTile,
  rock: rockTile,
};

/** Builds every model the game uses into one layered slice atlas. */
export function buildAtlas(onProgress?: (f: number) => void): SliceAtlas {
  const a = new SliceAtlas(2048, 24);
  GROUND_NAMES.forEach((g, gi) => {
    for (let i = 0; i < GROUND_VARIANTS; i++) a.add(`${g}${i}`, GROUND_BUILDERS[g](100 * gi + i));
  });
  for (const g of CORNER_GROUNDS) {
    const gi = GROUND_NAMES.indexOf(g);
    a.add(`corner_${g}`, cornerPiece(GROUND_BUILDERS[g](100 * gi + 7), g === 'grass' || g === 'lush' || g === 'forest', 800 + gi));
  }
  for (let i = 0; i < 3; i++) {
    a.add(`edge_grass${i}`, grassEdge(700 + i));
    a.add(`edge_foam${i}`, foamEdge(710 + i));
    a.add(`tuft${i}`, grassTuft(720 + i));
    a.add(`pebbles${i}`, pebbles(730 + i));
  }
  [C.FL_Y, C.FL_W, C.FL_P, C.FL_B, C.FL_R].forEach((c, i) => a.add(`flowers${i}`, flowerPatch(740 + i, c)));
  onProgress?.(0.1);

  TREE_SPECIES.forEach((sp) => {
    for (let v = 0; v < TREE_VARIANTS; v++) a.add(`tree_${sp}${v}`, TREE_BUILDERS[sp](1000 + v * 17 + sp.length));
  });
  for (let i = 0; i < 3; i++) {
    a.add(`bush${i}`, makeBush(30 + i));
    a.add(`boulder${i}`, makeRock(40 + i));
  }
  a.add('fern0', makeFern(50));
  a.add('fern1', makeFern(51));
  a.add('hydrangea0', makeHydrangea(60, false));
  a.add('hydrangea1', makeHydrangea(61, true));
  onProgress?.(0.35);

  for (const [name, fn] of Object.entries(WALL_PIECES)) {
    a.add(`${name}0`, fn(1));
    a.add(`${name}1`, fn(2));
  }
  a.add('quoin_stone', quoin(false));
  a.add('quoin_timber', quoin(true));
  for (const s of ROOF_SHAPES) {
    a.add(`roof_${s}_e`, roofPiece(s, true, 5));
    a.add(`roof_${s}`, roofPiece(s, false, 5));
  }
  a.add('chimney', chimney(3));
  a.add('clocktower', makeClockTower(7));
  a.add('belltower', makeBellTower(8));
  a.add('horreo', makeHorreo(9));
  onProgress?.(0.5);

  a.add('barrel', makeBarrel());
  a.add('crate0', makeCrate(0));
  a.add('crate1', makeCrate(1));
  a.add('lamp', makeLamp());
  a.add('torch', makeTorch());
  a.add('well', makeWell());
  a.add('fountain', makeFountain());
  a.add('stall', makeStall(3));
  a.add('bench', makeBench());
  a.add('cart', makeCart());
  a.add('boat0', makeBoat(C.TR1));
  a.add('boat1', makeBoat(C.CR1));
  a.add('boat2', makeBoat(C.CG1));
  for (const s of SHADOW_SIZES) a.add(`shadow${s}`, makeShadow(s * 2, Math.round(s * 1.5)));
  for (let f = 0; f < 3; f++) a.add(`slash${f}`, makeSlash(30, f));
  a.add('spark', makeSpark());
  a.add('dust', makeDust());
  a.add('coin', makeCoin());
  a.add('heart', makeHeart());
  onProgress?.(0.6);

  const rigs = allRigs();
  rigs.forEach((rig, i) => {
    for (const [name, m] of bakeRig(rig)) a.add(name, m);
    ANIMS[rig.name] = Object.fromEntries(Object.entries(rig.anims).map(([k, v]) => [k, { frames: v.frames.length, fps: v.fps, loop: v.loop }]));
    onProgress?.(0.6 + (0.4 * (i + 1)) / rigs.length);
  });
  return a;
}

/** Closest pre-baked shadow blob for a radius in voxels. */
export function shadowFor(r: number): string {
  let best = SHADOW_SIZES[0];
  for (const s of SHADOW_SIZES) if (Math.abs(s - r) < Math.abs(best - r)) best = s;
  return `shadow${best}`;
}
