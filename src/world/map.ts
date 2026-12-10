import { TILE } from '../art/ground';
import { GROUND, isWater, STYLE, type MapMeta } from './format';

const PROP_RADIUS: Record<string, number> = {
  well: 1, fountain: 1, stall: 1, clocktower: 1, belltower: 1, horreo: 1, cart: 0, boat0: 1, boat1: 1, boat2: 1,
  lamp: 0, bench: 0, barrels: 0, torch: 0,
};

/**
 * The loaded world: ground and building grids from the generator, plus derived data
 * (collision, roof levels) computed once at load.
 */
export class WorldMap {
  readonly w: number;
  readonly h: number;
  readonly ground: Uint8Array;
  readonly building: Uint16Array;
  /** Roof level per building tile: Chebyshev distance to the building's edge, capped. */
  readonly roofLevel: Uint8Array;
  readonly blocked: Uint8Array;
  readonly treeAt = new Map<number, number>();

  constructor(
    readonly meta: MapMeta,
    bin: Uint8Array,
  ) {
    this.w = meta.w;
    this.h = meta.h;
    const n = this.w * this.h;
    this.ground = bin.slice(0, n);
    this.building = new Uint16Array(bin.slice(n, n * 3).buffer);
    this.roofLevel = new Uint8Array(n);
    this.blocked = new Uint8Array(n);
    this.computeRoofLevels();
    for (let i = 0; i < n; i++) if (this.building[i] || isWater(this.ground[i])) this.blocked[i] = 1;
    meta.trees.forEach(([x, y], ti) => {
      const i = Math.floor(y) * this.w + Math.floor(x);
      this.treeAt.set(i, ti);
      this.blocked[i] = 1;
    });
    for (const [x, y, kind] of meta.props) {
      const r = PROP_RADIUS[kind] ?? 0;
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      if (kind === 'clocktower' || kind === 'belltower') continue; // sit on building tiles already
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) this.block(cx + dx, cy + dy);
    }
  }

  static async load(base: string): Promise<WorldMap> {
    const [meta, bin] = await Promise.all([
      fetch(`${base}world/gijon.json`).then((r) => r.json() as Promise<MapMeta>),
      fetch(`${base}world/gijon.bin`).then(async (r) => {
        if (!r.ok) throw new Error(`world/gijon.bin: HTTP ${r.status}`);
        const raw = new Uint8Array(await r.arrayBuffer());
        // Gzipped on disk; some servers already undo that via Content-Encoding.
        if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
        const ds = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Uint8Array(await new Response(ds).arrayBuffer());
      }),
    ]);
    return new WorldMap(meta, bin);
  }

  private computeRoofLevels(): void {
    const { w, h, building, roofLevel } = this;
    const q: number[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const b = building[i];
        if (!b) continue;
        let edge = false;
        for (let dy = -1; dy <= 1 && !edge; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h || building[ny * w + nx] !== b) {
              edge = true;
              break;
            }
          }
        if (edge) {
          roofLevel[i] = 1;
          q.push(i);
        }
      }
    for (let head = 0; head < q.length; head++) {
      const i = q[head];
      const x = i % w;
      const y = (i / w) | 0;
      const b = building[i];
      const cap = this.storeys(b) >= 2 ? 3 : 2;
      const next = Math.min(cap, roofLevel[i] + 1);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (building[j] !== b || roofLevel[j]) continue;
          roofLevel[j] = next;
          q.push(j);
        }
    }
  }

  storeys(b: number): number {
    if (!b) return 0;
    const m = this.meta.buildings[b - 1];
    return m[1] === STYLE.CHURCH ? 2 : m[0];
  }

  inside(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h;
  }

  block(tx: number, ty: number): void {
    if (this.inside(tx, ty)) this.blocked[ty * this.w + tx] = 1;
  }

  isFree(tx: number, ty: number): boolean {
    return this.inside(tx, ty) && !this.blocked[ty * this.w + tx];
  }

  groundAt(tx: number, ty: number): number {
    return this.inside(tx, ty) ? this.ground[ty * this.w + tx] : GROUND.DEEP;
  }

  buildingAt(tx: number, ty: number): number {
    return this.inside(tx, ty) ? this.building[ty * this.w + tx] : 0;
  }

  /** True if a circle of radius r (voxels) at (x, y) touches a blocked tile. */
  collides(x: number, y: number, r: number): boolean {
    const tx0 = Math.floor((x - r) / TILE);
    const tx1 = Math.floor((x + r) / TILE);
    const ty0 = Math.floor((y - r) / TILE);
    const ty1 = Math.floor((y + r) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (!this.isFree(tx, ty)) return true;
    return false;
  }

  /** Moves a circle by (dx, dy), sliding along walls. */
  move(x: number, y: number, dx: number, dy: number, r: number): [number, number] {
    if (!this.collides(x + dx, y, r)) x += dx;
    if (!this.collides(x, y + dy, r)) y += dy;
    return [x, y];
  }

  /** Nearest free tile centre to a tile position (searching outwards). */
  nearestFree(tx: number, ty: number, maxR = 12): [number, number] | null {
    for (let r = 0; r <= maxR; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (this.isFree(tx + dx, ty + dy)) return [tx + dx, ty + dy];
        }
    return null;
  }

  /** Line of sight between two voxel positions, across tiles. */
  clearPath(x0: number, y0: number, x1: number, y1: number): boolean {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (TILE / 2));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (!this.isFree(Math.floor((x0 + (x1 - x0) * t) / TILE), Math.floor((y0 + (y1 - y0) * t) / TILE))) return false;
    }
    return true;
  }

  /** Name of the closest place of interest, for the HUD. */
  placeName(tx: number, ty: number): string {
    let best = '';
    let bestScore = Infinity;
    for (const [x, y, name, r] of this.meta.pois) {
      const d = Math.hypot(x - tx, y - ty);
      if (d > r) continue;
      const score = d / r;
      if (score < bestScore) {
        bestScore = score;
        best = name;
      }
    }
    return best;
  }
}
