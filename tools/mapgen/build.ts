// Turns the cached OSM extract into the game map: a tile grid (ground + building ids),
// building metadata, trees, props, enemy spawns and named places.
// Map data © OpenStreetMap contributors, ODbL. Usage: node tools/mapgen/build.ts
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { BBOX, METRES_PER_TILE } from './config.ts';
import { GROUND, STYLE, type BuildingMeta, type MapMeta, type PropSpot, type SpawnSpot, type TreeSpot, type Poi } from '../../src/world/format.ts';

type Tags = Record<string, string>;
interface LatLon { lat: number; lon: number }
interface El {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Tags;
  geometry?: (LatLon | null)[];
  members?: { type: string; role: string; geometry?: (LatLon | null)[] }[];
}

const osm = JSON.parse(readFileSync(new URL('./cache/gijon.osm.json', import.meta.url), 'utf8'));
const elements: El[] = osm.elements;
const [S, Wd, N, E] = BBOX;
const lat0 = (S + N) / 2;
const mLon = 111320 * Math.cos((lat0 * Math.PI) / 180);
const mLat = 111132;
const W = Math.ceil(((E - Wd) * mLon) / METRES_PER_TILE);
const H = Math.ceil(((N - S) * mLat) / METRES_PER_TILE);
console.log(`grid ${W}×${H} tiles at ${METRES_PER_TILE} m`);
/** Lengths below were tuned at 4 m per tile; K converts them, K² converts per-tile rates. */
const K = 4 / METRES_PER_TILE;
const AREA = 1 / (K * K);

type Pt = [number, number];
const proj = (p: LatLon): Pt => [((p.lon - Wd) * mLon) / METRES_PER_TILE, ((N - p.lat) * mLat) / METRES_PER_TILE];

const ground = new Uint8Array(W * H).fill(GROUND.GRASS);
const bid = new Uint16Array(W * H);
const idx = (x: number, y: number) => y * W + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;

// Geometry helpers -----------------------------------------------------------------

function line(g: (LatLon | null)[] | undefined): Pt[] {
  return (g ?? []).filter((p): p is LatLon => !!p).map(proj);
}

/** Joins open member ways into closed rings. */
function rings(el: El): Pt[][] {
  if (el.type === 'way') return [line(el.geometry)];
  const parts = (el.members ?? []).filter((m) => m.type === 'way' && m.geometry).map((m) => line(m.geometry));
  const out: Pt[][] = [];
  const open = parts.filter((p) => p.length > 1);
  const same = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
  while (open.length) {
    let ring = open.shift()!;
    let grew = true;
    while (!same(ring[0], ring[ring.length - 1]) && grew) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const p = open[i];
        const end = ring[ring.length - 1];
        if (same(end, p[0])) ring = ring.concat(p.slice(1));
        else if (same(end, p[p.length - 1])) ring = ring.concat([...p].reverse().slice(1));
        else continue;
        open.splice(i, 1);
        grew = true;
        break;
      }
    }
    out.push(ring);
  }
  return out;
}

/** Even-odd scanline fill at tile centres. Calls fn for each covered tile. */
function fillPolygon(rs: Pt[][], fn: (x: number, y: number) => void): number {
  let n = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const r of rs) for (const p of r) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++) {
    const cy = y + 0.5;
    const xs: number[] = [];
    for (const r of rs)
      for (let i = 0; i < r.length - 1; i++) {
        const [x1, y1] = r[i];
        const [x2, y2] = r[i + 1];
        if ((y1 <= cy && y2 > cy) || (y2 <= cy && y1 > cy)) xs.push(x1 + ((cy - y1) / (y2 - y1)) * (x2 - x1));
      }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2)
      for (let x = Math.max(0, Math.ceil(xs[i] - 0.5)); x <= Math.min(W - 1, Math.floor(xs[i + 1] - 0.5)); x++) {
        fn(x, y);
        n++;
      }
  }
  return n;
}

