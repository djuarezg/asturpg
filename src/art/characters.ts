import { C } from '../engine/palette';
import { hash } from '../engine/rng';
import { bake, type Part, type Pose } from '../engine/rig';
import { VoxelModel } from '../engine/voxel';

/**
 * Rigged voxel characters. Each body part is its own small voxel model; poses rotate
 * the joints and `bake` turns every animation frame into a regular model. Facing +y.
 */

export interface Anim {
  frames: Pose[];
  fps: number;
  loop: boolean;
}
export interface RigDef {
  name: string;
  grid: [number, number, number];
  parts: Part[];
  anims: Record<string, Anim>;
}

const PI = Math.PI;

// ---------------------------------------------------------------------------
// Humanoids

export interface Look {
  skin: [number, number, number];
  hair: number;
  hairStyle: 'short' | 'long' | 'bun' | 'spiky';
  hat?: 'montera' | 'hood' | 'scarf' | 'none';
  hatColor?: number;
  torso: number;
  torsoDark: number;
  trim: number;
  sleeves: number;
  mail?: boolean;
  legs: number;
  boots: number;
  belt: number;
  dress?: number;
  apron?: boolean;
  emblem?: boolean;
  cape?: [number, number];
  weapon?: 'sword' | 'axe' | 'club';
  shield?: boolean;
  beard?: number;
  mask?: boolean;
}

function leg(look: Look): VoxelModel {
  const m = new VoxelModel(5, 7, 13);
  m.box(0, 1, 4, 4, 5, 12, (x, y, z) => (look.mail && z > 6 ? (x + z) % 2 ? C.M2 : C.M1 : z === 12 ? look.legs : x === 4 ? look.legs : y === 1 ? look.legs : look.legs));
  if (look.mail) m.box(0, 5, 7, 4, 5, 8, C.M3); // knee cop
  m.box(0, 1, 0, 4, 6, 3, (_x, y, z) => (z === 0 ? C.LE0 : z === 3 ? C.LE2 : y === 6 ? C.LE2 : look.boots));
  return m;
}

function pelvis(look: Look): VoxelModel {
  const m = new VoxelModel(11, 7, 5);
  m.box(0, 0, 0, 10, 6, 4, look.legs);
  m.box(0, 0, 3, 10, 6, 4, look.belt);
  m.box(4, 6, 3, 6, 6, 4, C.AU1); // buckle
  if (look.emblem) {
    m.box(2, 6, 0, 8, 6, 2, look.torso); // tabard skirt
    m.box(2, 0, 0, 8, 0, 2, look.torso);
  }
  return m;
}

function torso(look: Look): VoxelModel {
  const m = new VoxelModel(12, 8, 12);
  m.box(0, 0, 0, 11, 7, 11, (x, y, z) => {
    if (look.mail && (x < 2 || x > 9)) return (x + z) % 2 ? C.M2 : C.M1;
    const r = hash(x, y, z, 3);
    if (z === 11 && x > 3 && x < 8) return look.trim; // collar
    return r > 0.9 ? look.torsoDark : look.torso;
  });
  // shading: lower back darker, chest highlight
  for (let x = 1; x < 11; x++) m.set(x, 7, 10, look.trim);
  if (look.emblem) {
    m.box(5, 7, 2, 6, 7, 9, C.AU1);
    m.box(3, 7, 6, 8, 7, 7, C.AU1);
    m.box(5, 0, 2, 6, 0, 9, C.AU1);
  }
  if (look.apron) m.box(3, 7, 0, 8, 7, 8, (x, _y, z) => (z === 8 || x === 3 || x === 8 ? C.LI0 : C.LI1));
  if (look.mask) m.box(0, 0, 9, 11, 7, 11, look.hatColor ?? C.CG0); // hood cowl over shoulders
  return m;
}

function arm(look: Look, left: boolean): VoxelModel {
  const m = new VoxelModel(6, 6, 13);
  m.box(1, 1, 3, 4, 4, 12, (x, _y, z) => (look.mail ? ((x + z) % 2 ? C.M2 : C.M1) : z < 6 ? look.sleeves : look.sleeves));
  m.box(1, 1, 3, 4, 4, 4, look.mail ? C.LE1 : look.sleeves === look.torso ? look.torsoDark : look.sleeves); // cuff
  m.box(1, 1, 0, 4, 4, 2, look.skin[1]);
  m.set(left ? 4 : 1, 4, 1, look.skin[0]); // thumb shading
  if (look.mail) m.box(0, 0, 9, 5, 5, 12, (x, _y, z) => (z === 12 ? C.M3 : x === (left ? 0 : 5) ? C.M3 : C.M2)); // pauldron
  return m;
}

