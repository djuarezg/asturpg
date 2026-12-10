import { t } from '../i18n';
import { mulberry32 } from '../engine/rng';
import { Ground, World } from './world';

/**
 * Hand-built test level: a seaside plaza loosely inspired by Cimavilla.
 * Sea to the north, beach, promenade, a cobbled square with the clock tower,
 * rows of houses, an orchard and a hórreo. Replaced by OSM-generated chunks in M2.
 */
export function buildPlaza(): World {
  const W = 48;
  const H = 36;
  const w = new World(W, H);
  const rnd = mulberry32(2026);
  const H_PI = Math.PI / 2;

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let g = Ground.Grass;
      if (y <= 4) g = Ground.Water;
      else if (y === 5) g = Ground.Shore;
      else if (y <= 8) g = Ground.Sand;
      else if (y <= 12) g = Ground.Cobble;
      else if (x >= 12 && x <= 35 && y <= 27) g = Ground.Cobble;
      else if ((x === 23 || x === 24) && y >= 28) g = Ground.Dirt;
      else if ((y === 19 || y === 20) && x <= 11) g = Ground.Dirt;
      w.setGround(x, y, g);
    }

  // Beach: fishing boats.
  for (const [x, y, yaw, i] of [
    [6.5, 7.2, 0.1, 0],
    [9.5, 7.0, -0.15, 1],
    [31.5, 7.3, 0.2, 2],
    [41.5, 7.1, -0.05, 0],
  ] as const) {
    w.place(`boat${i}`, x, y, yaw);
    w.block(Math.floor(x), 6, Math.floor(x), 8);
  }

  // Promenade torches.
  for (let x = 3; x < W; x += 6) {
    w.place('torch', x + 0.5, 9.3);
    w.block(x, 9);
  }

  // North row (fronts face the square, i.e. south).
  const house = (variant: number, tx: number, ty: number, yaw: number, tw = 2, td = 2) => {
    const rot = Math.abs(Math.sin(yaw)) > 0.5;
    const fw = rot ? td : tw;
    const fh = rot ? tw : td;
    w.place(`house${variant}`, tx + fw / 2, ty + fh / 2, yaw);
    w.block(tx, ty, tx + fw - 1, ty + fh - 1);
  };
  [2, 5, 8, 14, 17, 20, 26, 29, 32, 38, 41, 44].forEach((x, i) => house(i % 4, x, 10, 0));
  w.place('tower', 24, 12);
  w.block(23, 11, 24, 12);
  // West and east rows facing the square.
  [14, 17, 20, 23].forEach((y, i) => house((i + 1) % 4, 10, y, -H_PI));
  [14, 17, 20, 23].forEach((y, i) => house((i + 2) % 4, 36, y, H_PI));
  // South row facing north, with a gap for the road out of town.
  [13, 16, 19].forEach((x, i) => house((i + 3) % 4, x, 28, Math.PI));
  house(4, 26, 28, Math.PI, 3, 2);
  [30, 33].forEach((x, i) => house(i % 4, x, 28, Math.PI));

  // Square furniture.
  w.place('well', 24, 20);
  w.block(23, 19, 24, 20);
  w.place('stall', 18, 15.45);
  w.block(17, 15, 18, 15);
  w.place('stall', 30, 15.45);
  w.block(29, 15, 30, 15);
  for (const [x, y] of [
    [12.5, 16.5],
    [12.5, 22.5],
    [35.5, 18.5],
  ]) {
    w.place('barrel', x - 0.15, y - 0.1);
    w.place('barrel', x + 0.2, y + 0.12);
    w.place('crate', x + 0.1, y - 0.3);
    w.block(Math.floor(x), Math.floor(y));
  }
  for (const [x, y] of [
    [13, 13],
    [34, 13],
    [13, 26],
    [34, 26],
  ]) {
    w.place('torch', x + 0.5, y + 0.5);
    w.block(x, y);
  }

  // Farmland west: hórreo.
  w.place('horreo', 5, 26);
  w.block(4, 25, 5, 26);

  // Pomarada (apple orchard) to the south-east.
  for (let y = 30; y < H - 1; y += 2)
    for (let x = 38; x < W - 1; x += 2) {
      w.place(`apple${Math.floor(rnd() * 3)}`, x + 0.5 + (rnd() - 0.5) * 0.4, y + 0.5 + (rnd() - 0.5) * 0.4);
      w.block(x, y);
    }

  // Chestnuts, bushes and rocks on remaining grass.
  let placed = 0;
  for (let i = 0; i < 400 && placed < 40; i++) {
    const x = Math.floor(rnd() * W);
    const y = 13 + Math.floor(rnd() * (H - 13));
    if (w.getGround(x, y) !== Ground.Grass || !w.isFree(x, y)) continue;
    if (Math.abs(x - 23.5) < 3 && y > 27) continue; // keep the road clear
    const r = rnd();
    if (r < 0.55) {
      w.place(`chestnut${Math.floor(rnd() * 3)}`, x + 0.5, y + 0.5, rnd() * 6.28);
      w.block(x, y);
    } else if (r < 0.85) {
      w.place(`bush${Math.floor(rnd() * 3)}`, x + 0.5, y + 0.5, rnd() * 6.28);
    } else {
      w.place(`rock${Math.floor(rnd() * 3)}`, x + 0.5, y + 0.5, rnd() * 6.28);
      w.block(x, y);
    }
    placed++;
  }

  // People.
  const npc = (model: string, x: number, y: number, yaw: number, key: 'pescadera' | 'labrador' | 'vendedora') => {
    w.npcs.push({ model, x: x * 32, y: y * 32, yaw, name: t(`npc_${key}_name`), line: t(`npc_${key}_line`) });
    w.block(Math.floor(x), Math.floor(y));
  };
  npc('villager0', 20.5, 18.5, 0.6, 'pescadera');
  npc('villager1', 28.5, 23.5, -2.4, 'labrador');
  npc('villager2', 18, 16.6, 0, 'vendedora');

  w.spawn = [24.5 * 32, 24.5 * 32];
  return w;
}
