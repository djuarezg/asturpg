import './style.css';
import { buildAtlas, GROUND_VARIANTS } from './art';
import { TILE } from './art/ground';
import { Input } from './engine/input';
import { Renderer, type View } from './engine/renderer';
import { hash, mulberry32 } from './engine/rng';
import { formatHour, tintAt } from './game/daylight';
import { buildPlaza } from './game/scene-plaza';
import { GROUND_MODEL, type Npc } from './game/world';
import { setLanguage, t } from './i18n';
import { Hud } from './ui/hud';

const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => (params.has(k) ? Number(params.get(k)) : d);

function fail(msg: string): never {
  document.getElementById('loading')!.textContent = msg;
  throw new Error(msg);
}

async function start(): Promise<void> {
  setLanguage(params.get('lang') ?? 'es');
  document.getElementById('loading')!.textContent = t('loading');
  await new Promise((r) => requestAnimationFrame(r)); // let the loading text paint

  const maxTex = Renderer.maxTextureSize();
  if (!maxTex) fail(t('noWebgl'));
  const atlas = buildAtlas(Math.min(4096, maxTex));
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const renderer = new Renderer(canvas, atlas);
  renderer.zoom = num('zoom', 0);
  const input = new Input(canvas);
  const hud = new Hud(document.getElementById('hud')!);
  hud.showStats = params.get('stats') !== '0';
  const world = buildPlaza();

  // Static geometry: ground one slice below z=0, then every placed object.
  const statics = renderer.createBatch(false);
  for (let ty = 0; ty < world.h; ty++)
    for (let tx = 0; tx < world.w; tx++) {
      const v = Math.floor(hash(tx, ty, 77) * GROUND_VARIANTS);
      const m = atlas.get(`${GROUND_MODEL[world.getGround(tx, ty)]}${v}`);
      statics.add(m, (tx + 0.5) * TILE, (ty + 0.5) * TILE, -1);
    }
  for (const p of world.props) statics.add(atlas.get(p.model), p.x, p.y, 0, p.yaw);
  const stress = num('stress', 0);
  if (stress) {
    const rnd = mulberry32(9);
    for (let i = 0; i < stress; i++)
      statics.add(atlas.get(`chestnut${i % 3}`), rnd() * world.w * TILE, (13 + rnd() * (world.h - 13)) * TILE, 0, rnd() * 6.3);
  }

  const dynamic = renderer.createBatch(true);
  const hero = [atlas.get('hero0'), atlas.get('hero1'), atlas.get('hero2')];
  const shadow = atlas.get('shadow');
  const player = { x: world.spawn[0], y: world.spawn[1], yaw: Math.PI, walk: 0 };
  const view: View = { x: player.x, y: player.y, angle: num('angle', 0), tint: [1, 1, 1] };
  let targetAngle = view.angle;
  let hour = num('hour', 9.5);
  let talking: Npc | null = null;

  let last = performance.now();
  let fpsTime = 0;
  let fpsFrames = 0;
  let fps = 0;
  document.getElementById('loading')!.remove();

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    // Camera rotation and zoom.
    targetAngle += input.rotate() * 1.8 * dt + input.rotateDelta;
    if (input.hit('KeyR')) targetAngle = Math.round(targetAngle / (Math.PI * 2)) * Math.PI * 2;
    view.angle += (targetAngle - view.angle) * Math.min(1, dt * 12);
    if (input.zoomDelta || input.hit('Equal') || input.hit('Minus')) {
      const dz = input.zoomDelta + (input.hit('Equal') ? 1 : 0) - (input.hit('Minus') ? 1 : 0);
      renderer.zoom = Math.max(-1, Math.min(3, renderer.zoom + Math.sign(dz)));
    }
    if (input.hit('F3')) hud.showStats = !hud.showStats;

    // Movement relative to the screen: rotate the input back into world space.
    const [mx, my] = hud.dialogOpen ? [0, 0] : input.move();
    const moving = Math.hypot(mx, my) > 0.05;
    if (moving) {
      const c = Math.cos(view.angle);
      const s = Math.sin(view.angle);
      const wx = mx * c + my * s;
      const wy = -mx * s + my * c;
      const speed = 48 * (input.down('ShiftLeft') ? 1.7 : 1); // ≈ 4.5 m/s
      [player.x, player.y] = world.move(player.x, player.y, wx * speed * dt, wy * speed * dt, 6);
      const want = Math.atan2(-wx, wy);
      let d = want - player.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      player.yaw += d * Math.min(1, dt * 14);
      player.walk += dt * 9;
    } else {
      player.walk = 0;
    }

    // Nearest NPC within talking range.
    let near: Npc | null = null;
    let best = 52;
    for (const n of world.npcs) {
      const d = Math.hypot(n.x - player.x, n.y - player.y);
      if (d < best) {
        best = d;
        near = n;
      }
    }
    if (input.hit('Space') || input.hit('Enter')) {
      if (hud.dialogOpen) {
        hud.closeDialog();
        talking = null;
      } else if (near) {
        talking = near;
        hud.openDialog(near.name, near.line);
      }
    }
    if (talking && !near) {
      hud.closeDialog();
      talking = null;
    }

    view.x += (player.x - view.x) * Math.min(1, dt * 8);
    view.y += (player.y - view.y) * Math.min(1, dt * 8);
    hour += dt / 20; // one in-game hour every 20 s
    view.tint = tintAt(hour);
    const sky = [0.07, 0.16, 0.22];
    renderer.clearColor = [sky[0] * view.tint[0], sky[1] * view.tint[1], sky[2] * view.tint[2]];

    dynamic.clear();
    const step = Math.floor(player.walk) % 4;
    const heroFrame = !moving ? 0 : step === 1 ? 1 : step === 3 ? 2 : 0;
    dynamic.add(hero[heroFrame], player.x, player.y, 0, player.yaw);
    dynamic.add(shadow, player.x, player.y, -0.5, player.yaw);
    for (const n of world.npcs) {
      const facing = talking === n ? Math.atan2(-(player.x - n.x), player.y - n.y) : n.yaw;
      dynamic.add(atlas.get(n.model), n.x, n.y, 0, facing);
      dynamic.add(shadow, n.x, n.y, -0.5, facing);
    }

    renderer.render(view, [statics, dynamic]);

    if (near && !hud.dialogOpen) {
      const [px, py] = renderer.project(view, near.x, near.y, 34);
      const k = renderer.scale / (window.devicePixelRatio || 1);
      hud.setPrompt([px * k, py * k]);
    } else hud.setPrompt(null);

    fpsFrames++;
    fpsTime += dt;
    if (fpsTime > 0.5) {
      fps = Math.round(fpsFrames / fpsTime);
      fpsFrames = 0;
      fpsTime = 0;
    }
    hud.setClock(formatHour(hour));
    hud.setStats([
      `${t('fps')}: ${fps}`,
      `${t('slices')}: ${(statics.count + dynamic.count).toLocaleString('es-ES')}`,
      `${t('resolution')}: ${renderer.width}×${renderer.height} ×${renderer.scale}`,
      `Atlas: ${atlas.size}px, ${Math.round(atlas.usage * 100)}%`,
    ]);
    input.endFrame();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((e) => {
  console.error(e);
  const el = document.getElementById('loading');
  if (el) el.textContent = String(e?.message ?? e);
});
