import { C } from '../engine/palette';
import { bayer, hash } from '../engine/rng';
import { bake, type Part, type Pose, type Vec3 } from '../engine/rig';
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
  iris?: number;
  brows?: number;
  hairDark?: number;
  dressDark?: number;
  cuff?: number;
  lacing?: boolean;
  idle?: 'guard' | 'clasped' | 'menace';
}

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};
const mailPaint = (x: number, _y: number, z: number) => ((x + z) % 2 ? C.M2 : C.M1);

/** Rounded hips with the belt on top. */
function pelvis(look: Look): VoxelModel {
  const m = new VoxelModel(12, 9, 7);
  m.ellipsoid(6, 4.5, 3.2, 4.9, 3.5, 3.2, look.legs);
  m.ellipsoid(6, 4.5, 4.6, 5.1, 3.7, 1.3, look.belt);
  m.front(6, 5, C.AU2, 0, true);
  m.front(5, 5, C.AU1, 0, true); // buckle
  if (look.emblem) {
    // tabard flaps front and back
    m.box(3, 8, 0, 8, 8, 3, look.torso);
    m.box(3, 0, 0, 8, 0, 3, look.torso);
    m.box(3, 8, 0, 8, 8, 0, look.trim);
  }
  return m;
}

/** Thigh: tapered from hip to knee. Pivot at the hip. */
function thigh(look: Look): VoxelModel {
  const m = new VoxelModel(6, 6, 9);
  m.capsule(3, 3, 7, 3, 3, 1.5, 2.55, 2.1, look.mail ? mailPaint : look.legs);
  return m;
}

/** Shin and boot, with a rounded toe pointing forward. Pivot at the knee. */
function shin(look: Look): VoxelModel {
  const m = new VoxelModel(7, 10, 10);
  m.capsule(3.5, 3.5, 8.6, 3.5, 3.6, 3.5, 2.05, 1.75, look.legs);
  m.capsule(3.5, 3.5, 5.2, 3.5, 3.6, 2, 2.15, 2.25, look.boots); // boot shaft
  m.ellipsoid(3.5, 4.8, 1.6, 2.3, 3.4, 1.65, (_x, _y, z) => (z === 0 ? C.LE0 : look.boots));
  m.ellipsoid(3.5, 3.5, 5.6, 2.35, 2.35, 0.7, C.LE2); // boot cuff
  if (look.mail) m.ellipsoid(3.5, 4.6, 8.4, 1.8, 1.2, 1.3, C.M3); // knee cop
  return m;
}

/** Chest tapering to the waist, with rounded shoulders. Pivot at the waist. */
function torso(look: Look): VoxelModel {
  const m = new VoxelModel(14, 10, 13);
  const cloth = (x: number, y: number, z: number) => {
    if (look.mail && (Math.abs(x + 0.5 - 7) > 3.6 || z > 9.5)) return mailPaint(x, y, z);
    return z < 2 && bayer(x, z) < 0.5 ? look.torsoDark : look.torso;
  };
  for (let z = 0; z <= 9; z++) {
    const t = smooth(z / 8);
    const rx = 4.3 + 1.5 * t;
    const ry = 3.0 + 0.8 * t;
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 14; x++) {
        const dx = (x + 0.5 - 7) / rx;
        const dy = (y + 0.5 - 5) / ry;
        if (dx * dx + dy * dy <= 1) m.set(x, y, z, cloth(x, y, z));
      }
  }
  m.ellipsoid(7, 5, 9.2, 5.9, 3.8, 2.8, cloth); // shoulders
  m.ellipsoid(7, 5.2, 11.2, 2.6, 2.2, 1.0, look.trim); // collar
  if (look.emblem) {
    for (let z = 2; z <= 8; z++) m.front(7, z, C.AU1);
    for (let x = 5; x <= 9; x++) m.front(x, 6, C.AU1);
    for (let z = 0; z <= 9; z++) {
      m.front(3, z, look.trim);
      m.front(11, z, look.trim);
    }
  }
  if (look.apron) for (let z = 0; z <= 7; z++) for (let x = 4; x <= 10; x++) m.front(x, z, z === 7 || x === 4 || x === 10 ? C.LI0 : C.LI1, 0, true);
  if (look.lacing) for (let z = 4; z <= 9; z += 2) m.front(7, z, look.trim);
  if (look.mask) m.ellipsoid(7, 5, 10.2, 6.2, 4.2, 2.4, look.hatColor ?? C.CG0); // hood cowl over the shoulders
  return m;
}

/** Upper arm. Pivot at the shoulder. */
function upperArm(look: Look): VoxelModel {
  const m = new VoxelModel(6, 6, 8);
  m.capsule(3, 3, 6.4, 3, 3, 1.2, 2.0, 1.65, look.mail ? mailPaint : look.sleeves);
  if (look.mail) m.ellipsoid(3, 3, 6.2, 2.7, 2.6, 1.9, (_x, _y, z) => (z > 6 ? C.M3 : C.M2)); // pauldron
  return m;
}

/** Forearm and hand. Pivot at the elbow. */
function foreArm(look: Look): VoxelModel {
  const m = new VoxelModel(6, 7, 9);
  m.capsule(3, 3, 7.6, 3, 3.2, 3.4, 1.65, 1.4, look.mail ? C.LE1 : look.sleeves);
  m.ellipsoid(3, 3.1, 3.6, 1.8, 1.8, 0.8, look.mail ? C.LE2 : look.cuff ?? look.sleeves); // cuff
  m.ellipsoid(3, 3.4, 1.8, 1.65, 1.9, 1.9, look.skin[1]); // hand
  return m;
}