/** Tiles within `half` of a polyline; fn also gets the signed side (+ right of travel). */
function strokeLine(pts: Pt[], half: number, fn: (x: number, y: number, side: number) => void): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-9;
    for (let y = Math.floor(Math.min(ay, by) - half - 1); y <= Math.ceil(Math.max(ay, by) + half + 1); y++)
      for (let x = Math.floor(Math.min(ax, bx) - half - 1); x <= Math.ceil(Math.max(ax, bx) + half + 1); x++) {
        if (!inside(x, y)) continue;
        const px = x + 0.5 - ax;
        const py = y + 0.5 - ay;
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
        const ex = px - t * dx;
        const ey = py - t * dy;
        if (ex * ex + ey * ey <= half * half) fn(x, y, dx * py - dy * px);
      }
  }
}

const centroid = (rs: Pt[][]): Pt => {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const p of rs[0] ?? []) {
    sx += p[0];
    sy += p[1];
    n++;
  }
  return n ? [sx / n, sy / n] : [0, 0];
};

const isArea = (el: El) => el.type === 'relation' || (el.geometry && el.geometry.length > 3 && JSON.stringify(el.geometry[0]) === JSON.stringify(el.geometry[el.geometry.length - 1]));

// 1. Land use --------------------------------------------------------------------------

const zone = new Uint8Array(W * H); // 0 none, 1 park, 2 wood, 3 garden, 4 waste, 5 scrub
const ZONE = { PARK: 1, WOOD: 2, GARDEN: 3, WASTE: 4, SCRUB: 5 };
const landuse: [El, number, number][] = [];
for (const el of elements) {
  const t = el.tags ?? {};
  if (!isArea(el)) continue;
  if (t.landuse === 'forest' || t.natural === 'wood') landuse.push([el, GROUND.FOREST, ZONE.WOOD]);
  else if (t.natural === 'scrub' || t.natural === 'heath') landuse.push([el, GROUND.GRASS, ZONE.SCRUB]);
  else if (t.leisure === 'park') landuse.push([el, GROUND.GRASS, ZONE.PARK]);
  else if (t.leisure === 'garden' || t.landuse === 'grass' || t.landuse === 'meadow' || t.landuse === 'village_green') landuse.push([el, GROUND.LUSH, ZONE.GARDEN]);
  else if (['brownfield', 'construction', 'industrial', 'railway', 'greenfield'].includes(t.landuse ?? '')) landuse.push([el, GROUND.DIRT, ZONE.WASTE]);
  else if (t.amenity === 'parking' || t.leisure === 'pitch' || t.leisure === 'playground' || t.leisure === 'track') landuse.push([el, GROUND.DIRT, 0]);
  else if (t.amenity === 'marketplace' || t.place === 'square') landuse.push([el, GROUND.PLAZA, 0]);
}
for (const [el, g, z] of landuse)
  fillPolygon(rings(el), (x, y) => {
    ground[idx(x, y)] = g;
    if (z) zone[idx(x, y)] = z;
  });

// 2. Streets ---------------------------------------------------------------------------

