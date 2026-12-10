import './style.css';
import { buildAtlas } from './art';
import { Input } from './engine/input';
import { Renderer } from './engine/renderer';
import { Game } from './game/game';
import { Sfx } from './game/sfx';
import { setLanguage, t } from './i18n';
import { Hud } from './ui/hud';
import { WorldMap } from './world/map';

const params = new URLSearchParams(location.search);
setLanguage(params.get('lang') ?? 'es');
const loading = document.getElementById('loading')!;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const setLoading = (s: string) => (loading.textContent = s);

async function start(): Promise<void> {
  if (params.has('gallery')) {
    const { gallery } = await import('./gallery');
    loading.hidden = true;
    gallery(params.get('gallery')!, Number(params.get('angle') ?? 0), Number(params.get('zoom') ?? 0));
    return;
  }
  if (!document.createElement('canvas').getContext('webgl2')) {
    setLoading(t('noWebgl'));
    return;
  }
  setLoading(t('loadingMap'));
  const worldP = WorldMap.load(import.meta.env.BASE_URL);
  setLoading(t('loadingArt'));
  await new Promise((r) => setTimeout(r, 0));
  const atlas = buildAtlas();
  const world = await worldP;
  // about 480 low-res pixels tall: roomy enough to see streets and plazas around you
  const renderer = new Renderer(canvas, atlas, 480);
  const input = new Input(canvas);
  const sfx = new Sfx();
  input.onGesture = () => sfx.unlock();
  const hud = new Hud(document.getElementById('hud')!, world, (a) => input.trigger(a));
  const game = new Game(world, atlas, renderer, input, hud, sfx);

  // Debug / screenshot parameters.
  if (params.has('at')) {
    const [x, y] = params.get('at')!.split(',').map(Number);
    game.teleport(x, y);
  }
  if (params.has('hour')) game.hour = Number(params.get('hour'));
  if (params.has('angle')) game.view.angle = Number(params.get('angle'));
  if (params.has('zoom')) renderer.zoom = Number(params.get('zoom'));
  if (params.has('stats')) hud.showStats = true;
  if (params.has('spawn')) {
    const [kind, n] = params.get('spawn')!.split(':');
    game.spawnNear(kind, Number(n ?? 3));
  }
  if (params.has('fight')) game.autoFight = true;
  if (params.has('freeze')) game.daySpeed = 0;

  // Build the chunks around the start before the first frame.
  renderer.resize();
  for (let i = 0; i < 12; i++) game.chunks.update(game.view, 50);
  if (params.has('sim')) {
    // Deterministic fixed-step simulation (used for screenshots and tests).
    const steps = Math.round(Number(params.get('sim')) * 60);
    for (let i = 0; i < steps; i++) game.update(1 / 60);
    if (params.has('still')) {
      game.render();
      loading.hidden = true;
      return;
    }
  }
  loading.hidden = true;

  let last = performance.now();
  let fpsAcc = 0;
  let fpsN = 0;
  const frame = (now: number) => {
    const dt = (now - last) / 1000;
    last = now;
    fpsAcc += dt;
    fpsN++;
    if (fpsAcc > 0.5) {
      game.fps = fpsN / fpsAcc;
      fpsAcc = 0;
      fpsN = 0;
    }
    game.update(dt);
    game.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  (window as unknown as { game: Game }).game = game;
}

start().catch((e) => {
  console.error(e);
  setLoading(`${t('loadError')} ${e instanceof Error ? e.message : e}`);
});