/**
 * Head: a rounded cranium over a softer jaw, big eyes, small nose, blush and real hair.
 * Pivot at the base of the neck.
 */
function head(look: Look): VoxelModel {
  const m = new VoxelModel(16, 16, 19);
  const [sk0, sk1] = look.skin;
  const cx = 8;
  const cy = 8;
  m.cylinder(cx, cy - 0.5, 1.9, 0, 3, sk0); // neck
  m.ellipsoid(cx, cy, 8.6, 6.0, 5.9, 6.0, sk1); // cranium
  m.ellipsoid(cx, cy + 0.6, 5.3, 4.8, 4.7, 3.5, sk1); // cheeks and jaw
  m.ellipsoid(cx - 5.8, cy - 0.3, 7.4, 0.9, 1.3, 1.6, sk1); // ears
  m.ellipsoid(cx + 5.8, cy - 0.3, 7.4, 0.9, 1.3, 1.6, sk1);

  // face, painted onto the curved front
  const iris = look.iris ?? C.IRIS_K;
  for (const side of [-1, 1]) {
    const ex = side < 0 ? 5 : 9; // eye columns ex, ex+1
    for (let z = 6; z <= 8; z++) {
      m.front(ex, z, z === 8 ? C.EYE_D : iris, 0);
      m.front(ex + 1, z, z === 8 ? C.EYE_D : z === 6 ? iris : C.EYE_D, 0);
    }
    m.front(side < 0 ? ex : ex + 1, 7, C.EYE_W); // catch-light
    m.front(side < 0 ? ex - 1 : ex + 2, 8, C.EYE_D); // lash
    for (let x = ex; x <= ex + 1; x++) m.front(x, 9, look.brows ?? look.hair); // brows
    m.front(side < 0 ? 4 : 11, 5, C.BLUSH); // cheeks
  }
  m.front(7, 5, sk1, 0, true); // nose
  m.front(8, 5, sk0, 0, true);
  m.front(7, 3, C.LIP);
  m.front(8, 3, C.LIP);

  if (look.beard) {
    m.ellipsoid(cx, cy + 1.4, 3.8, 4.3, 3.9, 2.6, (x, y, z) => (y > cy + 3 && z >= 3 && z <= 3 && x >= 7 && x <= 8 ? -1 : look.beard!));
    for (let x = 6; x <= 9; x++) m.front(x, 4, look.beard, 0, true); // moustache
    m.front(7, 3, C.LIP);
    m.front(8, 3, C.LIP);
  }

  // hair: a shell slightly larger than the cranium, open at the face
  const h = look.hair;
  const faceOpen = (x: number, y: number, z: number) => y + 0.5 > cy + 1 && z < 9.6 && Math.abs(x + 0.5 - cx) < 5.2;
  const strand = (x: number, y: number, z: number) => ((x + y + Math.floor(z / 2)) % 3 === 0 ? look.hairDark ?? h : h); // locks
  m.ellipsoid(cx, cy - 0.2, 9.5, 6.4, 6.3, 5.8, (x, y, z) => (faceOpen(x, y, z) || z < 6 ? -1 : strand(x, y, z)));
  // fringe over the forehead
  for (let x = 4; x <= 11; x++) m.front(x, 10, h, 0, (x * 7) % 3 !== 0);
  switch (look.hairStyle) {
    case 'spiky':
      for (const [x, y, z, r] of [[6, 10, 14.5, 1.8], [9.5, 9.5, 14.8, 1.9], [8, 6, 15, 2], [5, 7, 13.6, 1.7], [11, 7, 13.6, 1.7], [8, 12, 13, 1.6]])
        m.ellipsoid(x, y, z, r, r, r * 1.2, strand);
      break;
    case 'long':
      m.capsule(cx, cy - 3, 9, cx, cy - 3.6, 1.5, 4.6, 3.6, (x, y, z) => (y > cy - 1 ? -1 : strand(x, y, z)));
      break;
    case 'bun':
      m.ellipsoid(cx, cy - 4.6, 12.5, 2.6, 2.4, 2.4, strand);
      break;
    case 'short':
      m.ellipsoid(cx, cy - 1.5, 7, 5.6, 4.8, 2.8, (x, y, z) => (y > cy - 2 ? -1 : strand(x, y, z)));
      break;
  }
  if (look.mask) for (let x = 3; x <= 12; x++) for (let z = 2; z <= 5; z++) m.front(x, z, C.EYE_D, 0, z >= 4);

  const hc = look.hatColor ?? C.CR1;
  switch (look.hat) {
    case 'montera': {
      // montera picona: the traditional Asturian peaked cap
      m.ellipsoid(cx, cy - 0.2, 12.6, 6.7, 6.6, 3.2, (_x, _y, z) => (z < 12 ? -1 : z === 12 ? C.CR1 : hc));
      m.capsule(cx, cy - 0.5, 14.2, cx, cy + 3.2, 18, 2.8, 0.7, hc); // the peak, pointing forward
      m.ellipsoid(cx, cy + 3.4, 18, 0.9, 0.9, 0.9, C.CR1);
      break;
    }
    case 'hood':
      m.ellipsoid(cx, cy - 0.4, 9, 7.0, 6.9, 7.8, (x, y, z) => (y + 0.5 > cy + 0.5 && z < 11.5 && z > 1 && Math.abs(x + 0.5 - cx) < 5.4 ? -1 : hc));
      m.capsule(cx, cy - 5, 13, cx, cy - 7, 9, 1.8, 0.8, hc); // point
      break;
    case 'scarf':
      m.ellipsoid(cx, cy - 0.3, 10.6, 6.7, 6.6, 5.2, (x, y, z) => (faceOpen(x, y, z) || z < 7 ? -1 : (x + z) % 5 === 0 ? C.LI1 : hc));
      m.ellipsoid(cx, cy - 5.8, 7.6, 1.6, 1.2, 1.4, hc); // knot
      m.capsule(cx - 0.5, cy - 6.2, 7, cx - 1.5, cy - 6.6, 3.5, 0.9, 0.7, hc);
      m.capsule(cx + 0.5, cy - 6.2, 7, cx + 1.5, cy - 6.6, 4, 0.9, 0.7, hc);
      break;
  }
  return m;
}

