import { VoxelModel } from './voxel';

/**
 * Minimal voxel rigging. A rig is a tree of parts, each a small voxel model with a
 * pivot (its joint). A pose rotates/translates parts; `bake` rasterises the posed rig
 * into one VoxelModel by inverse-mapping every target voxel, so rotations never leave holes.
 * Rotation order is Rz·Ry·Rx. Positive rx swings a hanging limb forward (+y).
 */
export type Vec3 = [number, number, number];

export interface Part {
  name: string;
  parent?: string;
  model: VoxelModel;
  /** Joint position inside the part, in part voxel coordinates. */
  pivot: Vec3;
  /** Joint position relative to the parent's joint (or to the grid origin for the root). */
  at: Vec3;
}

export interface Joint {
  r?: Vec3;
  t?: Vec3;
}
export type Pose = Record<string, Joint>;

type Mat = number[]; // 3x3 row-major

function rot([rx, ry, rz]: Vec3): Mat {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  const X = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const Y = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const Z = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return mul(Z, mul(Y, X));
}

function mul(a: Mat, b: Mat): Mat {
  const o = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
  return o;
}

function apply(m: Mat, v: Vec3): Vec3 {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}

export function bake(parts: Part[], pose: Pose, w: number, d: number, h: number): VoxelModel {
  const out = new VoxelModel(w, d, h);
  const world = new Map<string, { R: Mat; T: Vec3 }>();
  for (const p of parts) {
    const j = pose[p.name] ?? {};
    const local = rot(j.r ?? [0, 0, 0]);
    const off: Vec3 = [p.at[0] + (j.t?.[0] ?? 0), p.at[1] + (j.t?.[1] ?? 0), p.at[2] + (j.t?.[2] ?? 0)];
    let R: Mat;
    let T: Vec3;
    if (p.parent) {
      const par = world.get(p.parent);
      if (!par) throw new Error(`parent ${p.parent} must come before ${p.name}`);
      R = mul(par.R, local);
      const o = apply(par.R, off);
      T = [par.T[0] + o[0], par.T[1] + o[1], par.T[2] + o[2]];
    } else {
      R = local;
      T = off;
    }
    world.set(p.name, { R, T });

    const m = p.model;
    // bounds of the posed part
    let lo: Vec3 = [Infinity, Infinity, Infinity];
    let hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const cx of [0, m.w])
      for (const cy of [0, m.d])
        for (const cz of [0, m.h]) {
          const q = apply(R, [cx - p.pivot[0], cy - p.pivot[1], cz - p.pivot[2]]);
          for (let i = 0; i < 3; i++) {
            lo[i] = Math.min(lo[i], q[i] + T[i]);
            hi[i] = Math.max(hi[i], q[i] + T[i]);
          }
        }
    const Rt = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
    for (let z = Math.max(0, Math.floor(lo[2])); z < Math.min(h, Math.ceil(hi[2])); z++)
      for (let y = Math.max(0, Math.floor(lo[1])); y < Math.min(d, Math.ceil(hi[1])); y++)
        for (let x = Math.max(0, Math.floor(lo[0])); x < Math.min(w, Math.ceil(hi[0])); x++) {
          const q = apply(Rt, [x + 0.5 - T[0], y + 0.5 - T[1], z + 0.5 - T[2]]);
          const c = m.get(Math.floor(q[0] + p.pivot[0]), Math.floor(q[1] + p.pivot[1]), Math.floor(q[2] + p.pivot[2]));
          if (c) out.set(x, y, z, c);
        }
  }
  return out;
}
