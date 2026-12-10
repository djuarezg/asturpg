/** Day/night colour grading. Hours are 0..24. */
const KEYS: [number, [number, number, number]][] = [
  [0, [0.3, 0.34, 0.55]],
  [5, [0.34, 0.37, 0.56]],
  [7, [0.95, 0.78, 0.7]],
  [9, [1, 0.97, 0.92]],
  [12, [1, 1, 1]],
  [17, [1, 0.95, 0.88]],
  [19.5, [0.95, 0.66, 0.54]],
  [21, [0.4, 0.4, 0.62]],
  [24, [0.3, 0.34, 0.55]],
];

export function tintAt(hour: number): [number, number, number] {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [h0, a] = KEYS[i];
    const [h1, b] = KEYS[i + 1];
    if (h >= h0 && h <= h1) {
      const f = (h - h0) / (h1 - h0);
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }
  }
  return KEYS[0][1];
}

export function formatHour(hour: number): string {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((hour % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