function weaponModel(kind: 'sword' | 'axe' | 'club'): { m: VoxelModel; pivot: [number, number, number] } {
  if (kind === 'sword') {
    const m = new VoxelModel(9, 3, 26);
    m.capsule(4.5, 1.5, 0.5, 4.5, 1.5, 4.5, 0.9, 0.9, C.LE0); // grip
    m.ellipsoid(4.5, 1.5, 0.4, 1.2, 1.2, 1.2, C.AU1); // pommel
    m.capsule(0.8, 1.5, 5.4, 8.2, 1.5, 5.4, 1.0, 1.0, C.AU1); // crossguard
    for (let z = 6; z <= 24; z++) {
      const w = z > 21 ? (24 - z) * 0.5 : 1.2;
      for (let x = 0; x < 9; x++) {
        const dx = Math.abs(x + 0.5 - 4.5);
        if (dx <= w) m.set(x, 1, z, dx < 0.6 ? C.M3 : C.M2);
      }
    }
    return { m, pivot: [4.5, 1.5, 2.5] };
  }
  if (kind === 'axe') {
    const m = new VoxelModel(10, 3, 22);
    m.capsule(3.5, 1.5, 0.5, 3.5, 1.5, 21, 0.8, 0.8, (_x, _y, z) => (z % 5 === 0 ? C.W1 : C.W2));
    for (let z = 13; z < 22; z++)
      for (let x = 4; x < 10; x++) {
        const half = 1 + (x - 4) * 0.75;
        if (Math.abs(z + 0.5 - 17.5) <= half && (x - 4) * (x - 4) + (z - 17.5) * (z - 17.5) < 36) m.set(x, 1, z, x >= 8 ? C.M3 : C.M2);
      }
    return { m, pivot: [3.5, 1.5, 2] };
  }
  const m = new VoxelModel(7, 7, 15);
  m.capsule(3.5, 3.5, 0.5, 3.5, 3.5, 10.5, 1.0, 2.6, (x, y, z) => (hash(x, y, z) > 0.75 ? C.W1 : C.W2));
  m.ellipsoid(3.5, 3.5, 11.5, 2.8, 2.8, 2.6, (x, y, z) => (hash(x, y, z) > 0.75 ? C.W1 : C.W2));
  m.set(6, 3, 11, C.M1);
  m.set(1, 4, 12, C.M1);
  return { m, pivot: [3.5, 3.5, 2] };
}

function shieldModel(): VoxelModel {
  const m = new VoxelModel(4, 15, 15);
  for (let z = 0; z < 15; z++)
    for (let y = 0; y < 15; y++) {
      const d = Math.hypot(y + 0.5 - 7.5, z + 0.5 - 7.5);
      if (d > 7.4) continue;
      const bulge = d < 4 ? 0 : 1; // slightly domed
      m.set(1 + bulge, y, z, d > 6.2 ? C.M2 : (y + z) % 5 === 0 ? C.W1 : C.W2);
      if (d <= 6.2) {
        const cross = (Math.abs(y - 7) < 1 && z > 2 && z < 12) || (Math.abs(z - 9) < 1 && y > 4 && y < 10);
        m.set(bulge, y, z, cross ? C.AU1 : d < 1.6 ? C.M3 : C.CB1);
      } else m.set(bulge, y, z, C.M3);
    }
  return m;
}

/** A cape that wraps around the back and flares towards the hem. */
function capeModel(c: [number, number]): VoxelModel {
  const m = new VoxelModel(16, 6, 20);
  for (let z = 0; z < 20; z++) {
    const w = 5.2 + (19 - z) * 0.09;
    for (let x = 0; x < 16; x++) {
      const dx = (x + 0.5 - 8) / w;
      if (Math.abs(dx) > 1) continue;
      const y = Math.round(1 + (dx * dx) * 3.2); // curve forward at the sides
      const fold = Math.sin((x + 0.5) * 1.3) > 0.4;
      m.set(x, y, z, z === 0 ? c[0] : fold ? c[0] : c[1]);
      m.set(x, y + 1, z, c[0]);
    }
  }
  m.ellipsoid(8, 2.5, 18.5, 1.4, 1, 1.2, C.AU1); // clasp
  return m;
}

