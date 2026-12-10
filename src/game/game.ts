import { TILE } from '../art/ground';
import type { SliceAtlas } from '../engine/atlas';
import type { Input } from '../engine/input';
import { paletteRow } from '../engine/palette';
import type { InstanceBatch, Renderer, View } from '../engine/renderer';
import { hash, mulberry32 } from '../engine/rng';
import { t, lines } from '../i18n';
import type { Hud } from '../ui/hud';
import { ChunkManager } from '../world/chunks';
import { GROUND, isWater } from '../world/format';
import type { WorldMap } from '../world/map';
import { Actor, SPECIES, yawOf, type Species } from './actors';
import { formatHour, tintAt } from './daylight';
import type { Sfx } from './sfx';

const PLAYER_SPEED = 78;
const RUN_SPEED = 118;
const ROLL_SPEED = 210;
const ROLL_TIME = 0.34;
const ATTACK_REACH = 34;
const ATTACK_ARC = 1.25; // radians either side of facing
const ACTIVE_RADIUS = 32 * TILE;
const DESPAWN_RADIUS = 48 * TILE;

type EnemyState = 'idle' | 'wander' | 'chase' | 'windup' | 'strike' | 'recover' | 'hurt' | 'dead';

class Player extends Actor {
  xp = 0;
  level = 1;
  coins = 0;
  attackT = -1;
  attackHit = false;
  combo = 0;
  rollT = -1;
  rollDx = 0;
  rollDy = 0;
  invuln = 0;
  hurtT = 0;
  deadT = 0;
  constructor(x: number, y: number) {
    super(x, y, 'hero', 10, 6, 10);
  }
  get xpNext(): number {
    return 10 + (this.level - 1) * 8;
  }
}

class Enemy extends Actor {
  state: EnemyState = 'idle';
  stateT = 0;
  hit = false;
  wanderX = 0;
  wanderY = 0;
  constructor(
    x: number,
    y: number,
    readonly kind: string,
    readonly sp: Species,
    readonly home: number,
  ) {
    super(x, y, sp.rig, sp.hp, sp.radius, sp.shadow);
    this.wanderX = x;
    this.wanderY = y;
    this.face = hash(x, y) * Math.PI * 2;
  }
  set(s: EnemyState): void {
    this.state = s;
    this.stateT = 0;
  }
}

class Villager extends Actor {
  targetX: number;
  targetY: number;
  waitT = 0;
  readonly row: number;
  readonly line: number;
  constructor(x: number, y: number, rig: string, seed: number) {
    super(x, y, rig, 1, 6, 10);
    this.targetX = x;
    this.targetY = y;
    const tunics = ['LI', 'CR', 'CG', 'O', 'TR', 'CB', 'P'];
    const pick = tunics[Math.floor(hash(seed) * tunics.length)];
    const from = rig === 'villager_m' ? 'LI' : 'CB';
    this.row = pick === from ? 0 : paletteRow({ [`${from}0`]: `${pick}0`, [`${from}1`]: `${pick}1` } as never);
    this.line = seed;
  }
}

interface Drop {
  x: number;
  y: number;
  z: number;
  vz: number;
  kind: 'coin' | 'heart';
  t: number;
}

interface Particle {
  model: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  yaw: number;
}

interface Slash {
  x: number;
  y: number;
  yaw: number;
  t: number;
}

interface Spawner {
  x: number;
  y: number;
  kind: string;
  alive: number;
  cooldown: number;
}

/** The running game: one map, the hero, enemies, villagers, drops and effects. */
export class Game {
  readonly chunks: ChunkManager;
  readonly player: Player;
  readonly enemies: Enemy[] = [];
  readonly villagers: Villager[] = [];
  readonly drops: Drop[] = [];
  readonly particles: Particle[] = [];
  readonly slashes: Slash[] = [];
  private readonly spawners: Spawner[];
  private readonly dyn: InstanceBatch;
  private readonly dynShadow: InstanceBatch;
  private readonly silhouette: InstanceBatch;
  readonly view: View = { x: 0, y: 0, angle: 0.6, tint: [1, 1, 1], night: 0, time: 0, shake: 0 };
  hour = 10.5;
  daySpeed = 1 / 30; // game hours per real second: a day lasts 12 minutes
  private hitStop = 0;
  private shake = 0;
  private hurtTint = 0;
  private readonly rand = mulberry32(1234);
  private talking: Villager | null = null;
  private place = '';
  private placeT = 0;
  kills = 0;
  /** Debug: player attacks on its own (for screenshots). */
  autoFight = false;

