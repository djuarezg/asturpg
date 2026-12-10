/**
 * A voxel model: w (x, east) × d (y, south) × h (z, up), one palette index per voxel.
 * Rendered by sprite stacking: every z layer becomes one horizontal slice.
 * Model front faces +y (south) at yaw 0.
 */
export type Paint = number | ((x: number, y: number, z: number) => number);

export class VoxelModel {
  readonly data: Uint8Array;

  constructor(
    readonly w: number,
    readonly d: number,
    readonly h: number,
  ) {
    this.data = new Uint8Array(w * d * h);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.d && z < this.h;
  }

  get(x: number, y: number, z: number): number {
    return this.inBounds(x, y, z) ? this.data[x + y * this.w + z * this.w * this.d] : 0;
  }

  set(x: number, y: number, z: number, c: number): void {
    if (this.inBounds(x, y, z)) this.data[x + y * this.w + z * this.w * this.d] = c;
  }

  private paint(p: Paint, x: number, y: number, z: number): void {
    const c = typeof p === 'number' ? p : p(x, y, z);
    if (c >= 0) this.set(x, y, z, c);
  }

  /** Fills an axis-aligned box, bounds inclusive. A paint function may return -1 to skip. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: Paint): this {
    for (let z = z0; z <= z1; z++)
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.paint(p, x, y, z);
    return this;
  }

  /** Ellipsoid centred at (cx, cy, cz). `jitter(x,y,z)` (0..1) roughens the surface. */
  ellipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    p: Paint,
    jitter?: (x: number, y: number, z: number) => number,
  ): this {
    for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++)
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x + 0.5 - cx) / rx;
          const dy = (y + 0.5 - cy) / ry;
          const dz = (z + 0.5 - cz) / rz;
          const limit = jitter ? 1 - 0.25 * jitter(x, y, z) : 1;
          if (dx * dx + dy * dy + dz * dz <= limit) this.paint(p, x, y, z);
        }
    return this;
  }

  /** Vertical cylinder from z0 to z1 inclusive. */
  cylinder(cx: number, cy: number, r: number, z0: number, z1: number, p: Paint): this {
    for (let z = z0; z <= z1; z++)
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          if (dx * dx + dy * dy <= r * r) this.paint(p, x, y, z);
        }
    return this;
  }

  /** Thick 3D line, used for branches and the like. */
  line(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    r: number,
    p: Paint,
  ): this {
    const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)) * 2) + 1;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.ellipsoid(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t, r, r, r, p);
    }
    return this;
  }

  /** Tapered capsule from (x0,y0,z0) radius r0 to (x1,y1,z1) radius r1. */
  capsule(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number, p: Paint): this {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len2 = dx * dx + dy * dy + dz * dz || 1e-9;
    const rm = Math.max(r0, r1);
    for (let z = Math.floor(Math.min(z0, z1) - rm); z <= Math.ceil(Math.max(z0, z1) + rm); z++)
      for (let y = Math.floor(Math.min(y0, y1) - rm); y <= Math.ceil(Math.max(y0, y1) + rm); y++)
        for (let x = Math.floor(Math.min(x0, x1) - rm); x <= Math.ceil(Math.max(x0, x1) + rm); x++) {
          const px = x + 0.5 - x0;
          const py = y + 0.5 - y0;
          const pz = z + 0.5 - z0;
          const t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / len2));
          const ex = px - t * dx;
          const ey = py - t * dy;
          const ez = pz - t * dz;
          const r = r0 + (r1 - r0) * t;
          if (ex * ex + ey * ey + ez * ez <= r * r) this.paint(p, x, y, z);
        }
    return this;
  }

  /**
   * Paints the frontmost (+y) filled voxel in column (x, z), `inset` voxels deep.
   * With `raise`, adds a voxel in front of the surface instead (noses, buttons).
   * Returns the surface y, or -1 if the column is empty.
   */
  front(x: number, z: number, c: number, inset = 0, raise = false): number {
    for (let y = this.d - 1; y >= 0; y--)
      if (this.get(x, y, z)) {
        if (raise) this.set(x, y + 1, z, c);
        else this.set(x, y - inset, z, c);
        return y;
      }
    return -1;
  }

  /** Same as front() but from the back (-y). */
  back(x: number, z: number, c: number): number {
    for (let y = 0; y < this.d; y++)
      if (this.get(x, y, z)) {
        this.set(x, y, z, c);
        return y;
      }
    return -1;
  }
}
