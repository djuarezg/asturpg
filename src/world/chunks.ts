import { CORNER_GROUNDS, GROUND_VARIANTS, shadowFor, TREE_VARIANTS } from '../art';
import { EAVE, RISE, STOREY, type RoofShape } from '../art/buildings';
import { TILE } from '../art/ground';
import { TREE_SHADOW, TREE_SPECIES } from '../art/nature';
import type { SliceAtlas, StackedModel } from '../engine/atlas';
import { buildingRow, paletteRow } from '../engine/palette';
import type { InstanceBatch, Renderer, View } from '../engine/renderer';
import { hash } from '../engine/rng';
import { GROUND, GROUND_NAMES, isWater, STYLE } from './format';
import type { WorldMap } from './map';

export const CHUNK = 16;
const CORNER_SET = new Set<string>(CORNER_GROUNDS);
const DIRS: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // +x, +y, -x, -y
const yawFor = (dx: number, dy: number) => Math.atan2(-dx, dy);

interface Chunk {
  cx: number;
  cy: number;
  opaque: InstanceBatch;
  shadow: InstanceBatch;
  lastSeen: number;
}

const ROOF_CANON: Record<Exclude<RoofShape, 'inner' | 'flat'>, number> = {
  slope: 0b0010,
  outer: 0b0011,
  ridge: 0b1010,
  end: 0b1011,
  peak: 0b1111,
};
const rotMask = (m: number, q: number) => ((m << q) | (m >> (4 - q))) & 0b1111;

const PROP_SHADOW: Record<string, number> = {
  well: 20, fountain: 26, stall: 26, cart: 20, boat0: 14, boat1: 14, boat2: 14, horreo: 30, lamp: 6, bench: 14, clocktower: 30, belltower: 26,
};

const GRASSY = new Set<number>([GROUND.GRASS, GROUND.LUSH, GROUND.FOREST]);
const PATHS = new Set<number>([GROUND.COBBLE, GROUND.PLAZA, GROUND.DIRT, GROUND.SAND]);

/** Builds per-chunk static instance batches on demand and culls them per frame. */
export class ChunkManager {
  private readonly cache = new Map<number, Chunk>();
  private readonly rows: number[];
  private readonly treesByChunk = new Map<number, number[]>();
  private readonly propsByChunk = new Map<number, number[]>();
  private frame = 0;
  built = 0;
  visible = 0;
  private readonly m: (name: string) => StackedModel;

  constructor(
    private readonly world: WorldMap,
    atlas: SliceAtlas,
    private readonly renderer: Renderer,
  ) {
    this.m = (n) => atlas.get(n);
    this.rows = world.meta.buildings.map(([, , plaster, roof, trim]) => buildingRow(plaster, roof, trim));
    const key = (x: number, y: number) => this.key(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
    world.meta.trees.forEach(([x, y], i) => {
      const k = key(x, y);
      (this.treesByChunk.get(k) ?? this.treesByChunk.set(k, []).get(k)!).push(i);
    });
    world.meta.props.forEach(([x, y], i) => {
      const k = key(x, y);
      (this.propsByChunk.get(k) ?? this.propsByChunk.set(k, []).get(k)!).push(i);
    });
  }

  private key(cx: number, cy: number): number {
    return cy * 4096 + cx;
  }

  /** Chunks intersecting the view, building at most `budget` new ones. */
  update(view: View, budget = 3): { opaque: InstanceBatch[]; shadow: InstanceBatch[] } {
    this.frame++;
    const r = this.renderer;
    const halfW = r.width / 2 + 40;
    const halfH = r.height / 2 + 40;
    const reach = Math.ceil(Math.hypot(halfW, halfH + 260) / TILE / CHUNK) + 1;
    const ccx = Math.floor(view.x / TILE / CHUNK);
    const ccy = Math.floor(view.y / TILE / CHUNK);
    const opaque: InstanceBatch[] = [];
    const shadow: InstanceBatch[] = [];
    const c = Math.cos(view.angle);
    const s = Math.sin(view.angle);
    const wanted: [number, number, number][] = [];
    for (let cy = ccy - reach; cy <= ccy + reach; cy++)
      for (let cx = ccx - reach; cx <= ccx + reach; cx++) {
        if (cx < 0 || cy < 0 || cx * CHUNK >= this.world.w || cy * CHUNK >= this.world.h) continue;
        // screen-space bounds of the chunk, including tall buildings
        let minU = Infinity;
        let maxU = -Infinity;
        let minV = Infinity;
        let maxV = -Infinity;
        for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const wx = (cx + ox) * CHUNK * TILE - view.x;
          const wy = (cy + oy) * CHUNK * TILE - view.y;
          const u = wx * c - wy * s;
          const v = (wx * s + wy * c) * r.k;
          minU = Math.min(minU, u);
          maxU = Math.max(maxU, u);
          minV = Math.min(minV, v - 220 * r.h);
          maxV = Math.max(maxV, v);
        }
        if (maxU < -halfW || minU > halfW || maxV < -halfH || minV > halfH) continue;
        wanted.push([cx, cy, Math.hypot(cx - ccx, cy - ccy)]);
      }
    wanted.sort((a, b) => a[2] - b[2]);
    for (const [cx, cy] of wanted) {
      const k = this.key(cx, cy);
      let ch = this.cache.get(k);
      if (!ch) {
        if (budget <= 0) continue;
        budget--;
        ch = this.build(cx, cy);
        this.cache.set(k, ch);
      }
      ch.lastSeen = this.frame;
      opaque.push(ch.opaque);
      shadow.push(ch.shadow);
    }
    this.visible = opaque.length;
    // evict chunks not seen for a while
    if (this.cache.size > 160)
      for (const [k, ch] of this.cache)
        if (this.frame - ch.lastSeen > 300) {
          ch.opaque.dispose();
          ch.shadow.dispose();
          this.cache.delete(k);
        }
    return { opaque, shadow };
  }

