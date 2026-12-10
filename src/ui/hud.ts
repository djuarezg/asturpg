import { t } from '../i18n';

/** HTML overlay: title, clock, help line, stats, talk prompt and dialogue box. */
export class Hud {
  private readonly clock: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly dialog: HTMLElement;
  private readonly dialogName: HTMLElement;
  private readonly dialogText: HTMLElement;
  showStats = true;

  constructor(root: HTMLElement) {
    const touch = matchMedia('(pointer: coarse)').matches;
    root.innerHTML = `
      <div class="hud-top">
        <div class="hud-title"><strong>${t('title')}</strong> <span>${t('subtitle')}</span></div>
        <div class="hud-clock"></div>
      </div>
      <pre class="hud-stats"></pre>
      <div class="hud-prompt" hidden>${t('talk')}</div>
      <div class="hud-dialog" hidden><div class="hud-dialog-name"></div><p class="hud-dialog-text"></p><small>${t('close')}</small></div>
      <div class="hud-help">${touch ? t('controlsTouch') : t('controls')}</div>`;
    this.clock = root.querySelector('.hud-clock')!;
    this.stats = root.querySelector('.hud-stats')!;
    this.prompt = root.querySelector('.hud-prompt')!;
    this.dialog = root.querySelector('.hud-dialog')!;
    this.dialogName = root.querySelector('.hud-dialog-name')!;
    this.dialogText = root.querySelector('.hud-dialog-text')!;
  }

  setClock(text: string): void {
    const s = `${t('time')} ${text}`;
    if (this.clock.textContent !== s) this.clock.textContent = s;
  }

  setStats(lines: string[]): void {
    this.stats.hidden = !this.showStats;
    if (this.showStats) this.stats.textContent = lines.join('\n');
  }

  /** Shows the talk prompt at CSS pixel position, or hides it with null. */
  setPrompt(pos: [number, number] | null): void {
    this.prompt.hidden = !pos;
    if (pos) this.prompt.style.transform = `translate(${pos[0]}px, ${pos[1]}px) translate(-50%, -100%)`;
  }

  get dialogOpen(): boolean {
    return !this.dialog.hidden;
  }

  openDialog(name: string, text: string): void {
    this.dialogName.textContent = name;
    this.dialogText.textContent = text;
    this.dialog.hidden = false;
  }

  closeDialog(): void {
    this.dialog.hidden = true;
  }
}