const ROAD_WIDTH: Record<string, [number, number]> = {
  motorway: [4, GROUND.COBBLE], trunk: [4, GROUND.COBBLE], primary: [3.5, GROUND.COBBLE], secondary: [3.2, GROUND.COBBLE],
  tertiary: [3, GROUND.COBBLE], residential: [2.4, GROUND.COBBLE], unclassified: [2.2, GROUND.COBBLE], living_street: [2.2, GROUND.COBBLE],
  pedestrian: [2.4, GROUND.PLAZA], service: [1.6, GROUND.DIRT], footway: [1.1, GROUND.COBBLE], steps: [1.1, GROUND.PLAZA],
  cycleway: [1, GROUND.COBBLE], path: [1, GROUND.DIRT], track: [1.4, GROUND.DIRT], bridleway: [1, GROUND.DIRT],
};
for (const k of Object.keys(ROAD_WIDTH)) if (k.endsWith('way') || k === 'trunk' || k === 'primary' || k === 'secondary' || k === 'tertiary') ROAD_WIDTH[`${k}_link`] = ROAD_WIDTH[k];
const roads = elements.filter((el) => el.type === 'way' && el.tags?.highway && ROAD_WIDTH[el.tags.highway]);
// wide roads first so narrow paths keep their own material where they cross
roads.sort((a, b) => ROAD_WIDTH[b.tags!.highway][0] - ROAD_WIDTH[a.tags!.highway][0]);
for (const el of roads) {
  const t = el.tags!;
  const [width, g] = ROAD_WIDTH[t.highway];
  if (t.area === 'yes' || (t.highway === 'pedestrian' && isArea(el))) {
    fillPolygon(rings(el), (x, y) => (ground[idx(x, y)] = GROUND.PLAZA));
    continue;
  }
  if (t.footway === 'sidewalk' || t.footway === 'crossing') continue;
  const narrow = width < 1.5;
  // at least 1.6 tiles wide, so diagonal paths stay connected instead of zigzagging
  strokeLine(line(el.geometry), Math.max(1.6, width * K) / 2, (x, y) => {
    const cur = ground[idx(x, y)];
    if (cur === GROUND.PLAZA && g !== GROUND.PLAZA) return;
    // narrow paths through green areas are trodden earth, not paving
    ground[idx(x, y)] = narrow && zone[idx(x, y)] && zone[idx(x, y)] !== ZONE.WASTE ? GROUND.DIRT : g;
  });
}

// 3. Water, sea and beaches --------------------------------------------------------------

for (const el of elements) {
  const t = el.tags ?? {};
  if ((t.natural === 'water' || t.waterway === 'riverbank' || t.landuse === 'basin' || t.leisure === 'swimming_pool') && isArea(el))
    fillPolygon(rings(el), (x, y) => (ground[idx(x, y)] = GROUND.WATER));
  if (el.type === 'way' && (t.waterway === 'river' || t.waterway === 'stream' || t.waterway === 'canal'))
    strokeLine(line(el.geometry), (t.waterway === 'river' ? 2.5 : 0.8) * K, (x, y) => (ground[idx(x, y)] = GROUND.WATER));
}

// Coastline: land is on the left of the way. Rasterise it as a barrier, seed the sea from
// its right side and flood fill.
const coast = new Int8Array(W * H); // 0 none, 1 land side, 2 sea side
const seeds: number[] = [];
const coastSegs: [number, number, number, number][] = [];
for (const el of elements) {
  if (el.tags?.natural !== 'coastline') continue;
  const pts = line(el.geometry);
  for (let i = 0; i < pts.length - 1; i++) coastSegs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
}
/** Signed side of a point relative to its nearest coastline segment (+ = sea). */
function seaSide(x: number, y: number): number {
  let best = Infinity;
  let side = 0;
  for (const [ax, ay, bx, by] of coastSegs) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    const ex = x - ax - t * dx;
    const ey = y - ay - t * dy;
    const d = ex * ex + ey * ey;
    // prefer interior projections at equal distance: corners are ambiguous
    if (d < best - 1e-9 || (Math.abs(d - best) < 1e-9 && t > 0 && t < 1)) {
      best = d;
      side = dx * (y - ay) - dy * (x - ax);
    }
  }
  return side;
}
for (const el of elements) {
  if (el.tags?.natural !== 'coastline') continue;
  const pts = line(el.geometry);
  strokeLine(pts, 0.75, (x, y, side) => {
    coast[idx(x, y)] = side > 0 ? 2 : 1;
  });
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    // right-hand normal in screen coordinates (y down)
    const nx = -(by - ay) / l;
    const ny = (bx - ax) / l;
    for (let t = 0.25; t < 1; t += 0.5) {
      const sx = Math.floor(ax + (bx - ax) * t + nx * 1.8);
      const sy = Math.floor(ay + (by - ay) * t + ny * 1.8);
      if (inside(sx, sy) && seaSide(sx + 0.5, sy + 0.5) > 0) seeds.push(idx(sx, sy));
    }
  }
}
const sea = new Uint8Array(W * H);
const parent = new Int32Array(W * H).fill(-1);
const stack = seeds.filter((i) => !coast[i]);
for (const s0 of stack) parent[s0] = s0;
while (stack.length) {
  const i = stack.pop()!;
  if (sea[i] || coast[i]) continue;
  sea[i] = 1;
  const x = i % W;
  const y = (i / W) | 0;
  for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
    if (j < 0 || sea[j] || coast[j]) continue;
    if (parent[j] < 0) parent[j] = i;
    stack.push(j);
  }
}
if (process.env.DEBUG_COAST) {
  const [px, py] = proj({ lat: 43.545, lon: -5.6626 });
  let i = idx(Math.floor(px), Math.floor(py));
  console.log('plaza mayor is sea?', sea[i]);
  let n = 0;
  while (sea[i] && parent[i] !== i && n < 100000) {
    if (n % 200 === 0) console.log('  path', ((i % W) * METRES_PER_TILE / mLon + Wd).toFixed(5), (N - Math.floor(i / W) * METRES_PER_TILE / mLat).toFixed(5));
    i = parent[i];
    n++;
  }
  console.log('  seed', ((i % W) * METRES_PER_TILE / mLon + Wd).toFixed(5), (N - Math.floor(i / W) * METRES_PER_TILE / mLat).toFixed(5), 'steps', n);
}
let seaTiles = 0;
for (let i = 0; i < W * H; i++)
  if (sea[i] || coast[i] === 2) {
    ground[i] = GROUND.WATER;
    seaTiles++;
  }
