import { buildAtlas, shadowFor } from './art';
import { allRigs } from './art/characters';
import { TREE_SPECIES } from './art/nature';
import { Renderer, type View } from './engine/renderer';
import { hash } from './engine/rng';

/** Debug view: lays out models on a lawn so the art can be reviewed. ?gallery=trees|chars|props|pieces */
export function gallery(kind: string, angle: number, zoom: number): void {
  const atlas = buildAtlas();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const r = new Renderer(canvas, atlas);
  r.zoom = zoom;
  const b = r.createBatch(false);
  const sh = r.createBatch(false);
  const ground = kind === 'pieces' ? 'cobble' : 'grass';
  for (let ty = -8; ty < 8; ty++) for (let tx = -14; tx < 14; tx++) b.add(atlas.get(`${ground}${Math.floor(hash(tx, ty) * 4)}`), tx * 32 + 16, ty * 32 + 16, -1);
  const put = (name: string, x: number, y: number, yaw = 0, shadow = 12) => {
    b.add(atlas.get(name), x, y, 0, yaw);
    sh.add(atlas.get(shadowFor(shadow)), x, y, -0.4, 0);
  };
  if (kind === 'trees') {
    TREE_SPECIES.forEach((sp, i) => put(`tree_${sp}0`, -340 + i * 80, -40, 0, 20));
    ['bush0', 'hydrangea0', 'hydrangea1', 'fern0', 'boulder0', 'flowers2', 'tuft0', 'horreo'].forEach((n, i) => put(n, -300 + i * 70, 90, 0, 12));
  } else if (kind === 'props') {
    ['well', 'fountain', 'stall', 'cart', 'boat0', 'bench', 'lamp', 'torch', 'barrel', 'crate1', 'clocktower', 'belltower'].forEach((n, i) =>
      put(n, -330 + (i % 6) * 120, i < 6 ? -60 : 110, 0, 16),
    );
  } else if (kind === 'pieces') {
    ['g_plain0', 'g_window0', 'g_door0', 'g_shop0', 'g_barn0', 'c_door0'].forEach((n, i) => put(n, -300 + i * 110, -80, 0, 0));
    ['u_window0', 'u_double0', 'u_balcony0', 'u_timber0', 'u_banner0', 'c_lancet0'].forEach((n, i) => put(n, -300 + i * 110, 60, 0, 0));
    ['slope', 'outer', 'inner', 'ridge', 'end', 'peak', 'flat'].forEach((s, i) => b.add(atlas.get(`roof_${s}_e`), -300 + i * 100, 170, 0));
  } else if (kind === 'poses') {
    // idle and walk frames side by side, for judging the animation
    ['hero', 'villager_f', 'bandit', 'villager_m'].forEach((n, row) => {
      for (let f = 0; f < 8; f += 2) put(`${n}:idle:${f}`, -190 + f * 21, -90 + row * 56, angle, 10);
      for (let f = 0; f < 8; f += 2) put(`${n}:walk:${f}`, 20 + f * 21, -90 + row * 56, angle + 1.2, 10);
    });
  } else if (kind === 'lineup') {
    // every character, facing the camera (top row) and turned away (bottom row)
    const names = ['hero', 'villager_m', 'villager_f', 'bandit', 'trasgu', 'wolf', 'boar'];
    names.forEach((n, i) => {
      const x = -180 + i * 60;
      put(`${n}:idle:0`, x, -30, angle, 10);
      put(`${n}:walk:1`, x, 50, angle + Math.PI * 0.75, 10);
    });
  } else {
    const rig = allRigs().find((rg) => rg.name === kind.replace('chars:', '')) ?? allRigs()[0];
    let i = 0;
    for (const [anim, a] of Object.entries(rig.anims))
      a.frames.forEach((_f, fi) => {
        put(`${rig.name}:${anim}:${fi}`, -330 + (i % 8) * 85, -60 + Math.floor(i / 8) * 110, 0, 10);
        i++;
      });
  }
  const view: View = { x: 0, y: 0, angle, tint: [1, 1, 1], night: 0, time: 0, shake: 0 };
  const loop = () => {
    r.render(view, [b], [sh], null);
    requestAnimationFrame(loop);
  };
  document.getElementById('loading')?.remove();
  requestAnimationFrame(loop);
}