function head(look: Look): VoxelModel {
  // skull occupies x 1..10, y 1..11, z 4..14; pivot at neck (z 4)
  const m = new VoxelModel(12, 13, 19);
  const [sk0, sk1, sk2] = look.skin;
  m.box(1, 1, 4, 10, 11, 14, (x, y, z) => (y === 11 && z < 8 ? sk1 : z > 12 ? sk2 : x === 10 ? sk0 : sk1));
  m.box(4, 4, 2, 7, 8, 3, sk0); // neck
  // face on y = 11
  const F = 11;
  for (const ex of [3, 7]) {
    m.box(ex, F, 7, ex + 1, F, 9, C.EYE_D);
    m.set(ex, F, 9, C.EYE_W);
    m.set(ex + 1, F, 7, C.EYE_W === 0 ? C.EYE_D : C.EYE_D);
  }
  m.set(3, F, 9, C.EYE_W);
  m.set(7, F, 9, C.EYE_W);
  m.box(3, F, 10, 4, F, 10, look.hair); // brows
  m.box(7, F, 10, 8, F, 10, look.hair);
  m.set(5, F + 1, 7, sk1); // nose
  m.set(6, F + 1, 7, sk0);
  m.box(5, F, 5, 6, F, 5, C.CR1); // mouth
  m.set(2, F, 6, C.PK1);
  m.set(9, F, 6, C.PK1); // cheeks
  m.box(0, 5, 7, 0, 7, 9, sk1); // ears
  m.box(11, 5, 7, 11, 7, 9, sk0);
  if (look.beard) {
    m.box(2, 9, 4, 9, 11, 6, look.beard);
    m.box(4, 11, 4, 7, 11, 4, look.beard);
    m.box(4, 11, 5, 7, 11, 6, 0);
    m.box(5, F, 5, 6, F, 5, C.CR1);
    m.box(3, 11, 6, 8, 11, 6, look.beard); // moustache
  }
  // hair
  const h = look.hair;
  m.box(1, 1, 13, 10, 11, 15, h);
  m.box(1, 1, 7, 10, 3, 14, h);
  m.box(1, 1, 9, 1, 10, 14, h);
  m.box(10, 1, 9, 10, 10, 14, h);
  for (let x = 1; x <= 10; x++) m.set(x, 11, 13 - (x % 3 === 0 ? 1 : 0), h); // bangs
  if (look.hairStyle === 'spiky') for (let x = 2; x < 10; x += 2) m.box(x, 3 + (x % 4), 16, x, 4 + (x % 4), 17, h);
  if (look.hairStyle === 'long') m.box(1, 0, 0, 10, 2, 12, h);
  if (look.hairStyle === 'bun') m.ellipsoid(5.5, 1.5, 13, 3, 3, 3, h);
  if (look.mask) m.box(2, 11, 4, 9, 11, 6, C.EYE_D);
  const hc = look.hatColor ?? C.CR1;
  switch (look.hat) {
    case 'montera': {
      // montera picona: the traditional Asturian peaked cap
      m.box(0, 0, 14, 11, 12, 15, hc);
      for (let i = 0; i < 4; i++) m.box(2 + i, 5, 16 + i, 9 - i, 9, 16 + i, i === 3 ? C.EYE_D : hc);
      m.box(1, 11, 14, 10, 12, 15, C.EYE_D);
      break;
    }
    case 'hood':
      m.box(0, 0, 4, 11, 12, 17, (x, y, z) => (y === 12 && z < 15 && x > 1 && x < 10 ? -1 : z === 17 ? C.CG0 : hc));
      m.box(2, 12, 4, 9, 12, 14, 0);
      break;
    case 'scarf':
      m.box(0, 0, 12, 11, 11, 16, (x, _y, z) => (z === 16 && (x < 2 || x > 9) ? -1 : (x + z) % 4 === 0 ? C.LI1 : hc));
      m.box(4, 0, 6, 7, 0, 12, hc);
      break;
  }
  return m;
}

function weaponModel(kind: 'sword' | 'axe' | 'club'): { m: VoxelModel; pivot: [number, number, number] } {
  if (kind === 'sword') {
    const m = new VoxelModel(7, 3, 24);
    m.box(3, 1, 0, 3, 1, 4, C.LE0);
    m.set(3, 1, 0, C.AU1);
    m.box(0, 0, 5, 6, 2, 5, C.AU1);
    m.box(2, 1, 6, 4, 1, 22, (x, _y, z) => (x === 3 ? C.M3 : z > 20 ? C.M2 : C.M2));
    m.set(3, 1, 23, C.M3);
    return { m, pivot: [3.5, 1.5, 2] };
  }
  if (kind === 'axe') {
    const m = new VoxelModel(9, 3, 22);
    m.box(4, 1, 0, 4, 1, 21, (_x, _y, z) => (z % 5 === 0 ? C.W1 : C.W2));
    for (let z = 14; z < 21; z++) for (let x = 5; x < 9; x++) if (Math.abs(z - 17.5) <= (x - 4) * 1.1) m.set(x, 1, z, x === 8 ? C.M3 : C.M2);
    return { m, pivot: [4.5, 1.5, 2] };
  }
  const m = new VoxelModel(5, 5, 14);
  for (let z = 0; z < 14; z++) m.cylinder(2.5, 2.5, 1 + z * 0.1, z, z, (x, y) => (hash(x, y, z) > 0.7 ? C.W1 : C.W2));
  m.set(4, 2, 10, C.M1);
  m.set(0, 3, 12, C.M1);
  return { m, pivot: [2.5, 2.5, 2] };
}