console.log(`sea tiles: ${seaTiles} (${((100 * seaTiles) / (W * H)).toFixed(1)}%)`);

for (const el of elements) {
  const t = el.tags ?? {};
  if ((t.natural === 'beach' || t.natural === 'sand') && isArea(el)) fillPolygon(rings(el), (x, y) => (ground[idx(x, y)] = GROUND.SAND));
  if (t.natural === 'bare_rock' && isArea(el)) fillPolygon(rings(el), (x, y) => (ground[idx(x, y)] = GROUND.ROCK));
  if (el.type === 'way' && t.natural === 'cliff') strokeLine(line(el.geometry), 0.8, (x, y) => (ground[idx(x, y)] = GROUND.ROCK));
}
for (const el of elements) {
  const t = el.tags ?? {};
  if (!t.man_made) continue;
  const g = t.man_made === 'pier' ? GROUND.PIER : GROUND.ROCK;
  if (isArea(el) && t.man_made !== 'pier') fillPolygon(rings(el), (x, y) => (ground[idx(x, y)] = g));
  else if (isArea(el)) fillPolygon(rings(el), (x, y) => (ground[idx(x, y)] = g));
  else strokeLine(line(el.geometry), (t.man_made === 'pier' ? 0.9 : 1.4) * K, (x, y) => (ground[idx(x, y)] = g));
}
// deep water: sea tiles far from any land
const distLand = new Float32Array(W * H).fill(1e9);
{
  const q: number[] = [];
  for (let i = 0; i < W * H; i++) if (ground[i] !== GROUND.WATER) {
    distLand[i] = 0;
    q.push(i);
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    const x = i % W;
    const y = (i / W) | 0;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (!inside(nx, ny)) continue;
      const j = idx(nx, ny);
      if (distLand[j] > distLand[i] + 1) {
        distLand[j] = distLand[i] + 1;
        q.push(j);
      }
    }
  }
  for (let i = 0; i < W * H; i++) if (ground[i] === GROUND.WATER && distLand[i] > 6 * K) ground[i] = GROUND.DEEP;
}

// 4. Buildings ---------------------------------------------------------------------------

