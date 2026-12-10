import { EMISSIVE, PALETTE_RGB } from './palette';
import type { VoxelModel } from './voxel';

/** A model baked into the atlas: one UV rect per non-empty slice. */
export interface StackedModel {
  name: string;
  w: number;
  d: number;
  h: number;
  /** z index of each stored slice (empty slices are skipped). */
  sliceZ: Int16Array;
  /** u0, v0, u1, v1 per stored slice, normalised. */
  sliceUV: Float32Array;
}

const PAD = 1;

/**
 * Packs model slices into one RGBA texture with a simple shelf packer and bakes
 * lighting into the colours: tops are lit, covered voxels (seen as the sides of the
 * stack) are darker, with a fixed light from the south-east. Pure data, no GL.
 */
export class SliceAtlas {
  readonly pixels: Uint8Array;
  private shelfX = 0;
  private shelfY = 0;
  private shelfH = 0;
  readonly models = new Map<string, StackedModel>();

  constructor(readonly size: number) {
    this.pixels = new Uint8Array(size * size * 4);
  }

  private alloc(w: number, h: number): [number, number] {
    const pw = w + PAD * 2;
    const ph = h + PAD * 2;
    if (this.shelfX + pw > this.size) {
      this.shelfY += this.shelfH;
      this.shelfX = 0;
      this.shelfH = 0;
    }
    if (this.shelfY + ph > this.size) throw new Error(`Slice atlas full (${this.size}px)`);
    const pos: [number, number] = [this.shelfX + PAD, this.shelfY + PAD];
    this.shelfX += pw;
    this.shelfH = Math.max(this.shelfH, ph);
    return pos;
  }

  /** Fraction of the atlas height used so far. */
  get usage(): number {
    return (this.shelfY + this.shelfH) / this.size;
  }

  add(name: string, m: VoxelModel): StackedModel {
    const zs: number[] = [];
    const uvs: number[] = [];
    for (let z = 0; z < m.h; z++) {
      let any = false;
      for (let i = z * m.w * m.d, e = i + m.w * m.d; i < e; i++)
        if (m.data[i]) {
          any = true;
          break;
        }
      if (!any) continue;
      const [ax, ay] = this.alloc(m.w, m.d);
      for (let y = 0; y < m.d; y++)
        for (let x = 0; x < m.w; x++) {
          const c = m.get(x, y, z);
          if (!c) continue;
          const f = EMISSIVE.has(c) ? 1 : shade(m, x, y, z);
          const [r, g, b] = PALETTE_RGB[c];
          const o = ((ay + y) * this.size + ax + x) * 4;
          this.pixels[o] = Math.min(255, r * f);
          this.pixels[o + 1] = Math.min(255, g * f);
          this.pixels[o + 2] = Math.min(255, b * f);
          this.pixels[o + 3] = EMISSIVE.has(c) ? 250 : 255; // alpha 250 marks emissive texels
        }
      this.extrude(ax, ay, m.w, m.d);
      zs.push(z);
      uvs.push(ax / this.size, ay / this.size, (ax + m.w) / this.size, (ay + m.d) / this.size);
    }
    const model: StackedModel = {
      name,
      w: m.w,
      d: m.d,
      h: m.h,
      sliceZ: Int16Array.from(zs),
      sliceUV: Float32Array.from(uvs),
    };
    this.models.set(name, model);
    return model;
  }

  /**
   * Copies a slice's border texels into its 1px padding. Quads are drawn slightly
   * oversized so neighbouring ground tiles overlap instead of leaving hairline cracks;
   * the extra sliver samples this padding and so shows the edge colour.
   */
  private extrude(ax: number, ay: number, w: number, d: number): void {
    const px = this.pixels;
    const copy = (sx: number, sy: number, dx: number, dy: number) => {
      const so = (sy * this.size + sx) * 4;
      const o = (dy * this.size + dx) * 4;
      px[o] = px[so];
      px[o + 1] = px[so + 1];
      px[o + 2] = px[so + 2];
      px[o + 3] = px[so + 3];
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
}

/** Baked light factor for one voxel. */
export function shade(m: VoxelModel, x: number, y: number, z: number): number {
  const top = !m.get(x, y, z + 1);
  let f = top ? 1.0 : 0.74;
  if (!top) {
    if (!m.get(x + 1, y, z)) f += 0.1; // east faces catch the light
    if (!m.get(x - 1, y, z)) f -= 0.06;
    if (!m.get(x, y + 1, z)) f += 0.05; // south faces
  } else if (m.h > 1) {
    // tiny bevel on top edges keeps flat roofs readable
    if (!m.get(x - 1, y, z) || !m.get(x, y - 1, z)) f += 0.06;
  }
  // ground-contact ambient occlusion
  if (m.h > 4 && z < 6) f *= 0.84 + 0.16 * (z / 6);
  return f;
}