function shieldModel(): VoxelModel {
  const m = new VoxelModel(3, 15, 15);
  for (let z = 0; z < 15; z++)
    for (let y = 0; y < 15; y++) {
      const d = Math.hypot(y + 0.5 - 7.5, z + 0.5 - 7.5);
      if (d > 7.5) continue;
      m.set(1, y, z, d > 6.3 ? C.M2 : (y + z) % 5 === 0 ? C.W1 : C.W2);
      if (d <= 6.3) {
        const cross = (Math.abs(y - 7) <= 0 && z > 2 && z < 12) || (Math.abs(z - 9) <= 0 && y > 4 && y < 10);
        m.set(0, y, z, cross ? C.AU1 : d < 1.6 ? C.M3 : C.CB1);
      }
    }
  return m;
}

function capeModel(c: [number, number]): VoxelModel {
  const m = new VoxelModel(12, 2, 19);
  for (let z = 0; z < 19; z++) {
    const w = 5 + Math.round((18 - z) * 0.08);
    for (let x = 6 - w; x < 6 + w; x++) m.set(x, z % 4 === 0 ? 0 : 1, z, z === 0 || x === 6 - w || x === 5 + w ? c[0] : x % 3 === 0 ? c[0] : c[1]);
  }
  m.box(5, 1, 17, 6, 1, 18, C.AU1);
  return m;
}

function skirtModel(color: number, apron: boolean): VoxelModel {
  const m = new VoxelModel(16, 12, 13);
  for (let z = 0; z < 13; z++) {
    const r = 6.5 - z * 0.12;
    m.box(Math.round(8 - r), Math.round(6 - r * 0.8), z, Math.round(7 + r), Math.round(5 + r * 0.8), z, (x) => (z === 0 ? C.LI1 : x % 3 === 0 ? (color === C.CR1 ? C.CR0 : C.CB0) : color));
  }
  if (apron) m.box(5, 11, 1, 10, 11, 12, (x, _y, z) => (z === 1 || x === 5 || x === 10 ? C.LI0 : C.LI1));
  return m;
}

