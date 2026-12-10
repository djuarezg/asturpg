/** Tiny synthesised sound effects (no audio files needed). */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  unlock(): void {
    if (this.ctx) return;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol = 0.5, slide = 0, delay = 0): void {
    const c = this.ctx;
    if (!c || !this.master || this.muted) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur);
  }

  private noise(dur: number, freq: number, vol = 0.4, q = 1): void {
    const c = this.ctx;
    if (!c || !this.master || this.muted) return;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  swing(): void {
    this.noise(0.14, 1800, 0.5, 0.8);
  }
  hit(): void {
    this.tone(160, 0.12, 'square', 0.35, -90);
    this.noise(0.08, 900, 0.5);
  }
  hurt(): void {
    this.tone(220, 0.25, 'sawtooth', 0.3, -150);
  }
  roll(): void {
    this.noise(0.2, 500, 0.3, 0.6);
  }
  coin(): void {
    this.tone(988, 0.08, 'square', 0.15);
    this.tone(1319, 0.18, 'square', 0.15, 0, 0.07);
  }
  heal(): void {
    this.tone(523, 0.1, 'triangle', 0.3);
    this.tone(784, 0.2, 'triangle', 0.3, 0, 0.08);
  }
  kill(): void {
    this.tone(300, 0.35, 'triangle', 0.3, -220);
  }
  levelUp(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'square', 0.18, 0, i * 0.09));
  }
  talk(): void {
    this.tone(660, 0.05, 'square', 0.1);
  }
}
