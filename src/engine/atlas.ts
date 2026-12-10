import { UNSHADED } from './palette';
import type { VoxelModel } from './voxel';

/**
 * A model baked into the atlas. Each non-empty slice is cropped to its content and
 * stored as an RG8 texel rect: R = palette index, G = baked light (0..1.5 → 0..255).
 */
export interface StackedModel {
  name: string;
  w: number;
  d: number;
  h: number;
  count: number;
  /** Per slice: z, layer, offset x, offset y (crop centre relative to model centre), half w, half d. */
  slice: Float32Array;
  /** Per slice: u0, v0, u1, v1. */
  uv: Float32Array;
}
export const SLICE_STRIDE = 6;

const PAD = 1;

interface Shelf {
  y: number;
  h: number;
  x: number;
}

/** Layered shelf-packed slice atlas. Pure data; the renderer uploads it as a texture array. */
export class SliceAtlas {
  readonly layers: Uint8Array[] = [];
  private shelves: Shelf[][] = [];
  private nextY: number[] = [];
  readonly models = new Map<string, StackedModel>();
  texels = 0;

  constructor(
    readonly size = 2048,
    readonly maxLayers = 16,
  ) {}

  private alloc(w: number, h: number): [number, number, number] {
    const pw = w + PAD * 2;
    const ph = h + PAD * 2;
    for (let l = 0; l <= this.layers.length; l++) {
      if (l === this.layers.length) {
        if (l >= this.maxLayers) break;
        this.layers.push(new Uint8Array(this.size * this.size * 2));
        this.shelves.push([]);
        this.nextY.push(0);
      }
      for (const s of this.shelves[l]) {
        if (s.h >= ph && s.h <= ph * 1.5 + 4 && s.x + pw <= this.size) {
          const pos: [number, number, number] = [l, s.x + PAD, s.y + PAD];
          s.x += pw;
          return pos;
        }
      }
      if (this.nextY[l] + ph <= this.size) {
        const s: Shelf = { y: this.nextY[l], h: ph, x: pw };
        this.shelves[l].push(s);
        this.nextY[l] += ph;
        return [l, PAD, s.y + PAD];
      }
    }
    throw new Error(`Slice atlas full (${this.maxLayers} layers of ${this.size}px)`);
  }

  /** Fraction of allocated layer rows in use, for the stats overlay. */
  get usage(): number {
    if (!this.layers.length) return 0;
    return this.nextY.reduce((a, b) => a + b, 0) / (this.size * this.layers.length);
  }

  add(name: string, m: VoxelModel): StackedModel {
    if (this.models.has(name)) throw new Error(`duplicate model ${name}`);
    const slices: number[] = [];
    const uvs: number[] = [];
    const plane = m.w * m.d;
    for (let z = 0; z < m.h; z++) {
      let x0 = m.w;
      let y0 = m.d;
      let x1 = -1;
      let y1 = -1;
      for (let i = 0; i < plane; i++) {
        if (!m.data[z * plane + i]) continue;
        const x = i % m.w;
        const y = (i / m.w) | 0;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      if (x1 < 0) continue;
      const cw = x1 - x0 + 1;
      const cd = y1 - y0 + 1;
      const [layer, ax, ay] = this.alloc(cw, cd);
      const px = this.layers[layer];
      for (let y = 0; y < cd; y++)
        for (let x = 0; x < cw; x++) {
          const c = m.get(x0 + x, y0 + y, z);
          if (!c) continue;
          const f = UNSHADED.has(c) ? 1 : shade(m, x0 + x, y0 + y, z);
          const o = ((ay + y) * this.size + ax + x) * 2;
          px[o] = c;
          px[o + 1] = Math.min(255, Math.round((f / 1.5) * 255));
        }
      this.extrude(px, ax, ay, cw, cd);
      this.texels += cw * cd;
      slices.push(z, layer, x0 + cw / 2 - m.w / 2, y0 + cd / 2 - m.d / 2, cw / 2, cd / 2);
      uvs.push(ax / this.size, ay / this.size, (ax + cw) / this.size, (ay + cd) / this.size);
    }
    const model: StackedModel = {
      name,
      w: m.w,
      d: m.d,
      h: m.h,
      count: slices.length / SLICE_STRIDE,
      slice: Float32Array.from(slices),
      uv: Float32Array.from(uvs),
    };
    this.models.set(name, model);
    return model;
  }

  /**
   * Copies edge texels into the padding so quads can be drawn a hair oversized
   * (closing cracks between ground tiles) without sampling garbage.
   */
  private extrude(px: Uint8Array, ax: number, ay: number, w: number, d: number): void {
    const S = this.size;
    const copy = (sx: number, sy: number, dx: number, dy: number) => {
      const so = (sy * S + sx) * 2;
      const o = (dy * S + dx) * 2;
      px[o] = px[so];
      px[o + 1] = px[so + 1];
    };
    for (let x = -1; x <= w; x++) {
      const sx = Math.min(w - 1, Math.max(0, x));
      copy(ax + sx, ay, ax + x, ay - 1);
      copy(ax + sx, ay + d - 1, ax + x, ay + d);
    }
    for (let y = 0; y < d; y++) {
      copy(ax, ay + y, ax - 1, ay + y);
      copy(ax + w - 1, ay + y, ax + w, ay + y);
    }
  }

  get(name: string): StackedModel {
    const m = this.models.get(name);
    if (!m) throw new Error(`Unknown model ${name}`);
    return m;
  }

  has(name: string): boolean {
    return this.models.has(name);
  }
}

/**
 * Baked light for one voxel. The surface normal is estimated from which of the 26
 * neighbours are empty, then lit by a key light from above and the south-east. The
 * shader snaps the result into cel-shaded bands. Flat one-slice models (ground) stay
 * evenly lit so tiles never show seams.
 */
const LIGHT = (() => {
  const l = [0.42, 0.34, 0.84];
  const n = Math.hypot(...l);
  return l.map((v) => v / n);
})();
export function shade(m: VoxelModel, x: number, y: number, z: number): number {
  if (m.h === 1) return 1.0;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let dz = -1; dz <= 1; dz++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy || dz) && !m.get(x + dx, y + dy, z + dz)) {
          // the floor is never empty: ignore downward openings at z = 0
          if (z + dz < 0) continue;
          nx += dx;
          ny += dy;
          nz += dz;
        }
      }
  const len = Math.hypot(nx, ny, nz);
  let f: number;
  if (len < 0.01) f = 0.7; // interior or ambiguous
  else {
    const lam = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / len;
    f = 0.62 + 0.46 * Math.max(-0.3, lam);
  }
  // contact shadow near the ground and occlusion under overhangs
  if (m.h > 4 && z < 4) f *= 0.84 + 0.16 * (z / 4);
  if (m.get(x, y, z + 2) && m.get(x, y, z + 3) && !m.get(x, y, z + 1)) f *= 0.85;
  return Math.max(0, Math.min(1.5, f));
}