export function humanoidRig(name: string, look: Look): RigDef {
  const parts: Part[] = [
    { name: 'pelvis', model: pelvis(look), pivot: [5.5, 3.5, 2.5], at: [22, 26, 15] },
    { name: 'legL', parent: 'pelvis', model: leg(look), pivot: [2.5, 3.5, 13], at: [-2.8, 0, -1.5] },
    { name: 'legR', parent: 'pelvis', model: leg(look), pivot: [2.5, 3.5, 13], at: [2.8, 0, -1.5] },
    { name: 'torso', parent: 'pelvis', model: torso(look), pivot: [6, 4, 0], at: [0, 0, 2.5] },
    { name: 'head', parent: 'torso', model: head(look), pivot: [6, 6, 4], at: [0, 0.5, 11.5] },
    { name: 'armL', parent: 'torso', model: arm(look, true), pivot: [3, 3, 12], at: [-7.5, 0, 11] },
    { name: 'armR', parent: 'torso', model: arm(look, false), pivot: [3, 3, 12], at: [7.5, 0, 11] },
  ];
  if (look.dress) parts.push({ name: 'skirt', parent: 'pelvis', model: skirtModel(look.dress, !!look.apron), pivot: [8, 6, 12], at: [0, 0, 1] });
  if (look.cape) parts.push({ name: 'cape', parent: 'torso', model: capeModel(look.cape), pivot: [6, 1, 18], at: [0, -4.5, 11.5] });
  if (look.weapon) {
    const w = weaponModel(look.weapon);
    parts.push({ name: 'weapon', parent: 'armR', model: w.m, pivot: w.pivot, at: [0, 0.5, -11] });
  }
  if (look.shield) parts.push({ name: 'shield', parent: 'armL', model: shieldModel(), pivot: [2.5, 7.5, 7.5], at: [-3, 0.5, -6] });

  const rest = look.weapon === 'sword' || look.weapon === 'axe' ? -2.0 : -1.2;
  const base = (p: Pose): Pose => ({ weapon: { r: [rest, 0, 0] }, ...p });
  const walk = (phase: number, run = 1): Pose => {
    const s = Math.sin(phase);
    return base({
      pelvis: { t: [0, 0, -Math.abs(s) * 0.9] },
      legL: { r: [0.6 * s * run, 0, 0] },
      legR: { r: [-0.6 * s * run, 0, 0] },
      armL: { r: [-0.5 * s * run, 0, -0.08] },
      armR: { r: [0.5 * s * run, 0, 0.08] },
      torso: { r: [0.08, 0, 0.06 * s] },
      cape: { r: [-0.35 - 0.12 * Math.abs(Math.cos(phase)), 0, 0] },
    });
  };

  const anims: Record<string, Anim> = {
    idle: {
      fps: 2,
      loop: true,
      frames: [
        base({ armL: { r: [0, 0, -0.06] }, armR: { r: [0.1, 0, 0.06] }, cape: { r: [-0.05, 0, 0] } }),
        base({ armL: { r: [0.05, 0, -0.1] }, armR: { r: [0.14, 0, 0.1] }, head: { r: [-0.06, 0, 0] }, cape: { r: [-0.1, 0, 0] } }),
      ],
    },
    walk: { fps: 9, loop: true, frames: [0, 1, 2, 3].map((i) => walk((i * PI) / 2 + PI / 4)) },
  };
  if (look.weapon) {
    const sweep = look.weapon === 'sword';
    anims.attack = {
      fps: 14,
      loop: false,
      frames: sweep
        ? [
            { torso: { r: [0.05, 0, -0.55] }, armR: { r: [1.5, 0, -1.4] }, weapon: { r: [PI, 0, 0] }, armL: { r: [0.4, 0, -0.3] }, legL: { r: [0.35, 0, 0] }, legR: { r: [-0.3, 0, 0] }, cape: { r: [-0.2, 0, 0] } },
            { torso: { r: [0.12, 0, -0.15] }, armR: { r: [1.57, 0, -0.45] }, weapon: { r: [PI, 0, 0] }, armL: { r: [0.3, 0, -0.3] }, legL: { r: [0.45, 0, 0] }, legR: { r: [-0.4, 0, 0] }, cape: { r: [-0.4, 0, 0] } },
            { torso: { r: [0.15, 0, 0.35] }, armR: { r: [1.57, 0, 0.6] }, weapon: { r: [PI, 0, 0] }, armL: { r: [-0.2, 0, -0.4] }, legL: { r: [0.45, 0, 0] }, legR: { r: [-0.4, 0, 0] }, cape: { r: [-0.5, 0, 0] } },
            { torso: { r: [0.1, 0, 0.4] }, armR: { r: [1.1, 0, 1.0] }, weapon: { r: [PI - 0.4, 0, 0] }, armL: { r: [-0.1, 0, -0.2] }, legL: { r: [0.3, 0, 0] }, legR: { r: [-0.2, 0, 0] }, cape: { r: [-0.3, 0, 0] } },
          ]
        : [
            { torso: { r: [-0.2, 0, -0.2] }, armR: { r: [2.7, 0, 0.1] }, weapon: { r: [rest, 0, 0] }, legL: { r: [0.3, 0, 0] }, legR: { r: [-0.25, 0, 0] } },
            { torso: { r: [0.0, 0, -0.1] }, armR: { r: [2.0, 0, 0.05] }, weapon: { r: [rest, 0, 0] }, legL: { r: [0.4, 0, 0] }, legR: { r: [-0.3, 0, 0] } },
            { torso: { r: [0.3, 0, 0.1] }, armR: { r: [0.9, 0, 0] }, weapon: { r: [rest, 0, 0] }, legL: { r: [0.5, 0, 0] }, legR: { r: [-0.4, 0, 0] } },
            { torso: { r: [0.25, 0, 0.1] }, armR: { r: [0.4, 0, 0] }, weapon: { r: [rest, 0, 0] }, legL: { r: [0.4, 0, 0] }, legR: { r: [-0.3, 0, 0] } },
          ],
    };
    anims.hurt = {
      fps: 8,
      loop: false,
      frames: [base({ torso: { r: [-0.35, 0, 0] }, head: { r: [-0.3, 0, 0] }, armL: { r: [-0.5, 0.5, 0] }, armR: { r: [-0.5, -0.5, 0] }, pelvis: { t: [0, -1.5, 0] }, cape: { r: [0.2, 0, 0] } })],
    };
    anims.death = {
      fps: 7,
      loop: false,
      frames: [
        base({ torso: { r: [-0.4, 0, 0] }, head: { r: [-0.4, 0, 0] }, legL: { r: [0.6, 0, 0] }, legR: { r: [0.3, 0, 0] }, pelvis: { t: [0, -2, -3] }, armL: { r: [-0.6, 0.6, 0] }, armR: { r: [-0.6, -0.6, 0] } }),
        base({ pelvis: { r: [-0.9, 0, 0], t: [0, -4, -6] }, torso: { r: [-0.2, 0, 0] }, legL: { r: [0.5, 0, 0] }, armL: { r: [-1.2, 0.5, 0] }, armR: { r: [-1.2, -0.5, 0] } }),
        base({ pelvis: { r: [-1.5, 0, 0], t: [0, -6, -11] }, armL: { r: [-2.4, 0.6, 0] }, armR: { r: [-2.4, -0.6, 0] }, legL: { r: [0.2, 0, 0] } }),
      ],
    };
  }
  if (name === 'hero') {
    anims.roll = {
      fps: 12,
      loop: false,
      frames: [
        { pelvis: { r: [0.9, 0, 0], t: [0, 0, -4] }, legL: { r: [1.6, 0, 0] }, legR: { r: [1.2, 0, 0] }, armL: { r: [1.0, 0, 0] }, armR: { r: [1.0, 0, 0] }, torso: { r: [0.5, 0, 0] }, head: { r: [0.5, 0, 0] }, weapon: { r: [rest, 0, 0] } },
        { pelvis: { r: [2.4, 0, 0], t: [0, 0, -3] }, legL: { r: [2.2, 0, 0] }, legR: { r: [2.2, 0, 0] }, armL: { r: [1.6, 0, 0] }, armR: { r: [1.6, 0, 0] }, torso: { r: [0.7, 0, 0] }, head: { r: [0.6, 0, 0] }, weapon: { r: [rest, 0, 0] } },
        { pelvis: { r: [4.2, 0, 0], t: [0, 0, -3] }, legL: { r: [2.2, 0, 0] }, legR: { r: [2.2, 0, 0] }, armL: { r: [1.6, 0, 0] }, armR: { r: [1.6, 0, 0] }, torso: { r: [0.7, 0, 0] }, head: { r: [0.6, 0, 0] }, weapon: { r: [rest, 0, 0] } },
        { pelvis: { r: [5.8, 0, 0], t: [0, 0, -3] }, legL: { r: [1.4, 0, 0] }, legR: { r: [1.0, 0, 0] }, armL: { r: [0.8, 0, 0] }, armR: { r: [0.8, 0, 0] }, torso: { r: [0.4, 0, 0] }, weapon: { r: [rest, 0, 0] } },
      ],
    };
  }
  return { name, grid: [44, 52, 50], parts, anims };
}