  constructor(
    readonly world: WorldMap,
    readonly atlas: SliceAtlas,
    readonly renderer: Renderer,
    readonly input: Input,
    readonly hud: Hud,
    readonly sfx: Sfx,
  ) {
    this.chunks = new ChunkManager(world, atlas, renderer);
    const [sx, sy] = world.meta.start;
    this.player = new Player(sx * TILE, sy * TILE);
    this.player.face = yawOf(0, 1);
    this.view.x = this.player.x;
    this.view.y = this.player.y;
    this.spawners = world.meta.spawns.map(([x, y, kind]) => ({ x: x * TILE, y: y * TILE, kind, alive: 0, cooldown: 0 }));
    this.dyn = renderer.createBatch(true, 4096);
    this.dynShadow = renderer.createBatch(true, 256);
    this.silhouette = renderer.createBatch(true, 256);
  }

  teleport(tx: number, ty: number): void {
    const f = this.world.nearestFree(Math.floor(tx), Math.floor(ty), 30);
    if (!f) return;
    this.player.x = (f[0] + 0.5) * TILE;
    this.player.y = (f[1] + 0.5) * TILE;
    this.view.x = this.player.x;
    this.view.y = this.player.y;
  }

  /** Spawns a group of enemies right next to the player (debug and demo). */
  spawnNear(kind: string, n: number, dist = 70): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4;
      const x = this.player.x + Math.cos(a) * dist;
      const y = this.player.y + Math.sin(a) * dist;
      if (!this.world.collides(x, y, 8)) this.enemies.push(new Enemy(x, y, kind, SPECIES[kind], -1));
    }
  }

  update(dt: number): void {
    dt = Math.min(dt, 1 / 20);
    const inp = this.input;
    inp.poll();
    if (inp.hit('map')) this.hud.toggleMap();
    if (inp.hit('stats')) this.hud.showStats = !this.hud.showStats;
    if (inp.hit('resetCam')) this.view.angle = 0.6;
    if (inp.zoomDelta || inp.hit('zoomIn') || inp.hit('zoomOut')) {
      const z = this.renderer.zoom + Math.sign(inp.zoomDelta) + (inp.hit('zoomIn') ? 1 : 0) - (inp.hit('zoomOut') ? 1 : 0);
      this.renderer.zoom = Math.max(-1, Math.min(3, z));
    }
    this.view.angle += inp.rotate() * dt * 1.6 + inp.rotateDelta;

    this.hour = (this.hour + dt * this.daySpeed) % 24;
    this.view.time += dt;
    this.shake = Math.max(0, this.shake - dt * 3);
    this.hurtTint = Math.max(0, this.hurtTint - dt * 2);

    if (this.hitStop > 0) {
      this.hitStop -= dt;
      inp.endFrame();
      return;
    }

    if (this.talking) {
      if (inp.hit('talk') || inp.hit('attack') || Math.hypot(this.talking.x - this.player.x, this.talking.y - this.player.y) > 60) {
        this.talking = null;
        this.hud.closeDialog();
      }
    }

    this.updatePlayer(dt);
    this.updateSpawns(dt);
    for (const e of this.enemies) this.updateEnemy(e, dt);
    this.updateVillagers(dt);
    this.updateDrops(dt);
    this.updateFx(dt);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const far = Math.hypot(e.x - this.player.x, e.y - this.player.y) > DESPAWN_RADIUS;
      if ((e.dead && e.stateT > 4) || far) {
        if (e.home >= 0) {
          this.spawners[e.home].alive--;
          if (e.dead) this.spawners[e.home].cooldown = 90;
        }
        this.enemies.splice(i, 1);
      }
    }

    // camera follows the player with a little lead
    const p = this.player;
    const lx = p.x + p.vx * 0.25;
    const ly = p.y + p.vy * 0.25;
    const k = 1 - Math.exp(-dt * 6);
    this.view.x += (lx - this.view.x) * k;
    this.view.y += (ly - this.view.y) * k;
    this.view.tint = tintAt(this.hour);
    const h = this.hour;
    this.view.night = h < 6 || h > 20.5 ? 1 : h < 7.5 ? (7.5 - h) / 1.5 : h > 19 ? (h - 19) / 1.5 : 0;
    this.view.shake = this.hurtTint;

    const place = this.world.placeName(p.x / TILE, p.y / TILE);
    if (place && place !== this.place) {
      this.place = place;
      this.placeT = 3.5;
      this.hud.showPlace(place);
    }
    this.placeT -= dt;
    inp.endFrame();
  }

  private moveDir(): [number, number] {
    const [sx, sy] = this.input.move();
    const c = Math.cos(this.view.angle);
    const s = Math.sin(this.view.angle);
    return [sx * c + sy * s, -sx * s + sy * c];
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    const inp = this.input;
    p.anim.t += dt;
    p.flash = Math.max(0, p.flash - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    if (p.dead) {
      p.deadT += dt;
      if (p.deadT > 2.5) this.respawn();
      return;
    }
    let [mx, my] = this.moveDir();
    if (this.autoFight) {
      const target = this.nearestEnemy(160);
      if (target) {
        const d = Math.hypot(target.x - p.x, target.y - p.y);
        if (d > ATTACK_REACH - 6) [mx, my] = [(target.x - p.x) / d, (target.y - p.y) / d];
        else {
          mx = my = 0;
          p.face = yawOf(target.x - p.x, target.y - p.y);
          if (p.attackT < 0) this.startAttack();
        }
      }
    }

    if (p.rollT >= 0) {
      p.rollT += dt;
      const f = 1 - p.rollT / ROLL_TIME;
      [p.x, p.y] = this.world.move(p.x, p.y, p.rollDx * ROLL_SPEED * f * dt, p.rollDy * ROLL_SPEED * f * dt, p.radius);
      if (p.rollT > 0.05 && Math.random() < 0.5) this.dust(p.x, p.y);
      if (p.rollT >= ROLL_TIME) {
        p.rollT = -1;
        p.anim.play('idle');
      }
      return;
    }
    if (p.hurtT > 0) {
      p.hurtT -= dt;
      [p.x, p.y] = this.world.move(p.x, p.y, p.vx * dt, p.vy * dt, p.radius);
      p.vx *= 0.85;
      p.vy *= 0.85;
      if (p.hurtT <= 0) p.anim.play('idle');
      return;
    }

    if (inp.hit('roll') && (mx || my || p.attackT < 0)) {
      const [dx, dy] = mx || my ? [mx, my] : [-Math.sin(p.face), Math.cos(p.face)];
      const l = Math.hypot(dx, dy) || 1;
      p.rollDx = dx / l;
      p.rollDy = dy / l;
      p.face = yawOf(p.rollDx, p.rollDy);
      p.rollT = 0;
      p.attackT = -1;
      p.invuln = ROLL_TIME * 0.9;
      p.anim.play('roll', true);
      this.sfx.roll();
      return;
    }
    if (inp.hit('talk') && !this.talking) {
      const v = this.nearestVillager(40);
      if (v) {
        this.talking = v;
        v.face = yawOf(p.x - v.x, p.y - v.y);
        v.waitT = 4;
        const ls = lines('villager');
        this.hud.openDialog(t(v.anim.rig === 'villager_m' ? 'villagerM' : 'villagerF'), ls[v.line % ls.length]);
        this.sfx.talk();
      }
    }
    if (inp.hit('attack') && !this.talking) {
      if (p.attackT < 0 || p.attackT > 0.2) this.startAttack();
    }

    if (p.attackT >= 0) {
      p.attackT += dt;
      // lunge a little at the start of the swing
      if (p.attackT < 0.1) {
        [p.x, p.y] = this.world.move(p.x, p.y, -Math.sin(p.face) * 60 * dt, Math.cos(p.face) * 60 * dt, p.radius);
      }
      if (!p.attackHit && p.attackT > 0.07) {
        p.attackHit = true;
        this.playerStrike();
      }
      if (p.anim.done) {
        p.attackT = -1;
        p.anim.play('idle');
      }
      return;
    }

    const len = Math.hypot(mx, my);
    if (len > 0.1) {
      const speed = this.input.running() ? RUN_SPEED : PLAYER_SPEED;
      p.vx = mx * speed;
      p.vy = my * speed;
      [p.x, p.y] = this.world.move(p.x, p.y, p.vx * dt, p.vy * dt, p.radius);
      const target = yawOf(mx, my);
      p.face = turn(p.face, target, dt * 14);
      p.anim.play(this.input.running() ? 'run' : 'walk');
    } else {
      p.vx = p.vy = 0;
      p.anim.play('idle');
    }
  }

  private startAttack(): void {
    const p = this.player;
    const [mx, my] = this.moveDir();
    if (mx || my) p.face = yawOf(mx, my);
    else {
      const e = this.nearestEnemy(ATTACK_REACH + 20);
      if (e) p.face = yawOf(e.x - p.x, e.y - p.y);
    }
    p.attackT = 0;
    p.attackHit = false;
    p.anim.play('attack', true);
    this.slashes.push({ x: p.x, y: p.y, yaw: p.face, t: 0 });
    this.sfx.swing();
  }

  private playerStrike(): void {
    const p = this.player;
    const fx = -Math.sin(p.face);
    const fy = Math.cos(p.face);
    let hits = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > ATTACK_REACH + e.radius) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dy * fy) / (d || 1))));
      if (ang > ATTACK_ARC && d > e.radius + 4) continue;
      hits++;
      const dmg = 1 + Math.floor((p.level - 1) / 3);
      this.damageEnemy(e, dmg, dx / (d || 1), dy / (d || 1));
    }
    if (hits) {
      this.hitStop = 0.065;
      this.shake = Math.max(this.shake, 0.35);
      this.sfx.hit();
    }
  }

  private damageEnemy(e: Enemy, dmg: number, nx: number, ny: number): void {
    e.hp -= dmg;
    e.flash = 0.18;
    e.vx = nx * 170;
    e.vy = ny * 170;
    this.hud.floatText(this.renderer.projectCss(this.view, e.x, e.y, 40), `${dmg}`, 'dmg');
    for (let i = 0; i < 5; i++) this.spark(e.x, e.y, 18);
    if (e.hp <= 0) {
      e.dead = true;
      e.set('dead');
      e.anim.play('death', true);
      this.kills++;
      this.sfx.kill();
      this.gainXp(e.sp.xp);
      const [lo, hi] = e.sp.coins;
      const n = lo + Math.floor(this.rand() * (hi - lo + 1));
      for (let i = 0; i < n; i++) this.drop(e.x, e.y, 'coin');
      if (this.rand() < 0.3 || this.player.hp <= 3) this.drop(e.x, e.y, 'heart');
    } else {
      e.set('hurt');
      e.anim.play('hurt', true);
    }
  }

  private gainXp(n: number): void {
    const p = this.player;
    p.xp += n;
    this.hud.floatText(this.renderer.projectCss(this.view, p.x, p.y, 56), `+${n} XP`, 'xp');
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext;
      p.level++;
      p.maxHp += 2;
      p.hp = p.maxHp;
      this.sfx.levelUp();
      this.hud.toast(`${t('levelUp')} ${p.level}`);
      for (let i = 0; i < 16; i++) this.spark(p.x, p.y, 24, 'coin');
    }
  }

  private damagePlayer(dmg: number, fromX: number, fromY: number): void {
    const p = this.player;
    if (p.invuln > 0 || p.dead) return;
    p.hp -= dmg;
    p.flash = 0.25;
    p.invuln = 0.8;
    const d = Math.hypot(p.x - fromX, p.y - fromY) || 1;
    p.vx = ((p.x - fromX) / d) * 150;
    p.vy = ((p.y - fromY) / d) * 150;
    p.attackT = -1;
    p.hurtT = 0.25;
    p.anim.play('hurt', true);
    this.hurtTint = 1;
    this.shake = 1;
    this.hitStop = 0.05;
    this.sfx.hurt();
    this.hud.floatText(this.renderer.projectCss(this.view, p.x, p.y, 48), `-${dmg}`, 'hurt');
    if (p.hp <= 0) {
      p.hp = 0;
      p.dead = true;
      p.deadT = 0;
      p.anim.play('death', true);
      this.hud.toast(t('youFell'));
    }
  }

  private respawn(): void {
    const p = this.player;
    p.dead = false;
    p.hp = p.maxHp;
    p.coins = Math.floor(p.coins / 2);
    p.anim.play('idle', true);
    p.invuln = 2;
    const [sx, sy] = this.world.meta.start;
    p.x = sx * TILE;
    p.y = sy * TILE;
    this.view.x = p.x;
    this.view.y = p.y;
    for (const e of this.enemies) if (e.home >= 0) this.spawners[e.home].alive--;
    this.enemies.length = 0;
  }

  private nearestEnemy(r: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = r;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  private nearestVillager(r: number): Villager | null {
    let best: Villager | null = null;
    let bd = r;
    for (const v of this.villagers) {
      const d = Math.hypot(v.x - this.player.x, v.y - this.player.y);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  private updateSpawns(dt: number): void {
    const p = this.player;
    this.spawners.forEach((s, i) => {
      s.cooldown -= dt;
      if (s.alive > 0 || s.cooldown > 0) return;
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d > ACTIVE_RADIUS || d < 17 * TILE) return; // appear off screen
      const n = s.kind === 'boar' ? 1 : s.kind === 'bandit' ? 2 : 2 + Math.floor(this.rand() * 2);
      for (let k = 0; k < n; k++) {
        const x = s.x + (this.rand() - 0.5) * 40;
        const y = s.y + (this.rand() - 0.5) * 40;
        if (this.world.collides(x, y, 8)) continue;
        this.enemies.push(new Enemy(x, y, s.kind, SPECIES[s.kind], i));
        s.alive++;
      }
      s.cooldown = 5;
    });
  }

  private updateEnemy(e: Enemy, dt: number): void {
    const p = this.player;
    const sp = e.sp;
    e.anim.t += dt;
    e.stateT += dt;
    e.flash = Math.max(0, e.flash - dt);
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.hypot(dx, dy);
    const seen = !p.dead && dist < sp.sight;
    // knockback
    if (Math.abs(e.vx) + Math.abs(e.vy) > 1) {
      [e.x, e.y] = this.world.move(e.x, e.y, e.vx * dt, e.vy * dt, e.radius);
      e.vx *= Math.exp(-dt * 10);
      e.vy *= Math.exp(-dt * 10);
    }
    const step = (tx: number, ty: number, speed: number) => {
      const l = Math.hypot(tx, ty) || 1;
      [e.x, e.y] = this.world.move(e.x, e.y, (tx / l) * speed * dt, (ty / l) * speed * dt, e.radius);
      e.face = turn(e.face, yawOf(tx, ty), dt * 10);
    };
    switch (e.state) {
      case 'dead':
        return;
      case 'hurt':
        if (e.stateT > 0.3) e.set(seen ? 'chase' : 'idle');
        return;
      case 'idle':
      case 'wander': {
        if (seen) {
          e.set('chase');
          break;
        }
        if (e.state === 'idle') {
          e.anim.play('idle');
          if (e.stateT > 1.5 + hash(e.x, e.stateT) * 2) {
            e.wanderX = e.x + (this.rand() - 0.5) * 120;
            e.wanderY = e.y + (this.rand() - 0.5) * 120;
            e.set('wander');
          }
        } else {
          e.anim.play('walk');
          const wx = e.wanderX - e.x;
          const wy = e.wanderY - e.y;
          if (Math.hypot(wx, wy) < 6 || e.stateT > 3) e.set('idle');
          else step(wx, wy, sp.speed * 0.4);
        }
        break;
      }
      case 'chase':
        if (!seen || dist > sp.sight * 1.4) {
          e.set('idle');
          break;
        }
        e.anim.play('walk');
        if (dist < sp.reach + p.radius) e.set('windup');
        else {
          // spread out around the player instead of stacking up
          let ax = dx;
          let ay = dy;
          for (const o of this.enemies)
            if (o !== e && !o.dead) {
              const ox = e.x - o.x;
              const oy = e.y - o.y;
              const od = Math.hypot(ox, oy);
              if (od < 20 && od > 0) {
                ax += (ox / od) * 40;
                ay += (oy / od) * 40;
              }
            }
          step(ax, ay, sp.speed);
        }
        break;
      case 'windup':
        e.face = turn(e.face, yawOf(dx, dy), dt * 8);
        e.anim.play('attack');
        e.anim.t = 0; // hold the first frame as the tell
        e.flash = Math.sin(e.stateT * 40) > 0.6 ? 0.05 : e.flash;
        if (e.stateT > sp.windup) {
          e.set('strike');
          e.hit = false;
          e.anim.play('attack', true);
          e.vx = -Math.sin(e.face) * sp.lunge;
          e.vy = Math.cos(e.face) * sp.lunge;
        }
        break;
      case 'strike': {
        if (!e.hit && e.stateT > 0.08) {
          e.hit = true;
          const fx = -Math.sin(e.face);
          const fy = Math.cos(e.face);
          const along = dx * fx + dy * fy;
          if (dist < sp.reach + p.radius + 4 && along > -4) this.damagePlayer(sp.damage, e.x, e.y);
        }
        if (e.anim.done) e.set('recover');
        break;
      }
      case 'recover':
        e.anim.play('idle');
        if (e.stateT > sp.recover) e.set(seen ? 'chase' : 'idle');
        break;
    }
  }

  private updateVillagers(dt: number): void {
    const p = this.player;
    // keep a handful of villagers around the player on streets and plazas
    for (let i = this.villagers.length - 1; i >= 0; i--) {
      const v = this.villagers[i];
      if (Math.hypot(v.x - p.x, v.y - p.y) > 34 * TILE) this.villagers.splice(i, 1);
    }
    for (let k = 0; k < 4; k++) if (this.villagers.length < 10 && this.rand() < dt * 2) {
      const a = this.rand() * Math.PI * 2;
      // fill the streets around a fresh start, later spawn just off screen
      const r = (this.villagers.length < 5 && this.view.time < 2 ? 4 + this.rand() * 20 : 18 + this.rand() * 12) * TILE;
      const tx = Math.floor((p.x + Math.cos(a) * r) / TILE);
      const ty = Math.floor((p.y + Math.sin(a) * r) / TILE);
      const g = this.world.groundAt(tx, ty);
      if ((g === GROUND.PLAZA || g === GROUND.COBBLE) && this.world.isFree(tx, ty)) {
        const seed = Math.floor(this.rand() * 1e6);
        this.villagers.push(new Villager((tx + 0.5) * TILE, (ty + 0.5) * TILE, seed % 2 ? 'villager_m' : 'villager_f', seed));
      }
    }
    for (const v of this.villagers) {
      v.anim.t += dt;
      if (v === this.talking) {
        v.anim.play('idle');
        continue;
      }
      if (v.waitT > 0) {
        v.waitT -= dt;
        v.anim.play('idle');
        continue;
      }
      const dx = v.targetX - v.x;
      const dy = v.targetY - v.y;
      const d = Math.hypot(dx, dy);
      if (d < 4) {
        v.waitT = 1 + this.rand() * 4;
        // next waypoint: a nearby walkable tile
        for (let tries = 0; tries < 6; tries++) {
          const tx = v.tx + Math.floor((this.rand() - 0.5) * 10);
          const ty = v.ty + Math.floor((this.rand() - 0.5) * 10);
          const g = this.world.groundAt(tx, ty);
          if (this.world.isFree(tx, ty) && !isWater(g) && this.world.clearPath(v.x, v.y, (tx + 0.5) * TILE, (ty + 0.5) * TILE)) {
            v.targetX = (tx + 0.5) * TILE;
            v.targetY = (ty + 0.5) * TILE;
            break;
          }
        }
        continue;
      }
      const ox = v.x;
      const oy = v.y;
      [v.x, v.y] = this.world.move(v.x, v.y, (dx / d) * 30 * dt, (dy / d) * 30 * dt, v.radius);
      if (Math.hypot(v.x - ox, v.y - oy) < 0.01) {
        v.targetX = v.x;
        v.targetY = v.y;
      }
      v.face = turn(v.face, yawOf(dx, dy), dt * 6);
      v.anim.play('walk');
    }
  }

  private drop(x: number, y: number, kind: 'coin' | 'heart'): void {
    this.drops.push({ x: x + (this.rand() - 0.5) * 20, y: y + (this.rand() - 0.5) * 20, z: 10, vz: 60 + this.rand() * 40, kind, t: 0 });
  }

  private updateDrops(dt: number): void {
    const p = this.player;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.t += dt;
      d.vz -= 260 * dt;
      d.z = Math.max(0, d.z + d.vz * dt);
      if (d.z === 0) d.vz = Math.abs(d.vz) > 30 ? -d.vz * 0.4 : 0;
      const dist = Math.hypot(d.x - p.x, d.y - p.y);
      if (d.t > 0.4 && dist < 40 && !p.dead) {
        d.x += ((p.x - d.x) / dist) * 200 * dt;
        d.y += ((p.y - d.y) / dist) * 200 * dt;
      }
      if (d.t > 0.4 && dist < 10 && !p.dead) {
        if (d.kind === 'coin') {
          p.coins++;
          this.sfx.coin();
        } else {
          p.hp = Math.min(p.maxHp, p.hp + 2);
          this.sfx.heal();
        }
        this.drops.splice(i, 1);
      } else if (d.t > 30) this.drops.splice(i, 1);
    }
  }

  private spark(x: number, y: number, z: number, model = 'spark'): void {
    const a = this.rand() * Math.PI * 2;
    const s = 40 + this.rand() * 60;
    this.particles.push({ model, x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: 50 + this.rand() * 80, life: 0.5, yaw: a });
  }

  private dust(x: number, y: number): void {
    this.particles.push({ model: 'dust', x: x + (this.rand() - 0.5) * 8, y: y + (this.rand() - 0.5) * 8, z: 1, vx: 0, vy: 0, vz: 12, life: 0.4, yaw: this.rand() * 6 });
  }

  private updateFx(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z = Math.max(0, q.z + q.vz * dt);
      q.vz -= 300 * dt;
      q.vx *= 0.92;
      q.vy *= 0.92;
      if (q.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].t += dt;
      if (this.slashes[i].t > 0.21) this.slashes.splice(i, 1);
    }
  }

  render(): void {
    const view = { ...this.view };
    if (this.shake > 0) {
      view.x += (this.rand() - 0.5) * this.shake * 6;
      view.y += (this.rand() - 0.5) * this.shake * 6;
    }
    this.renderer.resize();
    const { opaque, shadow } = this.chunks.update(view, 4);
    const a = this.atlas;
    const dyn = this.dyn;
    const ds = this.dynShadow;
    dyn.clear();
    ds.clear();
    this.silhouette.clear();
    const p = this.player;
    if (!(p.invuln > 0 && !p.dead && p.rollT < 0 && Math.floor(p.invuln * 16) % 2 === 1)) p.draw(dyn, ds, a);
    if (!p.dead) this.silhouette.add(a.get(p.anim.model), p.x, p.y, p.z, p.face);
    for (const e of this.enemies) e.draw(dyn, ds, a);
    for (const v of this.villagers) v.draw(dyn, ds, a, v.row);
    for (const d of this.drops) {
      const bob = d.z > 0 ? d.z : 2 + Math.sin(d.t * 4) * 2;
      dyn.add(a.get(d.kind), d.x, d.y, bob, d.t * 3);
      ds.add(a.get('shadow10'), d.x, d.y, -0.3, 0);
    }
    for (const q of this.particles) dyn.add(a.get(q.model), q.x, q.y, q.z, q.yaw, 0, q.model === 'spark' ? 0.4 : 0);
    for (const s of this.slashes) {
      const f = Math.min(2, Math.floor(s.t / 0.07));
      dyn.add(a.get(`slash${f}`), s.x, s.y, 14, s.yaw, 0, 0.3);
    }
    this.renderer.render(view, opaque, [...shadow, ds], this.silhouette, [dyn]);

    // HUD
    this.hud.setVitals(p.hp, p.maxHp, p.xp, p.xpNext, p.level, p.coins);
    this.hud.setClock(formatHour(this.hour));
    this.hud.setMapPlayer(p.x / TILE, p.y / TILE, this.view.angle);
    const v = this.talking ? null : this.nearestVillager(40);
    this.hud.setPrompt(v ? this.renderer.projectCss(view, v.x, v.y, 52) : null);
    this.hud.setStats([
      `${t('fps')} ${this.fps.toFixed(0)}`,
      `${t('slices')} ${this.renderer.drawnInstances}`,
      `${t('resolution')} ${this.renderer.width}×${this.renderer.height} ×${this.renderer.scale}`,
      `Chunks ${this.chunks.visible} / ${this.chunks.built}`,
      `Tile ${p.tx}, ${p.ty} · ${this.enemies.length} enem.`,
    ]);
  }

  fps = 60;
}

/** Turns angle a towards b by at most step radians. */
function turn(a: number, b: number, step: number): number {
  let d = (((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
  if (Math.abs(d) > step) d = Math.sign(d) * step;
  return a + d;
}