function skirtModel(color: number, dark: number, apron: boolean): VoxelModel {
  const m = new VoxelModel(16, 13, 13);
  for (let z = 0; z < 13; z++) {
    const r = 6.6 - z * 0.15 + (z < 1 ? -0.4 : 0);
    for (let y = 0; y < 13; y++)
      for (let x = 0; x < 16; x++) {
        const dx = (x + 0.5 - 8) / r;
        const dy = (y + 0.5 - 6.5) / (r * 0.82);
        if (dx * dx + dy * dy <= 1) m.set(x, y, z, z === 0 ? C.LI1 : Math.sin(Math.atan2(dy, dx) * 7) > 0.5 ? dark : color);
      }
  }
  if (apron) for (let z = 1; z <= 12; z++) for (let x = 5; x <= 10; x++) m.front(x, z, z === 1 || x === 5 || x === 10 ? C.LI0 : C.LI1, 0, true);
  return m;
}

export function humanoidRig(name: string, look: Look): RigDef {
  const parts: Part[] = [
    { name: 'pelvis', model: pelvis(look), pivot: [6, 4.5, 3.5], at: [22, 26, 16] },
    { name: 'legL', parent: 'pelvis', model: thigh(look), pivot: [3, 3, 7.5], at: [-2.5, 0, -1.6] },
    { name: 'shinL', parent: 'legL', model: shin(look), pivot: [3.5, 3.5, 8.7], at: [0, 0, -6.2] },
    { name: 'legR', parent: 'pelvis', model: thigh(look), pivot: [3, 3, 7.5], at: [2.5, 0, -1.6] },
    { name: 'shinR', parent: 'legR', model: shin(look), pivot: [3.5, 3.5, 8.7], at: [0, 0, -6.2] },
    { name: 'torso', parent: 'pelvis', model: torso(look), pivot: [7, 5, 0], at: [0, 0, 2.6] },
    { name: 'head', parent: 'torso', model: head(look), pivot: [8, 7.5, 1], at: [0, 0.3, 10.6] },
    { name: 'armL', parent: 'torso', model: upperArm(look), pivot: [3, 3, 6.4], at: [-6.4, 0, 9.4] },
    { name: 'foreL', parent: 'armL', model: foreArm(look), pivot: [3, 3, 7.6], at: [0, 0, -5.2] },
    { name: 'armR', parent: 'torso', model: upperArm(look), pivot: [3, 3, 6.4], at: [6.4, 0, 9.4] },
    { name: 'foreR', parent: 'armR', model: foreArm(look), pivot: [3, 3, 7.6], at: [0, 0, -5.2] },
  ];
  if (look.dress) parts.push({ name: 'skirt', parent: 'pelvis', model: skirtModel(look.dress, look.dressDark ?? look.dress, !!look.apron), pivot: [8, 6.5, 12], at: [0, 0, 2] });
  if (look.cape) parts.push({ name: 'cape', parent: 'torso', model: capeModel(look.cape), pivot: [8, 1.5, 19], at: [0, -4.4, 11] });
  if (look.weapon) {
    const w = weaponModel(look.weapon);
    parts.push({ name: 'weapon', parent: 'foreR', model: w.m, pivot: w.pivot, at: [0, 0.4, -5.8] });
  }
  if (look.shield) parts.push({ name: 'shield', parent: 'foreL', model: shieldModel(), pivot: [3, 7.5, 7.5], at: [-3, 0.6, -4] });

  const rest = look.weapon === 'sword' || look.weapon === 'axe' ? -1.75 : -1.1;
  // relaxed elbows and the weapon held forward unless a pose says otherwise
  const base = (p: Pose): Pose => ({ weapon: { r: [rest, 0, 0] }, foreL: { r: [0.25, 0, 0] }, foreR: { r: [0.35, 0, 0] }, ...p });
  const walk = (phase: number, run = 1): Pose => {
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    return base({
      // hips swing with the leading leg, shoulders counter-rotate, the body bobs
      pelvis: { t: [0, 0, -Math.abs(s) * 0.9 * run], r: [0, 0.04 * c, 0.12 * s * run] },
      legL: { r: [0.55 * s * run, 0, 0] },
      shinL: { r: [-1.0 * Math.max(0, c) * run - 0.1, 0, 0] },
      legR: { r: [-0.55 * s * run, 0, 0] },
      shinR: { r: [-1.0 * Math.max(0, -c) * run - 0.1, 0, 0] },
      torso: { r: [0.08 + 0.12 * (run - 1), -0.03 * c, -0.2 * s * run] },
      head: { r: [-0.06 - 0.08 * (run - 1), 0, 0.1 * s * run] },
      armL: { r: [-0.5 * s * run, 0, -0.1] },
      foreL: { r: [0.35 + 0.5 * Math.max(0, -s) * run + 0.4 * (run - 1), 0, 0] },
      armR: { r: [0.5 * s * run, 0, 0.1] },
      foreR: { r: [0.4 + 0.5 * Math.max(0, s) * run + 0.4 * (run - 1), 0, 0] },
      cape: { r: [-0.3 - 0.15 * Math.abs(c) - 0.3 * (run - 1), 0, 0.05 * s] },
      skirt: { r: [0.04 * c, 0, 0.08 * s] },
    });
  };

  /**
   * Idle: weight on the left leg with the right knee relaxed, slow breathing, a little
   * sway and a glance around. Each character type has its own way of standing.
   */
  const idle = (phase: number): Pose => {
    const b = Math.sin(phase); // breath
    const look2 = Math.sin(phase + 1.2); // glance
    const stand: Pose = {
      pelvis: { t: [0.7, 0, -0.3 + 0.15 * b], r: [0, 0.07, 0.1] },
      legL: { r: [0.02, -0.07, -0.02] },
      shinL: { r: [-0.04, 0, 0] },
      legR: { r: [0.18, -0.07, 0.08] },
      shinR: { r: [-0.38, 0, 0] },
      torso: { r: [0.01 - 0.03 * b, -0.09, -0.08] },
      head: { r: [-0.05 + 0.03 * b, 0.05, 0.16 * look2] },
      armL: { r: [0.04 + 0.02 * b, 0, -0.16 - 0.03 * b] },
      foreL: { r: [0.3, 0, 0] },
      armR: { r: [0.1 + 0.02 * b, 0, 0.14 + 0.03 * b] },
      foreR: { r: [0.4, 0, 0] },
      cape: { r: [-0.06 - 0.04 * b, 0, 0.03 * look2] },
      skirt: { r: [0, 0.04, 0] },
    };
    switch (look.idle) {
      case 'guard': // sword lowered and ready, shield across the body
        return base({ ...stand, armL: { r: [0.45 + 0.02 * b, 0, -0.2] }, foreL: { r: [1.0, 0, 0.3] }, armR: { r: [0.3 + 0.03 * b, 0, 0.18] }, foreR: { r: [0.6, 0, 0] }, weapon: { r: [rest + 0.5, 0, 0] } });
      case 'clasped': // hands folded in front of the apron
        return base({ ...stand, armL: { r: [0.28 + 0.02 * b, 0, 0.22] }, foreL: { r: [1.25, 0, 0.5] }, armR: { r: [0.28 + 0.02 * b, 0, -0.22] }, foreR: { r: [1.25, 0, -0.5] } });
      case 'menace': // leaning in, axe held across
        return base({ ...stand, torso: { r: [0.14 - 0.03 * b, -0.05, -0.15] }, head: { r: [-0.2, 0, 0.1 * look2] }, armR: { r: [0.7 + 0.04 * b, 0, 0.35] }, foreR: { r: [1.0, 0, -0.4] }, armL: { r: [0.5, 0, -0.25] }, foreL: { r: [1.1, 0, 0.5] } });
      default:
        return base(stand);
    }
  };

  const cycle = (n: number, f: (ph: number) => Pose) => Array.from({ length: n }, (_, i) => f((i / n) * PI * 2));
  const anims: Record<string, Anim> = {
    idle: { fps: 5, loop: true, frames: cycle(8, idle) },
    walk: { fps: 12, loop: true, frames: cycle(8, (ph) => walk(ph)) },
    run: { fps: 15, loop: true, frames: cycle(8, (ph) => walk(ph, 1.45)) },
  };
  if (look.weapon) {
    const sweep = look.weapon === 'sword';
    const stance: Pose = { legL: { r: [0.4, 0, 0] }, shinL: { r: [-0.25, 0, 0] }, legR: { r: [-0.35, 0, 0] }, shinR: { r: [-0.2, 0, 0] } };
    anims.attack = {
      fps: 14,
      loop: false,
      frames: sweep
        ? [
            { ...stance, torso: { r: [0.05, 0, -0.55] }, armR: { r: [1.5, 0, -1.4] }, foreR: { r: [0.15, 0, 0] }, weapon: { r: [PI, 0, 0] }, armL: { r: [0.4, 0, -0.3] }, foreL: { r: [0.5, 0, 0] }, cape: { r: [-0.2, 0, 0] } },
            { ...stance, torso: { r: [0.12, 0, -0.15] }, armR: { r: [1.57, 0, -0.45] }, foreR: { r: [0, 0, 0] }, weapon: { r: [PI, 0, 0] }, armL: { r: [0.3, 0, -0.3] }, foreL: { r: [0.5, 0, 0] }, cape: { r: [-0.4, 0, 0] } },
            { ...stance, torso: { r: [0.15, 0, 0.35] }, armR: { r: [1.57, 0, 0.6] }, foreR: { r: [0, 0, 0] }, weapon: { r: [PI, 0, 0] }, armL: { r: [-0.2, 0, -0.4] }, foreL: { r: [0.4, 0, 0] }, cape: { r: [-0.5, 0, 0] } },
            { ...stance, torso: { r: [0.1, 0, 0.4] }, armR: { r: [1.1, 0, 1.0] }, foreR: { r: [0.2, 0, 0] }, weapon: { r: [PI - 0.4, 0, 0] }, armL: { r: [-0.1, 0, -0.2] }, foreL: { r: [0.4, 0, 0] }, cape: { r: [-0.3, 0, 0] } },
          ]
        : [
            { ...stance, torso: { r: [-0.2, 0, -0.2] }, armR: { r: [2.7, 0, 0.1] }, foreR: { r: [0.4, 0, 0] }, weapon: { r: [rest, 0, 0] }, foreL: { r: [0.6, 0, 0] } },
            { ...stance, torso: { r: [0.0, 0, -0.1] }, armR: { r: [2.0, 0, 0.05] }, foreR: { r: [0.2, 0, 0] }, weapon: { r: [rest, 0, 0] }, foreL: { r: [0.5, 0, 0] } },
            { ...stance, torso: { r: [0.3, 0, 0.1] }, armR: { r: [0.9, 0, 0] }, foreR: { r: [0, 0, 0] }, weapon: { r: [rest, 0, 0] }, foreL: { r: [0.4, 0, 0] } },
            { ...stance, torso: { r: [0.25, 0, 0.1] }, armR: { r: [0.4, 0, 0] }, foreR: { r: [0.1, 0, 0] }, weapon: { r: [rest, 0, 0] }, foreL: { r: [0.4, 0, 0] } },
          ],
    };
    anims.hurt = {
      fps: 8,
      loop: false,
      frames: [base({ torso: { r: [-0.35, 0, 0] }, head: { r: [-0.3, 0, 0] }, armL: { r: [-0.5, 0.5, 0] }, armR: { r: [-0.5, -0.5, 0] }, foreL: { r: [0.8, 0, 0] }, foreR: { r: [0.8, 0, 0] }, pelvis: { t: [0, -1.5, 0] }, shinL: { r: [-0.3, 0, 0] }, cape: { r: [0.2, 0, 0] } })],
    };
    anims.death = {
      fps: 7,
      loop: false,
      frames: [
        base({ torso: { r: [-0.4, 0, 0] }, head: { r: [-0.4, 0, 0] }, legL: { r: [0.6, 0, 0] }, shinL: { r: [-1.0, 0, 0] }, legR: { r: [0.3, 0, 0] }, shinR: { r: [-0.8, 0, 0] }, pelvis: { t: [0, -2, -3] }, armL: { r: [-0.6, 0.6, 0] }, armR: { r: [-0.6, -0.6, 0] } }),
        base({ pelvis: { r: [-0.9, 0, 0], t: [0, -4, -6] }, torso: { r: [-0.2, 0, 0] }, legL: { r: [0.5, 0, 0] }, shinL: { r: [-0.6, 0, 0] }, armL: { r: [-1.2, 0.5, 0] }, armR: { r: [-1.2, -0.5, 0] } }),
        base({ pelvis: { r: [-1.5, 0, 0], t: [0, -6, -11] }, armL: { r: [-2.4, 0.6, 0] }, armR: { r: [-2.4, -0.6, 0] }, foreL: { r: [0.1, 0, 0] }, foreR: { r: [0.1, 0, 0] }, legL: { r: [0.2, 0, 0] }, shinL: { r: [-0.3, 0, 0] } }),
      ],
    };
  }
  if (name === 'hero') {
    const tuck = (pr: number, l: number, a: number, t: number) => ({
      pelvis: { r: [pr, 0, 0] as Vec3, t: [0, 0, -4] as Vec3 },
      legL: { r: [l, 0, 0] as Vec3 },
      shinL: { r: [-2.0, 0, 0] as Vec3 },
      legR: { r: [l - 0.3, 0, 0] as Vec3 },
      shinR: { r: [-2.0, 0, 0] as Vec3 },
      armL: { r: [a, 0, 0] as Vec3 },
      foreL: { r: [1.2, 0, 0] as Vec3 },
      armR: { r: [a, 0, 0] as Vec3 },
      foreR: { r: [1.2, 0, 0] as Vec3 },
      torso: { r: [t, 0, 0] as Vec3 },
      head: { r: [0.5, 0, 0] as Vec3 },
      weapon: { r: [rest, 0, 0] as Vec3 },
    });
    anims.roll = { fps: 12, loop: false, frames: [tuck(0.9, 1.4, 1.0, 0.5), tuck(2.4, 1.8, 1.5, 0.7), tuck(4.2, 1.8, 1.5, 0.7), tuck(5.8, 1.2, 0.8, 0.4)] };
  }
  return { name, grid: [46, 54, 52], parts, anims };
}

