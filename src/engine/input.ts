/**
 * Keyboard, mouse, gamepad and touch input folded into a few game-level signals.
 */
export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  /** Accumulated camera rotation from mouse drags / two-finger twists (radians). */
  rotateDelta = 0;
  zoomDelta = 0;
  private touchMove: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  private dragX: number | null = null;

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    target.addEventListener('contextmenu', (e) => e.preventDefault());
    target.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        if (!this.touchMove && e.clientX < window.innerWidth / 2) {
          this.touchMove = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
        } else {
          this.dragX = e.clientX;
        }
      } else if (e.button === 2 || e.button === 1) {
        this.dragX = e.clientX;
      }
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
        this.zoomDelta += Math.sign(e.deltaY) * -1;
        e.preventDefault();
      },
      { passive: false },
    );
  }

  down(code: string): boolean {
    return this.keys.has(code);
  }

  /** True only on the frame the key went down. */
  hit(code: string): boolean {
    return this.pressed.has(code);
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
    if (pad) {
      const [ax, ay] = [pad.axes[0] ?? 0, pad.axes[1] ?? 0];
      if (Math.hypot(ax, ay) > 0.2) {
        x += ax;
        y += ay;
      }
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

  /** Continuous camera rotation intent (-1..1). */
  rotate(): number {
    let r = 0;
    if (this.down('KeyQ')) r -= 1;
    if (this.down('KeyE')) r += 1;
    const pad = navigator.getGamepads?.()[0];
    if (pad && Math.abs(pad.axes[2] ?? 0) > 0.2) r += pad.axes[2];
    return r;
  }

  endFrame(): void {
    this.pressed.clear();
    this.rotateDelta = 0;
    this.zoomDelta = 0;
  }
}
