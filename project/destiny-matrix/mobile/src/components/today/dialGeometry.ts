import type { MapPoint } from '@/lib/matrixMap';

// Prototype v6 geometry in a 400-unit box; point angles and radius ratios come from web/lib/matrixMap.ts.
export const C = 200;
export const RO = 122;
export const WEEK = { inner: 136, outer: 156, mid: 146 };
export const MONTH = { inner: 160.5, outer: 170, chip: 165.5, gap: 16 };
export const YEAR = { radius: 185, gap: 22 };
export const W = 360 / 7;

export const polar = (angle: number, radius: number): [number, number] => {
  const t = angle * Math.PI / 180;
  return [C + radius * Math.cos(t), C + radius * Math.sin(t)];
};
export const f1 = (n: number) => n.toFixed(1);
export const dialRadius = (point: Pick<MapPoint, 'radius'>) => point.radius * RO / 248;

export type DotKind = 'big' | 'mid' | 'sm' | 'ctr';
export const kindOf = (point: Pick<MapPoint, 'radius' | 'size'>): DotKind =>
  point.radius === 0 ? 'ctr' : point.size === 'small' ? 'sm' : point.size;
export const DOT: Record<DotKind, { r: number; font: number }> = {
  big: { r: 11.5, font: 11.8 }, mid: { r: 10, font: 10.6 }, sm: { r: 9, font: 9.6 }, ctr: { r: 15.5, font: 15 },
};

export function sector(r1: number, r2: number, a1: number, a2: number) {
  const [x1, y1] = polar(a1, r2), [x2, y2] = polar(a2, r2), [x3, y3] = polar(a2, r1), [x4, y4] = polar(a1, r1);
  const large = a2 - a1 > 180 ? 1 : 0;
  return `M${f1(x1)} ${f1(y1)}A${r2} ${r2} 0 ${large} 1 ${f1(x2)} ${f1(y2)}L${f1(x3)} ${f1(y3)}A${r1} ${r1} 0 ${large} 0 ${f1(x4)} ${f1(y4)}Z`;
}

export function arc(r: number, a1: number, a2: number) {
  const [x1, y1] = polar(a1, r), [x2, y2] = polar(a2, r);
  return `M${f1(x1)} ${f1(y1)}A${r} ${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${f1(x2)} ${f1(y2)}`;
}

export const poly = (angles: number[], r: number) => angles.map(a => polar(a, r).map(f1).join(',')).join(' ');

export const weekAngle = (i: number) => -90 + i * W;
export const monthAngle = (day: number, days: number) => -90 + MONTH.gap / 2 + (day - 0.5) * (360 - MONTH.gap) / days;
export const yearAngle = (fraction: number) => -90 + YEAR.gap / 2 + fraction * (360 - YEAR.gap);
