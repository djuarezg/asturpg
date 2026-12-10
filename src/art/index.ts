import { SliceAtlas } from '../engine/atlas';
import { C } from '../engine/palette';
import { makeClockTower, makeHorreo, makeHouse, type HouseOpts } from './buildings';
import { HERO, makeCharacter, type Outfit } from './characters';
import { cobbleTile, dirtTile, grassTile, sandTile, shoreTile, waterTile } from './ground';
import { makeAppleTree, makeBush, makeChestnut, makeRock } from './nature';
import { makeBarrel, makeBoat, makeCrate, makeShadow, makeStall, makeTorch, makeWell } from './props';

export const GROUND_VARIANTS = 4;
export const HOUSE_VARIANTS: HouseOpts[] = [
  { tw: 2, td: 2, storeys: 2, plaster: C.PLASTER, trim: C.PAINT_G, roof: C.ROOF, balcony: true, seed: 1 },
  { tw: 2, td: 2, storeys: 2, plaster: C.OCHRE, trim: C.PAINT_B, roof: C.ROOF, balcony: true, seed: 2 },
  { tw: 2, td: 2, storeys: 3, plaster: C.PLASTER_D, trim: C.TIMBER, roof: C.ROOF_L, balcony: true, seed: 3 },
  { tw: 2, td: 2, storeys: 1, plaster: C.PLASTER, trim: C.PAINT_B, roof: C.ROOF, balcony: false, seed: 4 },
  { tw: 3, td: 2, storeys: 2, plaster: C.PLASTER, trim: C.CLOTH_R, roof: C.ROOF, balcony: true, seed: 5 },
];

export const VILLAGERS: Outfit[] = [
  { body: C.CLOTH_R, bodyTrim: C.PLASTER, legs: C.TIMBER, arms: C.PLASTER, hair: C.HAIR, dress: true },
  { body: C.CLOTH_G, bodyTrim: C.OCHRE, legs: C.TIMBER_D, arms: C.CLOTH_G, hair: C.HAIR_L },
  { body: C.PAINT_B, bodyTrim: C.PLASTER, legs: C.TIMBER, arms: C.PLASTER_D, hair: C.HAIR_L, dress: true },
];

/** Builds every model the game uses into one slice atlas. */
export function buildAtlas(size: number): SliceAtlas {
  const a = new SliceAtlas(size);
  for (let i = 0; i < GROUND_VARIANTS; i++) {
    a.add(`grass${i}`, grassTile(100 + i));
    a.add(`sand${i}`, sandTile(200 + i));
    a.add(`water${i}`, waterTile(300 + i));
    a.add(`shore${i}`, shoreTile(400 + i));
    a.add(`cobble${i}`, cobbleTile(500 + i));
    a.add(`dirt${i}`, dirtTile(600 + i));
  }
  HOUSE_VARIANTS.forEach((o, i) => a.add(`house${i}`, makeHouse(o)));
  a.add('tower', makeClockTower(7));
  a.add('horreo', makeHorreo(8));
  for (let i = 0; i < 3; i++) {
    a.add(`chestnut${i}`, makeChestnut(10 + i));
    a.add(`apple${i}`, makeAppleTree(20 + i));
    a.add(`bush${i}`, makeBush(30 + i));
    a.add(`rock${i}`, makeRock(40 + i));
  }
  a.add('barrel', makeBarrel());
  a.add('crate', makeCrate());
  a.add('torch', makeTorch());
  a.add('well', makeWell());
  a.add('stall', makeStall());
  a.add('boat0', makeBoat(C.PAINT_B));
  a.add('boat1', makeBoat(C.CLOTH_R));
  a.add('boat2', makeBoat(C.PAINT_G));
  a.add('shadow', makeShadow(14, 9));
  for (const f of [0, 1, 2] as const) a.add(`hero${f}`, makeCharacter(HERO, f));
  VILLAGERS.forEach((o, i) => a.add(`villager${i}`, makeCharacter(o, 0)));
  return a;
}