export const HERO_LOOK: Look = {
  skin: [C.SK0, C.SK1, C.SK2],
  hair: C.H1,
  hairStyle: 'spiky',
  torso: C.CB1,
  torsoDark: C.CB0,
  trim: C.AU1,
  sleeves: C.M1,
  mail: true,
  legs: C.LE1,
  boots: C.LE1,
  belt: C.LE0,
  emblem: true,
  cape: [C.CR0, C.CR1],
  weapon: 'sword',
  shield: true,
};

export const BANDIT_LOOK: Look = {
  skin: [C.SK0, C.SK1, C.SK2],
  hair: C.H0,
  hairStyle: 'short',
  hat: 'hood',
  hatColor: C.CG1,
  torso: C.LE1,
  torsoDark: C.LE0,
  trim: C.LE2,
  sleeves: C.LE2,
  legs: C.W1,
  boots: C.LE0,
  belt: C.EYE_D,
  weapon: 'axe',
  mask: true,
};

export const VILLAGER_M: Look = {
  skin: [C.SK0, C.SK1, C.SK2],
  hair: C.H2,
  hairStyle: 'short',
  hat: 'montera',
  hatColor: C.EYE_D,
  torso: C.LI1,
  torsoDark: C.LI0,
  trim: C.CR1,
  sleeves: C.LI1,
  legs: C.W1,
  boots: C.LE0,
  belt: C.CR1,
  beard: C.H2,
};

export const VILLAGER_F: Look = {
  skin: [C.SK0, C.SK1, C.SK2],
  hair: C.H1,
  hairStyle: 'bun',
  hat: 'scarf',
  hatColor: C.CR2,
  torso: C.CB1,
  torsoDark: C.CB0,
  trim: C.LI1,
  sleeves: C.LI1,
  legs: C.LI0,
  boots: C.LE0,
  belt: C.LE1,
  dress: C.CR1,
  apron: true,
};

// ---------------------------------------------------------------------------
// Trasgu: mischievous Asturian goblin with a red cap.