const buildings: BuildingMeta[] = [];
const props: PropSpot[] = [];
const pois: Poi[] = [];
const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const cimavilla = proj({ lat: 43.5462, lon: -5.6612 });
let skipped = 0;
for (const el of elements) {
  const t = el.tags ?? {};
  if (!t.building || !isArea(el)) continue;
  if (['roof', 'no', 'construction', 'ruins', 'carport'].includes(t.building)) continue;
  const rs = rings(el);
  const tiles: number[] = [];
  fillPolygon(rs, (x, y) => {
    if (ground[idx(x, y)] !== GROUND.WATER && ground[idx(x, y)] !== GROUND.DEEP) tiles.push(idx(x, y));
  });
  if (tiles.length < 2) {
    skipped++;
    continue;
  }
  const levels = Number(t['building:levels'] ?? NaN);
  const r = hash(el.id);
  let storeys = Number.isFinite(levels) ? (levels <= 2 ? 1 : levels <= 5 ? 2 : 3) : r < 0.25 ? 1 : r < 0.8 ? 2 : 3;
  let style: number = STYLE.HOUSE;
  let roof = r < 0.12 ? 1 : 0;
  let plaster = Math.floor(hash(el.id + 7) * 5);
  const trim = Math.floor(hash(el.id + 3) * 4);
  const name = t.name ?? '';
  const [cx, cy] = centroid(rs);
  if (t.building === 'church' || t.building === 'cathedral' || t.building === 'chapel' || t.amenity === 'place_of_worship') {
    style = STYLE.CHURCH;
    storeys = 1;
    roof = 1;
    plaster = 5;
    // bell tower at the west end of the footprint
    let west = tiles[0];
    for (const i of tiles) if (i % W < west % W) west = i;
    props.push([(west % W) + 0.5, Math.floor(west / W) + 0.5, 'belltower', 0]);
  } else if (/Torre del Reloj/i.test(name)) {
    style = STYLE.LANDMARK;
    props.push([cx, cy, 'clocktower', 0]);
  } else if (t.historic || t.building === 'civic' || t.building === 'public' || t.amenity === 'townhall' || /Palacio/i.test(name)) {
    style = STYLE.STONE;
    plaster = 5;
    roof = 1;
    storeys = Math.max(2, Math.min(3, storeys));
  } else if (['industrial', 'warehouse', 'garage', 'garages', 'shed', 'hut', 'barn', 'service', 'kiosk'].includes(t.building)) {
    style = STYLE.SHED;
    storeys = 1;
  } else if (Math.hypot(cx - cimavilla[0], cy - cimavilla[1]) < 70 * K) {
    style = STYLE.FISHER; // Cimavilla: colourful fishermen's houses
    plaster = 1 + Math.floor(hash(el.id + 11) * 4);
  }
  if (tiles.length > 900 * K * K) storeys = Math.min(storeys, 2);
  buildings.push([storeys, style, plaster, roof, trim]);
  const id = buildings.length;
  for (const i of tiles) bid[i] = id;
  if (name && (style === STYLE.CHURCH || style === STYLE.STONE || style === STYLE.LANDMARK || t.tourism || t.amenity === 'townhall')) pois.push([cx, cy, name, 8 * K]);
}
console.log(`buildings: ${buildings.length} (skipped ${skipped} tiny)`);

// 5. Trees and decoration ------------------------------------------------------------------