  private build(cx: number, cy: number): Chunk {
    const opaque = this.renderer.createBatch(false, 8192);
    const shadow = this.renderer.createBatch(false, 256);
    const W = this.world;
    const m = this.m;
    for (let ty = cy * CHUNK; ty < Math.min(W.h, (cy + 1) * CHUNK); ty++)
      for (let tx = cx * CHUNK; tx < Math.min(W.w, (cx + 1) * CHUNK); tx++) {
        const i = ty * W.w + tx;
        const g = W.ground[i];
        const b = W.building[i];
        const x = (tx + 0.5) * TILE;
        const y = (ty + 0.5) * TILE;
        const style = b ? W.meta.buildings[b - 1][1] : -1;
        if (!b || style === STYLE.LANDMARK) {
          const v = Math.floor(hash(tx, ty, 77) * GROUND_VARIANTS);
          opaque.add(m(`${GROUND_NAMES[b ? GROUND.PLAZA : g]}${v}`), x, y, -1);
          if (!b) this.decorate(opaque, tx, ty, g, x, y);
          continue;
        }
        this.buildingTile(opaque, tx, ty, b, x, y);
      }
    for (const ti of this.treesByChunk.get(this.key(cx, cy)) ?? []) {
      const [x, y, sp] = W.meta.trees[ti];
      const species = TREE_SPECIES[sp] ?? 'oak';
      const v = Math.floor(hash(Math.floor(x * 10), Math.floor(y * 10)) * TREE_VARIANTS);
      const yaw = hash(Math.floor(x * 7), Math.floor(y * 7), 3) * Math.PI * 2;
      opaque.add(m(`tree_${species}${v}`), x * TILE, y * TILE, 0, yaw);
      shadow.add(m(shadowFor(TREE_SHADOW[species])), x * TILE + 6, y * TILE + 4, -0.3, 0);
    }
    for (const pi of this.propsByChunk.get(this.key(cx, cy)) ?? []) {
      const [x, y, kind, yaw] = W.meta.props[pi];
      const px = x * TILE;
      const py = y * TILE;
      if (kind === 'barrels') {
        opaque.add(m('barrel'), px - 6, py - 4, 0, yaw);
        opaque.add(m('barrel'), px + 7, py - 2, 0, yaw + 1);
        opaque.add(m(`crate${Math.floor(hash(pi) * 2)}`), px, py + 9, 0, yaw);
        shadow.add(m(shadowFor(14)), px, py, -0.3, 0);
        continue;
      }
      if (kind === 'clocktower' || kind === 'belltower') {
        opaque.add(m(kind), Math.floor(x) * TILE + TILE / 2, Math.floor(y) * TILE + TILE / 2, 0, 0, kind === 'clocktower' ? paletteRow({ PL0: 'O0', PL1: 'O1', PL2: 'O2' }) : 0);
        continue;
      }
      if (!this.hasModel(kind)) continue;
      opaque.add(m(kind), px, py, 0, yaw);
      shadow.add(m(shadowFor(PROP_SHADOW[kind] ?? 10)), px + 3, py + 2, -0.3, yaw);
    }
    this.built++;
    return { cx, cy, opaque, shadow, lastSeen: this.frame };
  }

