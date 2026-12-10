import type { Action } from '../engine/input';
import { t } from '../i18n';
import { GROUND } from '../world/format';
import type { WorldMap } from '../world/map';

const MAP_COLORS: Record<number, [number, number, number]> = {
  [GROUND.GRASS]: [96, 150, 70], [GROUND.LUSH]: [115, 172, 78], [GROUND.FOREST]: [52, 100, 52], [GROUND.SAND]: [226, 204, 150],
  [GROUND.WATER]: [56, 128, 158], [GROUND.DEEP]: [34, 82, 118], [GROUND.COBBLE]: [150, 146, 140], [GROUND.PLAZA]: [196, 180, 150],
  [GROUND.DIRT]: [150, 118, 80], [GROUND.PIER]: [128, 92, 58], [GROUND.ROCK]: [112, 112, 118],
};

/** HTML overlay: vitals, clock, place banner, minimap, dialogue, floating numbers, touch buttons. */
export class Hud {
  private readonly el: Record<string, HTMLElement> = {};
  private readonly mini: HTMLCanvasElement;
  private readonly big: HTMLCanvasElement;
  private readonly mapImg: HTMLCanvasElement;
  private readonly floats: HTMLElement;
  showStats = false;
  private last = '';
  private player: [number, number, number] = [0, 0, 0];