const SPECIES = ['oak', 'chestnut', 'beech', 'pine', 'birch', 'cypress', 'palm', 'apple', 'maple'];
const sp = (n: string) => SPECIES.indexOf(n);
const trees: TreeSpot[] = [];
const treeAt = new Uint8Array(W * H);
const canTree = (x: number, y: number) => {
  if (!inside(x, y)) return false;
  const i = idx(x, y);
  const g = ground[i];
  const dirtOk = g === GROUND.DIRT && zone[i] === ZONE.WASTE;
  return !bid[i] && !treeAt[i] && (g === GROUND.GRASS || g === GROUND.LUSH || g === GROUND.FOREST || dirtOk);
};
const addTree = (x: number, y: number, species: number) => {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (!canTree(tx, ty)) return;
  treeAt[idx(tx, ty)] = 1;
  trees.push([+x.toFixed(2), +y.toFixed(2), species]);
};
function speciesFromTags(t: Tags, r: number): number {
  const g = `${t.genus ?? ''} ${t.species ?? ''} ${t.taxon ?? ''}`.toLowerCase();
  if (/phoenix|washingtonia|palm|trachycarpus/.test(g)) return sp('palm');
  if (/quercus/.test(g)) return sp('oak');
  if (/castanea|aesculus/.test(g)) return sp('chestnut');
  if (/fagus|platanus|tilia|ulmus|populus/.test(g)) return sp('beech');
  if (/pinus|abies|picea|cedrus|araucaria/.test(g)) return sp('pine');
  if (/betula/.test(g)) return sp('birch');
  if (/cupressus|taxus|thuja/.test(g)) return sp('cypress');
  if (/acer|liquidambar|prunus/.test(g)) return sp('maple');
  if (/malus/.test(g)) return sp('apple');
  if (t.leaf_type === 'needleleaved') return sp('pine');
  return [sp('oak'), sp('beech'), sp('chestnut'), sp('maple')][Math.floor(r * 4)];
}
for (const el of elements) {
  const t = el.tags ?? {};
  if (el.type === 'node' && t.natural === 'tree' && el.lat !== undefined) {
    const [x, y] = proj(el as LatLon);
    addTree(x, y, speciesFromTags(t, hash(el.id)));
  }
  if (el.type === 'way' && t.natural === 'tree_row') {
    const pts = line(el.geometry);
    const s = speciesFromTags(t, hash(el.id));
    for (let i = 0; i < pts.length - 1; i++) {
      const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      for (let d = 0; d < l; d += 2.5 * K) addTree(pts[i][0] + ((pts[i + 1][0] - pts[i][0]) * d) / l, pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * d) / l, s);
    }
  }
}
const ZONE_TREES: Record<number, [number, string[]]> = {
  [ZONE.WOOD]: [0.22 * AREA, ['oak', 'oak', 'chestnut', 'pine', 'birch', 'beech']],
  [ZONE.PARK]: [0.05 * AREA, ['oak', 'beech', 'palm', 'cypress', 'maple', 'birch', 'chestnut']],
  [ZONE.GARDEN]: [0.025 * AREA, ['apple', 'cypress', 'maple', 'palm', 'birch']],
  [ZONE.SCRUB]: [0.05 * AREA, ['pine', 'oak']],
  [ZONE.WASTE]: [0.01 * AREA, ['birch', 'pine']],
};
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const z = zone[idx(x, y)];
    const spec = ZONE_TREES[z];
    const r = hash(idx(x, y) * 7 + 1);
    if (spec && r < spec[0]) addTree(x + 0.3 + hash(idx(x, y)) * 0.4, y + 0.3 + hash(idx(x, y) + 5) * 0.4, sp(spec[1][Math.floor(hash(idx(x, y) + 9) * spec[1].length)]));
  }
// Open grass far from the city gets the odd tree too.
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) if (ground[idx(x, y)] === GROUND.GRASS && !zone[idx(x, y)] && hash(idx(x, y) * 13) < 0.012 * AREA) addTree(x + 0.5, y + 0.5, sp(['oak', 'chestnut', 'apple', 'birch'][Math.floor(hash(idx(x, y) * 3) * 4)]));
console.log(`trees: ${trees.length}`);

// 6. Named places, plazas, props and spawns ----------------------------------------------------

const spawns: SpawnSpot[] = [];
const named: Record<string, Pt[]> = {};
for (const el of elements) {
  const t = el.tags ?? {};
  if (!t.name) continue;
  const isPlace = t.place === 'square' || (t.highway === 'pedestrian' && isArea(el)) || t.leisure === 'park' || t.natural === 'beach' || t.leisure === 'marina';
  if (!isPlace) continue;
  const rs = rings(el);
  const c = rs[0]?.length ? centroid(rs) : null;
  if (!c) continue;
  (named[t.name] ??= []).push(c);
  if (t.leisure === 'park' && isArea(el)) {
    let count = 0;
    fillPolygon(rs, () => count++);
    const kind = /Catalina/i.test(t.name) ? 'bandit' : count > 400 ? 'wolf' : 'trasgu';
    spawns.push([c[0], c[1], kind]);
  }
}
for (const [name, cs] of Object.entries(named)) {
  const c = cs[0];
  pois.push([c[0], c[1], name, 14 * K]);
}

