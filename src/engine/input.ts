export type Action = 'attack' | 'roll' | 'talk' | 'map' | 'stats' | 'resetCam' | 'zoomIn' | 'zoomOut';

const KEYS: Record<Action, string[]> = {
  attack: ['KeyJ'],
  roll: ['Space', 'KeyK'],
  talk: ['KeyF', 'Enter'],
  map: ['KeyM'],
  stats: ['F3'],
  resetCam: ['KeyR'],
  zoomIn: ['Equal', 'NumpadAdd'],
  zoomOut: ['Minus', 'NumpadSubtract'],
};
const PAD: Partial<Record<Action, number>> = { attack: 0, roll: 1, talk: 2, map: 8 };

/** Keyboard, mouse, gamepad and touch folded into game actions. */
export class Input {
  private keys = new Set<string>();
  private hits = new Set<Action>();
  private padPrev: boolean[] = [];
  rotateDelta = 0;
  zoomDelta = 0;
  private touchMove: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  private dragX: number | null = null;
  /** Fired on the first user gesture (to unlock audio). */
  onGesture: (() => void) | null = null;

  constructor(target: HTMLElement) {
    const gesture = () => {
      this.onGesture?.();
      this.onGesture = null;
    };
    window.addEventListener('keydown', (e) => {
      gesture();
      if (!this.keys.has(e.code)) for (const [a, ks] of Object.entries(KEYS)) if (ks.includes(e.code)) this.hits.add(a as Action);
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'F3') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    target.addEventListener('pointerdown', (e) => {
      gesture();
      if (e.pointerType === 'touch') {
        if (!this.touchMove && e.clientX < window.innerWidth / 2) this.touchMove = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
        else this.dragX = e.clientX;
      } else if (e.button === 0) this.hits.add('attack');
      else if (e.button === 2 || e.button === 1) this.dragX = e.clientX;
      target.setPointerCapture(e.pointerId);
    });
    target.addEventListener('pointermove', (e) => {
      if (this.touchMove && e.pointerId === this.touchMove.id) {
        this.touchMove.x = e.clientX;
        this.touchMove.y = e.clientY;
      } else if (this.dragX !== null) {
        this.rotateDelta += (e.clientX - this.dragX) * 0.008;
        this.dragX = e.clientX;
      }
    });
    const end = (e: PointerEvent) => {
      if (this.touchMove && e.pointerId === this.touchMove.id) this.touchMove = null;
      else this.dragX = null;
    };
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
    target.addEventListener(
      'wheel',
      (e) => {
        this.zoomDelta -= Math.sign(e.deltaY);
        e.preventDefault();
      },
      { passive: false },
    );
  }

  /** On-screen touch buttons call this. */
  trigger(a: Action): void {
    this.onGesture?.();
    this.onGesture = null;
    this.hits.add(a);
  }

  down(code: string): boolean {
    return this.keys.has(code);
  }

  hit(a: Action): boolean {
    return this.hits.has(a);
  }

  /** Polls the gamepad; call once per frame before reading actions. */
  poll(): void {
    const pad = navigator.getGamepads?.()[0];
    if (!pad) return;
    for (const [a, b] of Object.entries(PAD)) {
      const now = !!pad.buttons[b!]?.pressed;
      if (now && !this.padPrev[b!]) this.hits.add(a as Action);
      this.padPrev[b!] = now;
    }
  }

  /** Movement intent in screen space: x right, y down, length ≤ 1. */
  move(): [number, number] {
    let x = 0;
    let y = 0;
    if (this.down('KeyA') || this.down('ArrowLeft')) x -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) x += 1;
    if (this.down('KeyW') || this.down('ArrowUp')) y -= 1;
    if (this.down('KeyS') || this.down('ArrowDown')) y += 1;
    const pad = navigator.getGamepads?.()[0];
    if (pad && Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) > 0.2) {
      x += pad.axes[0];
      y += pad.axes[1];
    }
    if (this.touchMove) {
      const dx = (this.touchMove.x - this.touchMove.x0) / 50;
      const dy = (this.touchMove.y - this.touchMove.y0) / 50;
      if (Math.hypot(dx, dy) > 0.15) {
        x += dx;
        y += dy;
      }
    }
    const len = Math.hypot(x, y);
    return len > 1 ? [x / len, y / len] : [x, y];
  }

  running(): boolean {
    return this.down('ShiftLeft') || this.down('ShiftRight');
  }

  rotate(): number {
    let r = 0;
    if (this.down('KeyQ')) r -= 1;
    if (this.down('KeyE')) r += 1;
    const pad = navigator.getGamepads?.()[0];
    if (pad && Math.abs(pad.axes[2] ?? 0) > 0.2) r += pad.axes[2];
    return r;
  }

  endFrame(): void {
    this.hits.clear();
    this.rotateDelta = 0;
    this.zoomDelta = 0;
  }
}