export const HERO_LOOK: Look = {
  skin: [C.SK0, C.SK1, C.SK2],
  hair: C.H1,
  hairDark: C.H0,
  hairStyle: 'spiky',
  iris: C.IRIS_B,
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
  idle: 'guard',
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
  idle: 'menace',
};

export const VILLAGER_M: Look = {
  skin: [C.SK0, C.SK1, C.SK2],
  hair: C.H2,
  hairDark: C.H1,
  hairStyle: 'short',
  lacing: true,
  hat: 'montera',
  hatColor: C.H0,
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
  hairDark: C.H0,
  hairStyle: 'bun',
  iris: C.IRIS_G,
  dressDark: C.CR0,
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
  idle: 'clasped',
};

// ---------------------------------------------------------------------------
// Trasgu: mischievous Asturian goblin with a red cap.

export function trasguRig(): RigDef {
  const [sk0, sk1, sk2] = [C.TG0, C.TG1, C.TG2];
  const skin = (x: number, y: number, z: number) => (hash(x, y, z, 4) > 0.9 ? sk0 : sk1);
  // stubby legs with big round feet
  const legM = new VoxelModel(6, 9, 9);
  legM.capsule(3, 3, 7.5, 3, 3.4, 3, 1.9, 1.6, C.LE1);
  legM.ellipsoid(3, 4.4, 1.6, 2.2, 3.2, 1.7, sk1);
  // round belly with a patched tunic and a rope belt
  const pel = new VoxelModel(11, 9, 6);
  pel.ellipsoid(5.5, 4.5, 3, 4.6, 3.8, 3, C.LE1);
  const tor = new VoxelModel(12, 11, 10);
  tor.ellipsoid(6, 5.5, 4.2, 5.4, 4.8, 4.6, (x, y, z) => (hash(x, y, z) > 0.85 ? C.LE0 : z > 6 ? C.LE2 : C.LE1));
  tor.ellipsoid(6, 5.5, 1.6, 5.4, 4.9, 0.8, C.W1); // rope belt
  tor.front(4, 5, C.CR1);
  tor.front(5, 5, C.CR1); // patch
  // big round head, droopy ears, potato nose, yellow eyes, toothy grin
  const hd = new VoxelModel(24, 20, 22);
  const cx = 12;
  const cy = 11;
  hd.ellipsoid(cx, cy, 7, 5.8, 5.4, 5.4, skin);
  hd.ellipsoid(cx, cy + 1, 4.4, 4.6, 4.4, 3.2, skin); // jowls
  for (const sd of [-1, 1]) {
    hd.capsule(cx + sd * 5, cy - 0.5, 7.5, cx + sd * 10.5, cy - 1.5, 6, 1.9, 0.6, sk1); // ears
    hd.capsule(cx + sd * 5.5, cy - 0.1, 7.5, cx + sd * 9.5, cy - 0.8, 6.2, 0.9, 0.4, sk2); // inner ear
  }
  for (const ex of [9, 14]) {
    for (let z = 7; z <= 8; z++) for (let x = ex; x <= ex + 1; x++) hd.front(x, z, C.FI2);
    hd.front(ex + (ex < cx ? 1 : 0), 7, C.EYE_D);
    hd.front(ex + (ex < cx ? 0 : 1), 8, C.EYE_W);
    hd.front(ex, 9, sk0);
    hd.front(ex + 1, 9, sk0); // heavy brows
  }
  hd.ellipsoid(cx, cy + 5.6, 5.4, 1.6, 1.4, 1.5, sk2); // nose
  for (let x = 9; x <= 15; x++) hd.front(x, 3, x === 10 || x === 14 ? C.EYE_W : C.EYE_D);
  hd.front(9, 4, C.EYE_D);
  hd.front(15, 4, C.EYE_D); // grin corners
  // the red cap (gorru coloráu): a floppy cone that droops backwards, with a tassel
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const r = 5.4 * (1 - t) + 0.9;
    const yy = cy - 1.4 - Math.sin(t * PI * 0.6) * 7.5;
    const zz = 10.8 + Math.sin(t * PI * 0.5) * 4.5 - t * t * 4.5;
    hd.ellipsoid(cx, yy, zz, r, r, 1.2, (x, y, z) => (i === 0 && z < 10.5 ? -1 : (x + y + z) % 7 === 0 ? C.CR0 : i === 0 ? C.CR0 : C.CR2));
  }
  hd.ellipsoid(cx, cy - 8.9, 10.6, 1.4, 1.4, 1.4, C.AU2); // tassel
  // arms and hands
  const armM = new VoxelModel(5, 6, 10);
  armM.capsule(2.5, 2.5, 8.5, 2.5, 2.8, 3, 1.5, 1.3, sk1);
  armM.ellipsoid(2.5, 3, 2, 1.8, 1.8, 1.8, sk1);
  const club = weaponModel('club');
  const parts: Part[] = [
    { name: 'pelvis', model: pel, pivot: [5.5, 4.5, 3], at: [20, 22, 9.5] },
    { name: 'legL', parent: 'pelvis', model: legM, pivot: [3, 3, 7.5], at: [-2.4, 0, -1.6] },
    { name: 'legR', parent: 'pelvis', model: legM, pivot: [3, 3, 7.5], at: [2.4, 0, -1.6] },
    { name: 'torso', parent: 'pelvis', model: tor, pivot: [6, 5.5, 0.5], at: [0, 0, 1.5] },
    { name: 'head', parent: 'torso', model: hd, pivot: [cx, cy, 1.5], at: [0, 1.2, 7.6] },
    { name: 'armL', parent: 'torso', model: armM, pivot: [2.5, 2.5, 8.5], at: [-5.8, 0.5, 6.4] },
    { name: 'armR', parent: 'torso', model: armM, pivot: [2.5, 2.5, 8.5], at: [5.8, 0.5, 6.4] },
    { name: 'weapon', parent: 'armR', model: club.m, pivot: club.pivot, at: [0, 0.6, -6.6] },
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
    grid: [48, 46, 40],
    parts,
    anims: {
      idle: {
        fps: 6,
        loop: true,
        frames: Array.from({ length: 6 }, (_, i) => {
          const ph = (i / 6) * PI * 2;
          const b = Math.sin(ph);
          // a restless bounce from foot to foot, head cocked, club tapping
          return {
            pelvis: { t: [0.6 * b, 0, -0.4 + 0.5 * Math.abs(b)], r: [0, 0.08 * b, 0] },
            torso: { r: [hunch, -0.06 * b, 0.08 * b] },
            legL: { r: [0.15 * Math.max(0, b), 0, 0] },
            legR: { r: [0.15 * Math.max(0, -b), 0, 0] },
            head: { r: [-hunch + 0.05 * Math.cos(ph), 0.18 * Math.sin(ph * 0.5 + 0.5), 0.25 * Math.sin(ph + 1)] },
            armL: { r: [0.3, 0, -0.3 - 0.1 * b] },
            armR: { r: [0.5 + 0.25 * Math.max(0, Math.cos(ph)), 0, 0.2] },
            weapon: { r: [-1.2, 0, 0] },
          } as Pose;
        }),
      },
      walk: { fps: 14, loop: true, frames: Array.from({ length: 6 }, (_, i) => walk((i / 6) * PI * 2)) },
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
  hoof?: number;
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
  const legM = new VoxelModel(lw + 1, ld + 2, lh);
  const lcx = (lw + 1) / 2;
  const lcy = (ld + 2) / 2 - 0.5;
  legM.capsule(lcx, lcy, lh - 1.2, lcx, lcy, 2, lw / 2 + 0.2, lw / 2 - 0.5, (_x, _y, z) => (z > lh * 0.6 ? q.bodyFur[2] : q.bodyFur[1]));
  legM.ellipsoid(lcx, lcy + 0.8, 1.1, lw / 2, ld / 2 + 0.6, 1.2, q.hoof ?? q.bodyFur[0]);
  const fx = bw / 2 - lw / 2 - 0.5;
  const fy = bd / 2 - 4;
  const parts: Part[] = [
    { name: 'body', model: body, pivot: [bw / 2, bd / 2, bh / 2], at: [grid[0] / 2, grid[1] / 2, height] },
    { name: 'legFL', parent: 'body', model: legM, pivot: [lcx, lcy, lh], at: [-fx, fy, -bh / 2 + 3] },
    { name: 'legFR', parent: 'body', model: legM, pivot: [lcx, lcy, lh], at: [fx, fy, -bh / 2 + 3] },
    { name: 'legBL', parent: 'body', model: legM, pivot: [lcx, lcy, lh], at: [-fx, -fy, -bh / 2 + 3] },
    { name: 'legBR', parent: 'body', model: legM, pivot: [lcx, lcy, lh], at: [fx, -fy, -bh / 2 + 3] },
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
      idle: {
        fps: 5,
        loop: true,
        frames: Array.from({ length: 8 }, (_, i) => {
          const ph = (i / 8) * PI * 2;
          const p = run(0, 0);
          // breathing, a slow look around, an idle tail
          return {
            ...p,
            body: { t: [0, 0, 0.35 * Math.sin(ph)], r: [0.03 * Math.sin(ph), 0, 0] },
            head: { r: [0.12 + 0.08 * Math.sin(ph + 2), 0, 0.3 * Math.sin(ph)] },
            tail: { r: [0.45, 0, 0.35 * Math.sin(ph * 2)] },
            legFL: { r: [0.05, 0, 0] },
            legBR: { r: [-0.08, 0, 0] },
          } as Pose;
        }),
      },
      walk: { fps: 14, loop: true, frames: Array.from({ length: 6 }, (_, i) => run((i / 6) * PI * 2)) },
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
  const head = new VoxelModel(13, 17, 13);
  const fp = furPaint(fur, C.F3, 11, 5);
  head.ellipsoid(6.5, 5.5, 6, 4.8, 4.8, 4.4, fp); // skull
  head.ellipsoid(6.5, 4.5, 3.6, 5.6, 3.6, 2.6, C.F3); // cheek ruff
  head.capsule(6.5, 8, 4.8, 6.5, 14.2, 3.4, 2.6, 1.5, (_x, _y, z) => (z < 3.5 ? C.F3 : C.F2)); // muzzle
  head.ellipsoid(6.5, 15, 4, 1.1, 0.9, 0.9, C.EYE_D); // nose
  for (const sd of [-1, 1]) {
    head.capsule(6.5 + sd * 2.8, 4, 9, 6.5 + sd * 3.6, 3.2, 12.4, 1.6, 0.4, C.F1); // ears
    head.front(Math.round(6.5 + sd * 2.2 - 0.5), 7, C.AU2);
  }
  head.front(4, 7, C.AU2);
  head.front(8, 7, C.AU2);
  const tail = new VoxelModel(4, 14, 4);
  for (let y = 0; y < 14; y++) tail.cylinder(2, y, 1.6 + Math.sin((y / 13) * PI) * 0.6, 0, 3, y < 3 ? C.F3 : y % 3 === 0 ? C.F1 : C.F2);
  return quadRig('wolf', { body: [12, 26, 12], bodyFur: fur, belly: C.F3, legSize: [4, 4, 13], head, headAt: [0, 11, 4], tail, hoof: C.F0 }, [44, 64, 36], 16);
}

export function boarRig(): RigDef {
  const fur = [C.FB0, C.FB1, C.FB1, C.FB2];
  const head = new VoxelModel(14, 18, 13);
  head.ellipsoid(7, 6, 6.4, 5.6, 6, 5.2, furPaint(fur, C.FB1, 11, 7));
  head.capsule(7, 9, 5, 7, 14.5, 4, 3.4, 2.4, C.FB1); // snout
  head.ellipsoid(7, 16, 4, 2.4, 1, 2, C.PK0); // nose disc
  head.set(6, 16, 4, C.EYE_D);
  head.set(8, 16, 4, C.EYE_D);
  for (const sd of [-1, 1]) {
    head.capsule(7 + sd * 2.6, 13.5, 3, 7 + sd * 3.4, 14.5, 6.5, 0.8, 0.4, C.TUSK); // tusks
    head.capsule(7 + sd * 3.5, 3.5, 10, 7 + sd * 4.6, 2.5, 12.2, 1.4, 0.5, C.FB0); // ears
  }
  head.front(4, 8, C.EYE_R);
  head.front(10, 8, C.EYE_R);
  const tail = new VoxelModel(3, 6, 3);
  tail.box(1, 0, 1, 1, 5, 1, C.FB0);
  return quadRig('boar', { body: [16, 28, 15], bodyFur: fur, belly: C.FB2, legSize: [5, 5, 9], head, headAt: [0, 12, 2], tail, ridge: C.FB0, hoof: C.EYE_D }, [48, 68, 34], 14);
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