  private hasModel(n: string): boolean {
    try {
      this.m(n);
      return true;
    } catch {
      return false;
    }
  }

  /** Grass edges spilling onto paths, surf on shores, tufts and flowers. */
  private decorate(batch: InstanceBatch, tx: number, ty: number, g: number, x: number, y: number): void {
    const W = this.world;
    const m = this.m;
    // Diagonal corners: where both orthogonal neighbours and the diagonal share another
    // ground type, cut this tile's corner with a triangle of it, so tile staircases
    // read as smooth diagonal edges.
    for (const [dx, dy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const n = W.groundAt(tx + dx, ty);
      if (n === g || n !== W.groundAt(tx, ty + dy) || n !== W.groundAt(tx + dx, ty + dy)) continue;
      if (W.buildingAt(tx + dx, ty) || W.buildingAt(tx, ty + dy) || W.buildingAt(tx + dx, ty + dy)) continue;
      const name = GROUND_NAMES[n];
      if (!CORNER_SET.has(name)) continue;
      batch.add(m(`corner_${name}`), x, y, -0.85, Math.atan2(dy, dx) - Math.PI / 4);
    }
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[d];
      const ng = W.groundAt(tx + dx, ty + dy);
      if (W.buildingAt(tx + dx, ty + dy)) continue;
      if (GRASSY.has(g) && PATHS.has(ng)) {
        batch.add(m(`edge_grass${Math.floor(hash(tx, ty, d) * 3)}`), x + dx * 20, y + dy * 20, -0.75, yawFor(dx, dy));
      } else if (isWater(g) && !isWater(ng)) {
        batch.add(m(`edge_foam${Math.floor(hash(tx, ty, d, 1) * 3)}`), x + dx * 11, y + dy * 11, -0.75, yawFor(-dx, -dy));
      }
    }
    const r = hash(tx, ty, 91);
    const ox = (hash(tx, ty, 5) - 0.5) * 18;
    const oy = (hash(tx, ty, 6) - 0.5) * 18;
    const yaw = hash(tx, ty, 7) * 6.28;
    if (W.blocked[ty * W.w + tx] && !isWater(g)) return;
    if (g === GROUND.GRASS || g === GROUND.LUSH) {
      if (r < 0.22) batch.add(m(`tuft${Math.floor(r * 13) % 3}`), x + ox, y + oy, 0, yaw);
      else if (r < (g === GROUND.LUSH ? 0.36 : 0.26)) batch.add(m(`flowers${Math.floor(r * 97) % 5}`), x + ox, y + oy, 0, yaw);
      else if (g === GROUND.LUSH && r < 0.4) batch.add(m(`hydrangea${Math.floor(r * 50) % 2}`), x + ox * 0.5, y + oy * 0.5, 0, yaw);
    } else if (g === GROUND.FOREST) {
      if (r < 0.25) batch.add(m(`fern${Math.floor(r * 8) % 2}`), x + ox, y + oy, 0, yaw);
      else if (r < 0.33) batch.add(m(`bush${Math.floor(r * 30) % 3}`), x + ox, y + oy, 0, yaw);
      else if (r < 0.36) batch.add(m(`boulder${Math.floor(r * 90) % 3}`), x + ox, y + oy, 0, yaw);
    } else if (g === GROUND.DIRT || g === GROUND.SAND) {
      if (r < 0.08) batch.add(m(`pebbles${Math.floor(r * 40) % 3}`), x + ox, y + oy, 0, yaw);
    }
  }

