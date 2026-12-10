import { ANIMS, shadowFor } from '../art';
import { TILE } from '../art/ground';
import type { SliceAtlas } from '../engine/atlas';
import type { InstanceBatch } from '../engine/renderer';

/** Kinds of creature and their tuning. Distances in voxels (8 per metre), times in seconds. */
export interface Species {
  rig: string;
  hp: number;
  speed: number;
  damage: number;
  reach: number;
  windup: number;
  recover: number;
  sight: number;
  radius: number;
  xp: number;
  coins: [number, number];
  /** Lunges forward during the strike (wolves, boars). */
  lunge: number;
  shadow: number;
}

export const SPECIES: Record<string, Species> = {
  trasgu: { rig: 'trasgu', hp: 3, speed: 52, damage: 1, reach: 22, windup: 0.45, recover: 0.6, sight: 150, radius: 7, xp: 3, coins: [1, 3], lunge: 30, shadow: 10 },
  wolf: { rig: 'wolf', hp: 4, speed: 92, damage: 1, reach: 26, windup: 0.4, recover: 0.8, sight: 210, radius: 8, xp: 5, coins: [0, 2], lunge: 110, shadow: 14 },
  boar: { rig: 'boar', hp: 7, speed: 70, damage: 2, reach: 28, windup: 0.7, recover: 1.1, sight: 170, radius: 10, xp: 8, coins: [1, 3], lunge: 160, shadow: 18 },
  bandit: { rig: 'bandit', hp: 6, speed: 60, damage: 2, reach: 28, windup: 0.55, recover: 0.7, sight: 190, radius: 7, xp: 10, coins: [3, 7], lunge: 25, shadow: 10 },
};

/** Animation state for a baked rig. */
export class Animator {
  anim = 'idle';
  t = Math.random() * 2;
  constructor(readonly rig: string) {}

  play(anim: string, restart = false): void {
    if (!ANIMS[this.rig]?.[anim]) anim = 'idle';
    if (anim === this.anim && !restart) return;
    this.anim = anim;
    // loops start at a random point so a crowd never moves in lockstep
    this.t = ANIMS[this.rig][anim].loop ? Math.random() * 2 : 0;
  }

  get info() {
    return ANIMS[this.rig][this.anim];
  }

  get frame(): number {
    const a = this.info;
    const f = Math.floor(this.t * a.fps);
    return a.loop ? f % a.frames : Math.min(f, a.frames - 1);
  }

  get done(): boolean {
    const a = this.info;
    return !a.loop && this.t * a.fps >= a.frames;
  }

  get model(): string {
    return `${this.rig}:${this.anim}:${this.frame}`;
  }
}

/** Facing yaw for a world direction: models face +y at yaw 0. */
export const yawOf = (dx: number, dy: number) => Math.atan2(-dx, dy);

export abstract class Actor {
  x: number;
  y: number;
  z = 0;
  face = 0;
  vx = 0;
  vy = 0;
  hp: number;
  maxHp: number;
  flash = 0;
  dead = false;
  readonly anim: Animator;

  constructor(x: number, y: number, rig: string, hp: number, readonly radius: number, readonly shadowR: number) {
    this.x = x;
    this.y = y;
    this.hp = this.maxHp = hp;
    this.anim = new Animator(rig);
  }

  get tx(): number {
    return Math.floor(this.x / TILE);
  }
  get ty(): number {
    return Math.floor(this.y / TILE);
  }

  draw(batch: InstanceBatch, shadows: InstanceBatch, atlas: SliceAtlas, row = 0): void {
    const flash = this.flash > 0 ? (this.flash > 0.12 ? 0.85 : -0.6) : 0;
    batch.add(atlas.get(this.anim.model), this.x, this.y, this.z, this.face, row, flash);
    if (!this.dead || !this.anim.done) shadows.add(atlas.get(shadowFor(this.shadowR)), this.x, this.y, -0.3, 0);
  }
}