export function trasguRig(): RigDef {
  const skin = [C.TG0, C.TG1, C.TG2];
  const legM = new VoxelModel(4, 5, 8);
  legM.box(0, 0, 3, 3, 3, 7, C.LE1);
  legM.box(0, 0, 0, 3, 4, 2, skin[0]);
  const pel = new VoxelModel(9, 6, 4);
  pel.box(0, 0, 0, 8, 5, 3, C.LE1);
  pel.box(0, 0, 3, 8, 5, 3, C.LE0);
  const tor = new VoxelModel(10, 7, 9);
  tor.box(0, 0, 0, 9, 6, 8, (x, y, z) => (hash(x, y, z) > 0.8 ? C.LE0 : z > 6 ? C.LE2 : C.LE1));
  tor.box(1, 6, 1, 8, 6, 3, C.W1); // rope belt
  const hd = new VoxelModel(20, 13, 18);
  hd.box(4, 1, 2, 15, 11, 11, (x, _y, z) => (z > 9 ? skin[2] : x === 15 ? skin[0] : skin[1]));
  for (const side of [-1, 1]) for (let i = 0; i < 5; i++) hd.box(side < 0 ? 3 - i : 16 + i, 5, 7 + Math.floor(i / 2), side < 0 ? 3 - i : 16 + i, 7, 9 + Math.floor(i / 2), i === 4 ? skin[0] : skin[1]); // ears
  hd.box(9, 12, 4, 10, 12, 7, skin[2]);
  hd.box(9, 12, 3, 10, 12, 3, skin[0]); // big nose
  for (const ex of [6, 12]) {
    hd.box(ex, 11, 7, ex + 1, 11, 8, C.FI2);
    hd.set(ex + (ex < 9 ? 1 : 0), 11, 7, C.EYE_D);
  }
  hd.box(7, 11, 4, 12, 11, 4, C.EYE_D);
  hd.set(8, 11, 4, C.EYE_W);
  hd.set(11, 11, 4, C.EYE_W); // fangs
  // the red cap (gorru coloráu), flopping backwards with a tassel
  for (let i = 0; i < 6; i++) hd.box(4 + i, 1 + i, 11 + i, 15 - i, 10, 11 + i, i % 2 ? C.CR1 : C.CR2);
  for (let i = 0; i < 5; i++) hd.box(9, 0, 16 - i, 10, 1, 16 - i, C.CR1);
  hd.box(9, 0, 10, 10, 0, 11, C.AU2);
  const armM = new VoxelModel(4, 4, 9);
  armM.box(0, 0, 2, 3, 3, 8, skin[1]);
  armM.box(0, 0, 0, 3, 3, 1, skin[0]);
  const club = weaponModel('club');
  const parts: Part[] = [
    { name: 'pelvis', model: pel, pivot: [4.5, 3, 2], at: [18, 22, 9] },
    { name: 'legL', parent: 'pelvis', model: legM, pivot: [2, 2, 8], at: [-2.2, 0, -1] },
    { name: 'legR', parent: 'pelvis', model: legM, pivot: [2, 2, 8], at: [2.2, 0, -1] },
    { name: 'torso', parent: 'pelvis', model: tor, pivot: [5, 3.5, 0], at: [0, 0, 2] },
    { name: 'head', parent: 'torso', model: hd, pivot: [10, 6, 2], at: [0, 1.5, 8] },
    { name: 'armL', parent: 'torso', model: armM, pivot: [2, 2, 9], at: [-6.5, 0.5, 8] },
    { name: 'armR', parent: 'torso', model: armM, pivot: [2, 2, 9], at: [6.5, 0.5, 8] },
    { name: 'weapon', parent: 'armR', model: club.m, pivot: club.pivot, at: [0, 0.5, -8] },
  ];
  const hunch = 0.35;
  const walk = (ph: number): Pose => {
    const s = Math.sin(ph);
    return {
      pelvis: { t: [0, 0, -Math.abs(s) * 1.2 + 0.5] },
      torso: { r: [hunch, 0, 0.1 * s] },
      legL: { r: [0.7 * s, 0, 0] },
      legR: { r: [-0.7 * s, 0, 0] },
      armL: { r: [-0.7 * s, 0, -0.2] },
      armR: { r: [0.7 * s, 0, 0.2] },
      head: { r: [-hunch + 0.1 * Math.cos(ph * 2), 0, 0.1 * s] },
      weapon: { r: [-1.2, 0, 0] },
    };
  };
  return {
    name: 'trasgu',
    grid: [40, 44, 34],
    parts,
    anims: {
      idle: { fps: 3, loop: true, frames: [walk(0), { ...walk(0), head: { r: [-hunch, 0, 0.2] } }] },
      walk: { fps: 12, loop: true, frames: [0, 1, 2, 3].map((i) => walk((i * PI) / 2 + PI / 4)) },
      attack: {
        fps: 10,
        loop: false,
        frames: [
          { torso: { r: [0, 0, 0] }, head: { r: [-0.1, 0, 0] }, armR: { r: [2.6, 0, 0.1] }, armL: { r: [0.6, 0, -0.4] }, weapon: { r: [-1.2, 0, 0] } },
          { torso: { r: [hunch + 0.3, 0, 0] }, head: { r: [-0.5, 0, 0] }, armR: { r: [1.2, 0, 0] }, weapon: { r: [-1.2, 0, 0] }, legL: { r: [0.5, 0, 0] } },
          { torso: { r: [hunch + 0.5, 0, 0] }, head: { r: [-0.6, 0, 0] }, armR: { r: [0.2, 0, 0] }, weapon: { r: [-1.2, 0, 0] }, legL: { r: [0.6, 0, 0] }, legR: { r: [-0.3, 0, 0] } },
        ],
      },
      hurt: { fps: 8, loop: false, frames: [{ torso: { r: [-0.3, 0, 0] }, head: { r: [-0.4, 0, 0.3] }, armL: { r: [-0.6, 0.6, 0] }, armR: { r: [-0.6, -0.6, 0] }, weapon: { r: [-1.2, 0, 0] } }] },
      death: {
        fps: 8,
        loop: false,
        frames: [
          { torso: { r: [-0.4, 0, 0] }, pelvis: { t: [0, -1, -2] }, head: { r: [-0.5, 0, 0] }, weapon: { r: [-1.2, 0, 0] } },
          { pelvis: { r: [-0.9, 0, 0], t: [0, -2, -4] }, head: { r: [-0.3, 0, 0] }, weapon: { r: [-1.2, 0, 0] } },
          { pelvis: { r: [-1.5, 0, 0], t: [0, -3, -6] }, armL: { r: [-2.2, 0.5, 0] }, armR: { r: [-2.2, -0.5, 0] }, weapon: { r: [-1.2, 0, 0] } },
        ],
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Quadrupeds: llobu (wolf) and xabaril (boar).

interface QuadLook {
  body: [number, number, number];
  bodyFur: number[];
  belly: number;
  legSize: [number, number, number];
  head: VoxelModel;
  headAt: [number, number, number];
  tail: VoxelModel;
  ridge?: number;
}

function furPaint(ramp: number[], belly: number, h: number, seed: number) {
  return (x: number, y: number, z: number) => {
    if (z < 2) return belly;
    const t = z / h + (hash(x, y, z, seed) - 0.5) * 0.4;
    return ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor(t * ramp.length)))];
  };
}

function quadRig(name: string, q: QuadLook, grid: [number, number, number], height: number): RigDef {
  const [bw, bd, bh] = q.body;
  const body = new VoxelModel(bw, bd, bh);
  body.ellipsoid(bw / 2, bd / 2, bh / 2, bw / 2, bd / 2, bh / 2, furPaint(q.bodyFur, q.belly, bh, 3));
  if (q.ridge !== undefined) for (let y = 3; y < bd - 3; y++) body.box(Math.floor(bw / 2) - 1, y, bh - 2, Math.floor(bw / 2), y, bh - 1 + (y % 3 === 0 ? 0 : 0), q.ridge);
  const [lw, ld, lh] = q.legSize;
  const legM = new VoxelModel(lw, ld, lh);
  legM.box(0, 0, 2, lw - 1, ld - 1, lh - 1, q.bodyFur[1]);
  legM.box(0, 0, 0, lw - 1, ld - 1, 1, C.EYE_D);
  const fx = bw / 2 - lw / 2 - 0.5;
  const fy = bd / 2 - 4;
  const parts: Part[] = [
    { name: 'body', model: body, pivot: [bw / 2, bd / 2, bh / 2], at: [grid[0] / 2, grid[1] / 2, height] },
    { name: 'legFL', parent: 'body', model: legM, pivot: [lw / 2, ld / 2, lh], at: [-fx, fy, -bh / 2 + 3] },
    { name: 'legFR', parent: 'body', model: legM, pivot: [lw / 2, ld / 2, lh], at: [fx, fy, -bh / 2 + 3] },
    { name: 'legBL', parent: 'body', model: legM, pivot: [lw / 2, ld / 2, lh], at: [-fx, -fy, -bh / 2 + 3] },
    { name: 'legBR', parent: 'body', model: legM, pivot: [lw / 2, ld / 2, lh], at: [fx, -fy, -bh / 2 + 3] },
    { name: 'head', parent: 'body', model: q.head, pivot: [q.head.w / 2, 2, 3], at: q.headAt },
    { name: 'tail', parent: 'body', model: q.tail, pivot: [q.tail.w / 2, q.tail.d - 1, q.tail.h - 1], at: [0, -bd / 2 + 1, bh / 2 - 2] },
  ];
  const run = (ph: number, amt = 0.75): Pose => {
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    return {
      body: { t: [0, 0, Math.abs(c) * 1.2], r: [0.08 * s, 0, 0] },
      legFL: { r: [amt * s, 0, 0] },
      legFR: { r: [amt * Math.sin(ph + 0.6), 0, 0] },
      legBL: { r: [-amt * s, 0, 0] },
      legBR: { r: [-amt * Math.sin(ph + 0.6), 0, 0] },
      head: { r: [-0.1 * c, 0, 0] },
      tail: { r: [0.5 + 0.2 * s, 0, 0.2 * c] },
    };
  };
  return {
    name,
    grid,
    parts,
    anims: {
      idle: { fps: 2, loop: true, frames: [run(0, 0), { ...run(0, 0), head: { r: [0.15, 0, 0.15] }, tail: { r: [0.3, 0, -0.3] } }] },
      walk: { fps: 11, loop: true, frames: [0, 1, 2, 3].map((i) => run((i * PI) / 2)) },
      attack: {
        fps: 8,
        loop: false,
        frames: [
          { body: { r: [-0.35, 0, 0], t: [0, -2, 2] }, legFL: { r: [1.0, 0, 0] }, legFR: { r: [1.0, 0, 0] }, legBL: { r: [-0.4, 0, 0] }, legBR: { r: [-0.4, 0, 0] }, head: { r: [-0.4, 0, 0] }, tail: { r: [0.9, 0, 0] } },
          { body: { r: [0.25, 0, 0], t: [0, 3, 1] }, legFL: { r: [-0.8, 0, 0] }, legFR: { r: [-0.6, 0, 0] }, legBL: { r: [-1.0, 0, 0] }, legBR: { r: [-1.0, 0, 0] }, head: { r: [0.5, 0, 0] }, tail: { r: [0.2, 0, 0] } },
        ],
      },
      hurt: { fps: 8, loop: false, frames: [{ body: { r: [-0.2, 0, 0.3], t: [0, -2, 0] }, head: { r: [-0.5, 0, 0.4] }, tail: { r: [-0.3, 0, 0] } }] },
      death: {
        fps: 6,
        loop: false,
        frames: [
          { body: { r: [0, 0.7, 0], t: [0, 0, -2] }, head: { r: [0.2, 0, 0] }, legFL: { r: [0.4, 0, 0] }, legBR: { r: [-0.4, 0, 0] } },
          { body: { r: [0, 1.5, 0], t: [0, 0, -height + bw / 2 + 1] }, head: { r: [0.3, 0.2, 0] }, legFL: { r: [0.7, 0, 0] }, legFR: { r: [0.4, 0, 0] }, legBL: { r: [-0.6, 0, 0] }, legBR: { r: [-0.3, 0, 0] }, tail: { r: [-0.2, 0, 0] } },
        ],
      },
    },
  };
}

export function wolfRig(): RigDef {
  const fur = [C.F0, C.F1, C.F2, C.F2, C.F3];
  const head = new VoxelModel(11, 15, 11);
  head.ellipsoid(5.5, 5, 5, 5, 5, 4.5, furPaint(fur, C.F3, 10, 5));
  head.box(3, 9, 1, 7, 14, 4, (_x, y, z) => (y === 14 && z >= 3 ? C.EYE_D : z === 1 ? C.F3 : C.F2)); // snout
  head.box(3, 13, 0, 7, 13, 0, C.TUSK);
  for (const ex of [1, 7]) head.box(ex, 2, 9, ex + 2, 4, 10, C.F1);
  for (const ex of [1, 8]) head.box(ex, 3, 10, ex + 1, 3, 10, C.F0); // ears
  head.set(3, 9, 6, C.AU2);
  head.set(7, 9, 6, C.AU2);
  head.set(3, 9, 5, C.EYE_D);
  head.set(7, 9, 5, C.EYE_D);
  const tail = new VoxelModel(4, 14, 4);
  for (let y = 0; y < 14; y++) tail.cylinder(2, y, 1.6 + Math.sin((y / 13) * PI) * 0.6, 0, 3, y < 3 ? C.F3 : y % 3 === 0 ? C.F1 : C.F2);
  return quadRig('wolf', { body: [12, 26, 12], bodyFur: fur, belly: C.F3, legSize: [4, 4, 13], head, headAt: [0, 11, 4], tail }, [44, 64, 36], 16);
}

export function boarRig(): RigDef {
  const fur = [C.FB0, C.FB1, C.FB1, C.FB2];
  const head = new VoxelModel(13, 16, 12);
  head.ellipsoid(6.5, 6, 6, 6, 6.5, 5.5, furPaint(fur, C.FB1, 11, 7));
  head.box(4, 11, 1, 8, 15, 5, (x, y, z) => (y === 15 ? (z === 3 && (x === 5 || x === 7) ? C.EYE_D : C.PK0) : C.FB1)); // snout
  for (const tx of [3, 9]) for (let i = 0; i < 4; i++) head.set(tx, 12 + Math.floor(i / 2), 3 + i, C.TUSK); // tusks
  head.set(3, 10, 7, C.EYE_R);
  head.set(9, 10, 7, C.EYE_R);
  for (const ex of [2, 9]) head.box(ex, 4, 10, ex + 1, 5, 11, C.FB0);
  const tail = new VoxelModel(3, 6, 3);
  tail.box(1, 0, 1, 1, 5, 1, C.FB0);
  return quadRig('boar', { body: [16, 28, 15], bodyFur: fur, belly: C.FB2, legSize: [5, 5, 9], head, headAt: [0, 12, 2], tail, ridge: C.FB0 }, [48, 68, 34], 14);
}

/** Bakes every animation frame of a rig. Returns model name → model. */
export function bakeRig(rig: RigDef): Map<string, VoxelModel> {
  const out = new Map<string, VoxelModel>();
  const [w, d, h] = rig.grid;
  for (const [anim, a] of Object.entries(rig.anims)) a.frames.forEach((pose, i) => out.set(`${rig.name}:${anim}:${i}`, bake(rig.parts, pose, w, d, h)));
  return out;
}

export function allRigs(): RigDef[] {
  return [
    humanoidRig('hero', HERO_LOOK),
    humanoidRig('bandit', BANDIT_LOOK),
    humanoidRig('villager_m', VILLAGER_M),
    humanoidRig('villager_f', VILLAGER_F),
    trasguRig(),
    wolfRig(),
    boarRig(),
  ];
}