  private buildingTile(batch: InstanceBatch, tx: number, ty: number, b: number, x: number, y: number): void {
    const W = this.world;
    const m = this.m;
    const [, style] = W.meta.buildings[b - 1];
    const row = this.rows[b - 1];
    const storeys = W.storeys(b);
    const wallTop = storeys * STOREY;
    const same = (dx: number, dy: number) => W.buildingAt(tx + dx, ty + dy) === b;

    // Walls on every side that faces something lower than us.
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[d];
      if (same(dx, dy)) continue;
      const nb = W.buildingAt(tx + dx, ty + dy);
      const nbStyle = nb ? W.meta.buildings[nb - 1][1] : -1;
      const from = nb && nbStyle !== STYLE.LANDMARK ? W.storeys(nb) : 0;
      const street = !nb && !isWater(W.groundAt(tx + dx, ty + dy));
      const yaw = yawFor(dx, dy);
      const px = x + dx * 18;
      const py = y + dy * 18;
      for (let s = from; s < storeys; s++) {
        const piece = this.wallPiece(style, s, tx, ty, d, street);
        if (!piece) continue;
        batch.add(m(piece), px, py, s * STOREY, yaw, row);
      }
    }
    // Corner posts where two exposed walls meet.
    for (let d = 0; d < 4; d++) {
      const [ax, ay] = DIRS[d];
      const [bx, by] = DIRS[(d + 1) % 4];
      if (same(ax, ay) || same(bx, by) || W.buildingAt(tx + ax, ty + ay) || W.buildingAt(tx + bx, ty + by)) continue;
      const cxp = x + (ax + bx) * 14;
      const cyp = y + (ay + by) * 14;
      for (let s = 0; s < storeys; s++) {
        if (style === STYLE.CHURCH) continue;
        batch.add(m(s === 0 || style === STYLE.STONE ? 'quoin_stone' : 'quoin_timber'), cxp, cyp, s * STOREY, 0, row);
      }
    }
    // Roof piece for this tile.
    const L = W.roofLevel[ty * W.w + tx] || 1;
    const lower = (dx: number, dy: number) => !same(dx, dy) || W.roofLevel[(ty + dy) * W.w + tx + dx] < L;
    let mask = 0;
    DIRS.forEach(([dx, dy], k) => {
      if (lower(dx, dy)) mask |= 1 << k;
    });
    let shape: RoofShape = 'flat';
    let q = 0;
    if (mask === 0) {
      for (let k = 0; k < 4; k++) {
        const [ax, ay] = DIRS[k];
        const [bx, by] = DIRS[(k + 1) % 4];
        if (lower(ax + bx, ay + by)) {
          shape = 'inner';
          q = k;
          break;
        }
      }
    } else {
      found: for (const [name, canon] of Object.entries(ROOF_CANON))
        for (let k = 0; k < 4; k++)
          if (rotMask(canon, k) === mask) {
            shape = name as RoofShape;
            q = k;
            break found;
          }
    }
    const eave = L === 1 && shape !== 'inner' && shape !== 'flat';
    const zBase = wallTop + (L - 1) * RISE - EAVE;
    batch.add(m(`roof_${shape}${eave ? '_e' : ''}`), x, y, zBase, (q * Math.PI) / 2, row);
    if ((shape === 'flat' || shape === 'ridge') && hash(tx, ty, b) < 0.12)
      batch.add(m('chimney'), x + (hash(tx, ty, 4) - 0.5) * 12, y + (hash(tx, ty, 5) - 0.5) * 12, wallTop + L * RISE - 6, 0);
  }

  private wallPiece(style: number, s: number, tx: number, ty: number, d: number, street: boolean): string | null {
    const r = hash(tx, ty, d, s);
    const v = Math.floor(hash(tx, ty, d, 9) * 2);
    if (style === STYLE.CHURCH) return s === 0 ? `${r < 0.12 && street ? 'c_door' : 'c_lancet'}${v}` : null;
    if (style === STYLE.SHED) return `g_barn${v}`;
    if (s === 0) {
      if (!street) return `g_plain${v}`;
      if (r < 0.2) return `g_door${v}`;
      if (r < 0.32 && style !== STYLE.STONE) return `g_shop${v}`;
      if (r < 0.68) return `g_window${v}`;
      return `g_plain${v}`;
    }
    if (style === STYLE.STONE) return r < 0.5 ? `u_double${v}` : r < 0.9 ? `u_window${v}` : `u_banner${v}`;
    const balcony = style === STYLE.FISHER ? 0.35 : 0.16;
    if (s === 1 && r < balcony) return `u_balcony${v}`;
    if (r < 0.5) return `u_window${v}`;
    if (r < 0.7) return `u_double${v}`;
    if (r < 0.9) return `u_timber${v}`;
    return `u_banner${v}`;
  }
}
