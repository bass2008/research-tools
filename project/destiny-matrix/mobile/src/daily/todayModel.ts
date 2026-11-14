import { c, getScheme } from '../theme/scheme';

export function yearFraction(date: Date) {
  const y = date.getFullYear(), start = new Date(y, 0, 1).getTime();
  return (date.getTime() - start) / (new Date(y + 1, 0, 1).getTime() - start);
}

// Lighter for low energies, night for high ones: the same ramp as the v4 cells, in the app's teal.
const STOPS: [number, [number, number, number]][] = [
  [0, [221, 238, 230]], [0.25, [150, 207, 196]], [0.5, [52, 158, 146]],
  [0.72, [14, 112, 106]], [0.88, [11, 74, 75]], [1, [8, 47, 50]],
];
const level = (n: number) => Math.max(0, Math.min(1, (n - 3) / 11));
function rgb(n: number): [number, number, number] {
  const t = level(n);
  for (let i = 1; i < STOPS.length; i++) {
    if (t <= STOPS[i][0]) {
      const [t0, c0] = STOPS[i - 1], [t1, c1] = STOPS[i], k = (t - t0) / (t1 - t0);
      return c0.map((v, j) => Math.round(v + (c1[j] - v) * k)) as [number, number, number];
    }
  }
  return STOPS[STOPS.length - 1][1];
}
export function energyColor(n: number, alpha = 1) {
  const paper = getScheme() === 'gold' ? [255, 248, 234] : [255, 255, 255];
  return `rgb(${rgb(n).map((v, j) => Math.round(v * alpha + paper[j] * (1 - alpha))).join(',')})`;
}
export const energyInk = (n: number, alpha = 1) => alpha < 0.6 || level(n) < 0.42 ? c('#20313a') : c('#ffffff');