// Districts (approximate centres) so the HUD always has a place name.
const DISTRICTS: [string, number, number][] = [
  ['Cimavilla', 43.5462, -5.6612],
  ['Centro', 43.5418, -5.6633],
  ['La Arena', 43.5395, -5.6535],
  ['El Natahoyo', 43.5405, -5.6795],
  ['Laviada', 43.5355, -5.6575],
  ['El Humedal', 43.5385, -5.6705],
  ['Puerto Deportivo', 43.5435, -5.6675],
  ['El Coto', 43.5330, -5.6450],
];
for (const [n, lat, lon] of DISTRICTS) {
  const [x, y] = proj({ lat, lon });
  pois.push([x, y, n, 60 * K]);
}

// Wells and stalls in plazas, boats on the beach, lamps along wide streets.
const plazaCells: number[] = [];
for (let i = 0; i < W * H; i++) if (ground[i] === GROUND.PLAZA && !bid[i]) plazaCells.push(i);
const taken = new Set<number>();
const free = (x: number, y: number, r = 1) => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const nx = x + dx;
    const ny = y + dy;
    if (!inside(nx, ny) || bid[idx(nx, ny)] || taken.has(idx(nx, ny)) || treeAt[idx(nx, ny)]) return false;
    const g = ground[idx(nx, ny)];
    if (g === GROUND.WATER || g === GROUND.DEEP) return false;
  }
  return true;
};
const place = (x: number, y: number, kind: string, yaw = 0, r = 1) => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) taken.add(idx(x + dx, y + dy));
  props.push([x + 0.5, y + 0.5, kind, yaw]);
};
for (const [, cs] of Object.entries(named)) {
  for (const c of cs) {
    const x = Math.floor(c[0]);
    const y = Math.floor(c[1]);
    if (inside(x, y) && ground[idx(x, y)] === GROUND.PLAZA && free(x, y, 1)) place(x, y, hash(x * 31 + y) > 0.5 ? 'fountain' : 'well', 0, 1);
  }
}
for (const i of plazaCells) {
  const x = i % W;
  const y = (i / W) | 0;
  const r = hash(i * 17 + 3);
  if (r < 0.006 * AREA && free(x, y, 1)) place(x, y, 'stall', Math.floor(hash(i) * 4) * (Math.PI / 2), 1);
  else if (r < 0.012 * AREA && free(x, y, 0)) place(x, y, hash(i + 1) > 0.5 ? 'bench' : 'barrels', hash(i + 2) * 6.28, 0);
  else if (r < 0.016 * AREA && free(x, y, 0)) place(x, y, 'lamp', 0, 0);
}
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = idx(x, y);
    const g = ground[i];
    if (g === GROUND.SAND) {
      const nearSea = [[0, -2], [0, -3], [-2, 0], [2, 0], [0, 2]].some(([dx, dy]) => inside(x + dx, y + dy) && ground[idx(x + dx, y + dy)] === GROUND.WATER);
      if (nearSea && hash(i * 5) < 0.02 * AREA && free(x, y, 1)) place(x, y, `boat${Math.floor(hash(i) * 3)}`, hash(i * 3) * 6.28, 1);
      if (hash(i * 11) < 0.0015 * AREA) spawns.push([x + 0.5, y + 0.5, 'trasgu']);
    } else if (g === GROUND.COBBLE && hash(i * 7) < 0.004 * AREA && free(x, y, 0)) {
      const nearBuilding = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inside(x + dx, y + dy) && bid[idx(x + dx, y + dy)]);
      if (nearBuilding) place(x, y, hash(i) > 0.4 ? 'lamp' : 'cart', hash(i + 4) * 6.28, 0);
    } else if ((g === GROUND.LUSH || g === GROUND.GRASS) && hash(i * 23) < 0.0008 * AREA && free(x, y, 1) && zone[i] === ZONE.GARDEN) {
      place(x, y, 'horreo', Math.floor(hash(i) * 4) * (Math.PI / 2), 1);
    } else if (zone[i] === ZONE.WOOD && hash(i * 29) < 0.004 * AREA) spawns.push([x + 0.5, y + 0.5, hash(i) > 0.5 ? 'boar' : 'wolf']);
    else if (zone[i] === ZONE.WASTE && hash(i * 31) < 0.003 * AREA) spawns.push([x + 0.5, y + 0.5, 'bandit']);
  }