  constructor(
    root: HTMLElement,
    private readonly world: WorldMap,
    onButton: (a: Action) => void,
  ) {
    const touch = matchMedia('(pointer: coarse)').matches;
    root.innerHTML = `
      <div class="hud-top">
        <div class="hud-vitals">
          <div class="hud-name"><strong>${t('title')}</strong> <span class="hud-level"></span></div>
          <div class="bar hp"><i></i><b></b></div>
          <div class="bar xp"><i></i></div>
          <div class="hud-coins"></div>
        </div>
        <div class="hud-right">
          <div class="hud-clock"></div>
          <canvas class="hud-mini" width="150" height="150"></canvas>
        </div>
      </div>
      <div class="hud-place" hidden></div>
      <div class="hud-toast" hidden></div>
      <pre class="hud-stats" hidden></pre>
      <div class="hud-floats"></div>
      <div class="hud-prompt" hidden>${touch ? t('btnTalk') : t('talk')}</div>
      <div class="hud-dialog" hidden><div class="hud-dialog-name"></div><p class="hud-dialog-text"></p><small>${t('close')}</small></div>
      <div class="hud-map" hidden><div class="hud-map-title">${t('mapTitle')}</div><canvas></canvas><small>${t('attribution')}</small></div>
      <div class="hud-help">${touch ? t('controlsTouch') : t('controls')}</div>
      ${touch ? `<div class="hud-buttons"><button data-a="roll">${t('btnRoll')}</button><button data-a="talk">${t('btnTalk')}</button><button data-a="attack" class="big">${t('btnAttack')}</button></div>` : ''}
      <div class="hud-credit">${t('attribution')}</div>`;
    for (const k of ['level', 'coins', 'clock', 'place', 'toast', 'stats', 'prompt', 'dialog', 'dialog-name', 'dialog-text', 'map', 'help'])
      this.el[k] = root.querySelector(`.hud-${k}`)!;
    this.el.hp = root.querySelector('.bar.hp i')!;
    this.el.hpText = root.querySelector('.bar.hp b')!;
    this.el.xp = root.querySelector('.bar.xp i')!;
    this.floats = root.querySelector('.hud-floats')!;
    this.mini = root.querySelector('.hud-mini')!;
    this.big = root.querySelector('.hud-map canvas')!;
    root.querySelectorAll<HTMLButtonElement>('.hud-buttons button').forEach((b) =>
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        onButton(b.dataset.a as Action);
      }),
    );
    this.mini.addEventListener('click', () => this.toggleMap());
    this.el.map.addEventListener('click', () => this.toggleMap());
    // one pixel per tile
    this.mapImg = document.createElement('canvas');
    this.mapImg.width = world.w;
    this.mapImg.height = world.h;
    const ctx = this.mapImg.getContext('2d')!;
    const img = ctx.createImageData(world.w, world.h);
    for (let i = 0; i < world.w * world.h; i++) {
      const c = world.building[i] ? [176, 96, 70] : world.treeAt.has(i) ? [44, 86, 44] : MAP_COLORS[world.ground[i]] ?? [0, 0, 0];
      img.data.set([c[0], c[1], c[2], 255], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    setTimeout(() => this.el.help.classList.add('fade'), 12000);
  }

  setVitals(hp: number, maxHp: number, xp: number, xpNext: number, level: number, coins: number): void {
    const key = `${hp}/${maxHp}/${xp}/${xpNext}/${level}/${coins}`;
    if (key === this.last) return;
    this.last = key;
    this.el.hp.style.width = `${(100 * hp) / maxHp}%`;
    this.el.hpText.textContent = `${hp} / ${maxHp}`;
    this.el.xp.style.width = `${(100 * xp) / xpNext}%`;
    this.el.level.textContent = `${t('level')} ${level}`;
    this.el.coins.textContent = `● ${coins}`;
  }

  setClock(text: string): void {
    const s = `${t('time')} ${text}`;
    if (this.el.clock.textContent !== s) this.el.clock.textContent = s;
  }

  setStats(lines: string[]): void {
    this.el.stats.hidden = !this.showStats;
    if (this.showStats) this.el.stats.textContent = lines.join('\n');
  }

  setPrompt(pos: [number, number] | null): void {
    this.el.prompt.hidden = !pos;
    if (pos) this.el.prompt.style.transform = `translate(${pos[0]}px, ${pos[1]}px) translate(-50%, -100%)`;
  }

  showPlace(name: string): void {
    const el = this.el.place;
    el.textContent = name;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  toast(text: string): void {
    const el = this.el.toast;
    el.textContent = text;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  floatText(pos: [number, number], text: string, kind: 'dmg' | 'hurt' | 'xp'): void {
    const d = document.createElement('div');
    d.className = `float ${kind}`;
    d.textContent = text;
    d.style.left = `${pos[0]}px`;
    d.style.top = `${pos[1]}px`;
    this.floats.appendChild(d);
    setTimeout(() => d.remove(), 900);
  }

  get dialogOpen(): boolean {
    return !this.el.dialog.hidden;
  }

  openDialog(name: string, text: string): void {
    this.el['dialog-name'].textContent = name;
    this.el['dialog-text'].textContent = text;
    this.el.dialog.hidden = false;
  }

  closeDialog(): void {
    this.el.dialog.hidden = true;
  }

  toggleMap(): void {
    this.el.map.hidden = !this.el.map.hidden;
    if (!this.el.map.hidden) this.drawBig();
  }

  /** Minimap: a north-up crop around the player. Angle shows the camera's view direction. */
  setMapPlayer(tx: number, ty: number, angle: number): void {
    this.player = [tx, ty, angle];
    const ctx = this.mini.getContext('2d')!;
    const S = 150;
    const span = 100; // tiles across
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#22526f';
    ctx.fillRect(0, 0, S, S);
    ctx.drawImage(this.mapImg, tx - span / 2, ty - span / 2, span, span, 0, 0, S, S);
    this.marker(ctx, S / 2, S / 2, angle);
    if (!this.el.map.hidden) this.drawBig();
  }

  private marker(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-angle);
    ctx.fillStyle = '#ffe28a';
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawBig(): void {
    const c = this.big;
    const w = Math.min(window.innerWidth - 40, (window.innerHeight - 90) * (this.world.w / this.world.h));
    const h = w * (this.world.h / this.world.w);
    if (c.width !== Math.round(w)) {
      c.width = Math.round(w);
      c.height = Math.round(h);
    }
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.mapImg, 0, 0, c.width, c.height);
    const k = c.width / this.world.w;
    this.marker(ctx, this.player[0] * k, this.player[1] * k, this.player[2]);
  }
}
