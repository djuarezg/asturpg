import { TILE } from '../art/ground';

export enum Ground {
  Grass,
  Sand,
  Water,
  Shore,
  Cobble,
  Dirt,
}

export const GROUND_MODEL: Record<Ground, string> = {
  [Ground.Grass]: 'grass',
  [Ground.Sand]: 'sand',
  [Ground.Water]: 'water',
  [Ground.Shore]: 'shore',
  [Ground.Cobble]: 'cobble',
  [Ground.Dirt]: 'dirt',
};

/** A static object placed in the world, positioned in voxel units. */
export interface Placement {
  model: string;
  x: number;
  y: number;
  yaw: number;
}

export interface Npc {
  model: string;
  x: number;
  y: number;
  yaw: number;
  name: string;
  line: string;
}

/** Tile map plus the objects standing on it. One tile = 32 voxels ≈ 3 m. */
export class World {
  readonly ground: Uint8Array;
  readonly blocked: Uint8Array;
  readonly props: Placement[] = [];
  readonly npcs: Npc[] = [];
  spawn: [number, number] = [0, 0];

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.ground = new Uint8Array(w * h);
    this.blocked = new Uint8Array(w * h);
  }

  inside(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h;
  }

  setGround(tx: number, ty: number, g: Ground): void {
    if (!this.inside(tx, ty)) return;
    this.ground[ty * this.w + tx] = g;
    this.blocked[ty * this.w + tx] = g === Ground.Water || g === Ground.Shore ? 1 : 0;
  }

  getGround(tx: number, ty: number): Ground {
    return this.ground[ty * this.w + tx] as Ground;
  }

  block(tx0: number, ty0: number, tx1 = tx0, ty1 = ty0): void {
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (this.inside(x, y)) this.blocked[y * this.w + x] = 1;
  }

  isFree(tx: number, ty: number): boolean {
    return this.inside(tx, ty) && !this.blocked[ty * this.w + tx];
  }

  /** Places a model centred on a tile-space point (may be fractional, e.g. 12 = tile edge). */
  place(model: string, tx: number, ty: number, yaw = 0): void {
    this.props.push({ model, x: tx * TILE, y: ty * TILE, yaw });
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

  /** Moves a circle by (dx, dy), sliding along walls. Returns the new position. */
  move(x: number, y: number, dx: number, dy: number, r: number): [number, number] {
    if (!this.collides(x + dx, y, r)) x += dx;
    if (!this.collides(x, y + dy, r)) y += dy;
    return [x, y];
  }
}