// Start in the Plaza Mayor.
const plazaMayor = named['Plaza Mayor']?.[0] ?? proj({ lat: 43.545, lon: -5.6626 });
let start: Pt = plazaMayor;
search: for (let r = 0; r < 20; r++)
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const x = Math.floor(plazaMayor[0]) + dx;
      const y = Math.floor(plazaMayor[1]) + dy;
      if (inside(x, y) && free(x, y, 1)) {
        start = [x + 0.5, y + 0.5];
        break search;
      }
    }
// A first trasgu pack a short walk from the start, so the fight comes quickly.
for (const [dx, dy] of [[14, 10], [-16, 12], [6, -20]]) {
  const x = Math.floor(start[0] + dx * K);
  const y = Math.floor(start[1] + dy * K);
  if (inside(x, y) && !bid[idx(x, y)]) spawns.push([x + 0.5, y + 0.5, 'trasgu']);
}
console.log(`props: ${props.length}, spawns: ${spawns.length}, pois: ${pois.length}`);

// 7. Write ----------------------------------------------------------------------------------

const round = (n: number) => +n.toFixed(2);
const meta: MapMeta = {
  version: 1,
  name: 'Xixón',
  w: W,
  h: H,
  metresPerTile: METRES_PER_TILE,
  origin: [Wd, N],
  degPerTile: [METRES_PER_TILE / mLon, METRES_PER_TILE / mLat],
  source: `© OpenStreetMap contributors, ODbL. Extract ${osm.osm3s?.timestamp_osm_base ?? ''}`,
  buildings,
  trees,
  props: props.map(([x, y, k, a]) => [round(x), round(y), k, round(a)]),
  spawns: spawns.map(([x, y, k]) => [round(x), round(y), k]),
  pois: pois.map(([x, y, n, r]) => [round(x), round(y), n, r]),
  start: [round(start[0]), round(start[1])],
};
const bin = new Uint8Array(W * H * 3);
bin.set(ground, 0);
bin.set(new Uint8Array(bid.buffer), W * H);
const outDir = new URL('../../public/world/', import.meta.url);
mkdirSync(outDir, { recursive: true });
writeFileSync(new URL('gijon.json', outDir), JSON.stringify(meta));
writeFileSync(new URL('gijon.bin', outDir), gzipSync(bin, { level: 9 }));
console.log(`wrote public/world/gijon.json and gijon.bin (gzipped)`);

// Debug preview as a PPM image (1 px per tile).
const ppm = Buffer.alloc(W * H * 3);
const COL: Record<number, number[]> = {
  [GROUND.GRASS]: [80, 140, 60], [GROUND.LUSH]: [100, 170, 70], [GROUND.FOREST]: [40, 90, 45], [GROUND.SAND]: [220, 200, 150],
  [GROUND.WATER]: [45, 120, 150], [GROUND.DEEP]: [25, 70, 100], [GROUND.COBBLE]: [130, 128, 130], [GROUND.PLAZA]: [180, 165, 140],
  [GROUND.DIRT]: [140, 110, 75], [GROUND.PIER]: [120, 85, 50], [GROUND.ROCK]: [100, 100, 105],
};
for (let i = 0; i < W * H; i++) {
  const c = bid[i] ? [190, 80, 55] : treeAt[i] ? [30, 70, 30] : COL[ground[i]];
  ppm.set(c, i * 3);
}
mkdirSync(new URL('./cache/', import.meta.url), { recursive: true });
writeFileSync(new URL('./cache/preview.ppm', import.meta.url), Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), ppm]));
