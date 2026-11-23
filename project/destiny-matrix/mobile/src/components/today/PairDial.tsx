import { memo, useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, Polygon, Polyline, RadialGradient, Rect, Stop, Text as SvgText, TextPath } from 'react-native-svg';
import { MAP_POINTS } from '@/lib/matrixMap';
import { SPHERES, FREE, type SphereId } from '@/lib/pair/spheres';
import { fonts } from '../ui';
import { useReducedMotion } from '../lux/motion';
import { dial } from './TodayDial';
import { c } from '../../theme/scheme';
import { useWhyRender } from '../../perf/PerformanceLogger';

const C = 200, RO = 146, RING = { inner: 162, outer: 196, text: 179 };
const FONT = fonts.bold;
const SIZE = { big: [14.5, 13.5], mid: [11.5, 11.5], sm: [9.2, 9.8], ctr: [22, 21] } as const;
const BLANK = { big: [22, 19], ctr: [28, 24] } as const;
const polar = (angle: number, r: number): [number, number] => {
  const t = angle * Math.PI / 180;
  return [C + r * Math.cos(t), C + r * Math.sin(t)];
};
const f = (n: number) => n.toFixed(1);
export const PAIR_POINTS = MAP_POINTS.map(point => {
  const [x, y] = polar(point.angle, point.radius * RO / 248);
  const kind = point.radius === 0 ? 'ctr' : point.size === 'small' ? 'sm' : point.size;
  return { symbol: point.symbol, x, y, kind } as const;
});
const VALUES = { x: 160, y: 246, w: 80, h: 22 };

function sectorPath(i: number) {
  const a0 = -105 + i * 30, a1 = a0 + 30;
  const [x0, y0] = polar(a0, RING.outer), [x1, y1] = polar(a1, RING.outer), [x2, y2] = polar(a1, RING.inner), [x3, y3] = polar(a0, RING.inner);
  return `M${f(x0)} ${f(y0)}A${RING.outer} ${RING.outer} 0 0 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${RING.inner} ${RING.inner} 0 0 0 ${f(x3)} ${f(y3)}Z`;
}
function labelPath(i: number) {
  const a0 = -105 + i * 30, a1 = a0 + 30, mid = ((a0 + 15) % 360 + 360) % 360, bottom = mid > 0 && mid < 180;
  const [x0, y0] = polar(bottom ? a1 - 1 : a0 + 1, RING.text), [x1, y1] = polar(bottom ? a0 + 1 : a1 - 1, RING.text);
  return `M${f(x0)} ${f(y0)}A${RING.text} ${RING.text} 0 0 ${bottom ? 0 : 1} ${f(x1)} ${f(y1)}`;
}

interface BaseProps { values: Record<string, number | string>; labels: string[]; centre: string; valuesLabel: string; blank?: boolean }

const PairBase = memo(function PairBase({ values, labels, centre, valuesLabel, blank = false }: BaseProps) {
  const ring = (keys: string[]) => keys.map(key => {
    const point = PAIR_POINTS.find(item => item.symbol === key)!;
    return `${f(point.x)},${f(point.y)}`;
  }).join(' ');
  const line = (a: string, b: string) => {
    const p = PAIR_POINTS.find(item => item.symbol === a)!, q = PAIR_POINTS.find(item => item.symbol === b)!;
    return <Line key={a + b} x1={f(p.x)} y1={f(p.y)} x2={f(q.x)} y2={f(q.y)} stroke={dial.cream} strokeOpacity={0.12} strokeWidth={0.9} />;
  };
  return <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 400 400">
    <Defs>
      <RadialGradient id="pairDisc" cx="50%" cy="42%" r="62%">
        <Stop offset="0" stopColor={c("#1d625c")} /><Stop offset="0.62" stopColor={c("#0b3a3c")} /><Stop offset="1" stopColor={c("#04212a")} />
      </RadialGradient>
      {labels.map((_, i) => <Path key={i} id={`pairLabel${i}`} d={labelPath(i)} fill="none" />)}
    </Defs>
    <Circle cx={C} cy={C} r={198} fill="url(#pairDisc)" />
    {labels.map((label, i) => <G key={i}>
      <Path d={sectorPath(i)} fill={dial.cream} fillOpacity={0.04} stroke={dial.cream} strokeOpacity={0.14} strokeWidth={1} />
      {!blank && <SvgText fontFamily={FONT} fontSize={10.5} letterSpacing={1.1} textAnchor="middle"
        fill={(FREE as SphereId[]).includes(SPHERES[i].id) ? dial.mint : dial.text} fillOpacity={(FREE as SphereId[]).includes(SPHERES[i].id) ? 1 : 0.62}>
        <TextPath href={`#pairLabel${i}`} startOffset="50%">{label.toUpperCase()}</TextPath>
      </SvgText>}
    </G>)}
    <Circle cx={C} cy={C} r={84} fill="none" stroke={dial.cream} strokeOpacity={0.14} strokeDasharray="2 5" />
    <Polygon points={ring(['A', 'B', 'C', 'D'])} fill="none" stroke={dial.gold} strokeOpacity={0.3} strokeWidth={1} />
    <Polygon points={ring(['F', 'G', 'H', 'I'])} fill="none" stroke={dial.gold} strokeOpacity={0.3} strokeWidth={1} />
    {[line('A', 'C'), line('B', 'D'), line('F', 'H'), line('G', 'I')]}
    {PAIR_POINTS.map(point => {
      const [r, font] = SIZE[point.kind], centreDot = point.kind === 'ctr';
      if (blank) {
        const big = point.kind === 'big' || centreDot ? BLANK[point.kind] : null;
        if (!big) return <Circle key={point.symbol} cx={point.x} cy={point.y} r={r * 0.7} fill={c("#123f41")} stroke={dial.cream} strokeOpacity={0.25} strokeWidth={1} />;
        const [radius, size] = big, text = String(values[point.symbol]), small = size * 0.7;
        // Manrope Bold: a digit is about 0.6 em, "+?" about 1.12 em — split there so the pair stays centred.
        const split = point.x + (text.length * 0.6 * size - 1.12 * small) / 2, y = point.y + size * 0.35;
        return <G key={point.symbol}>
          <Circle cx={point.x} cy={point.y} r={radius} fill={c("#123f41")} stroke={dial.cream} strokeOpacity={0.5} strokeWidth={1} />
          <SvgText x={split} y={y} textAnchor="end" fontFamily={FONT} fontSize={size} fill={dial.text}>{text}</SvgText>
          <SvgText x={split} y={y} textAnchor="start" fontFamily={FONT} fontSize={small} fill={dial.text} fillOpacity={0.7}>+?</SvgText>
        </G>;
      }
      return <G key={point.symbol}>
        <Circle cx={point.x} cy={point.y} r={r} fill={dial.dot} stroke={dial.cream}
          strokeOpacity={point.kind === 'big' || centreDot ? 0.66 : 0.42} strokeWidth={point.kind === 'big' ? 1.2 : 1} />
        <SvgText x={point.x} y={point.y + font * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={font}
          fill={dial.text} fillOpacity={point.kind === 'sm' ? 0.88 : 1}>{String(values[point.symbol] ?? '')}</SvgText>
      </G>;
    })}
    {!blank && <>
      <SvgText x={C} y={232} textAnchor="middle" fontFamily={FONT} fontSize={7.5} letterSpacing={1.4} fill={dial.text} fillOpacity={0.6}>{centre.toUpperCase()}</SvgText>
      <Rect x={VALUES.x} y={VALUES.y} width={VALUES.w} height={VALUES.h} rx={11} fill={dial.chip} stroke={dial.cream} strokeOpacity={0.3} />
      <SvgText x={C} y={VALUES.y + 11 + 8.5 * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={8.5} fill={dial.text} fillOpacity={0.85}>{`${valuesLabel} · ${values.spiritual}`}</SvgText>
    </>}
  </Svg>;
});

const PairOverlay = memo(function PairOverlay({ index, values, label, valuesLabel }: {
  index: number; values: Record<string, number>; label: string; valuesLabel: string;
}) {
  const sphere = SPHERES[index];
  const keys = (sphere.cards ?? []).map(([key]) => key as string);
  const lit = PAIR_POINTS.filter(point => keys.includes(point.symbol));
  return <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 400 400" style={StyleSheet.absoluteFill}>
    <Defs>
      <RadialGradient id="pairHalo">
        <Stop offset="0" stopColor={c("#5fd3c9")} stopOpacity={0.8} /><Stop offset="0.55" stopColor={c("#5fd3c9")} stopOpacity={0.22} />
        <Stop offset="1" stopColor={c("#5fd3c9")} stopOpacity={0} />
      </RadialGradient>
      <Path id="pairActive" d={labelPath(index)} fill="none" />
    </Defs>
    <Path d={sectorPath(index)} fill={dial.gold} />
    <SvgText fontFamily={FONT} fontSize={10.5} letterSpacing={1.1} textAnchor="middle" fill={dial.night}>
      <TextPath href="#pairActive" startOffset="50%">{label.toUpperCase()}</TextPath>
    </SvgText>
    {lit.length > 1 && <Polyline points={keys.flatMap(key => lit.filter(point => point.symbol === key)).map(point => `${f(point.x)},${f(point.y)}`).join(' ')}
      fill="none" stroke={c("#7fe3d7")} strokeWidth={2.4} strokeOpacity={0.9} strokeLinejoin="round" />}
    {lit.map(point => {
      const [r, font] = SIZE[point.kind];
      return <G key={point.symbol}>
        <Circle cx={point.x} cy={point.y} r={r * 2.3} fill="url(#pairHalo)" />
        <Circle cx={point.x} cy={point.y} r={r + 1} fill={dial.teal} stroke={dial.mint} strokeWidth={1.6} />
        <SvgText x={point.x} y={point.y + font * 0.35} textAnchor="middle" fontFamily={FONT}
          fontSize={font} fill={c("#ffffff")}>{String(values[point.symbol])}</SvgText>
      </G>;
    })}
    {keys.includes('spiritual') && <G>
      <Rect x={VALUES.x} y={VALUES.y} width={VALUES.w} height={VALUES.h} rx={11} fill={dial.teal} stroke={dial.mint} />
      <SvgText x={C} y={VALUES.y + 11 + 8.5 * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={8.5} fill={c("#ffffff")}>{`${valuesLabel} · ${values.spiritual}`}</SvgText>
    </G>}
  </Svg>;
});

export function PairDial({ values, labels, centre, valuesLabel, index, onSphere, onPoint, accessibilityLabel }: {
  values: Record<string, number>; labels: string[]; centre: string; valuesLabel: string; index: number;
  onSphere: (index: number) => void; onPoint: (symbol: string) => void; accessibilityLabel: string;
}) {
  useWhyRender('PairDial', { values, labels, centre, valuesLabel, index, onSphere, onPoint, accessibilityLabel });
  const reduced = useReducedMotion();
  const [size, setSize] = useState(0);
  const [fade] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) return;
    fade.setValue(0.2);
    const animation = Animated.timing(fade, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [index, reduced, fade]);
  const press = (event: GestureResponderEvent) => {
    if (!size) return;
    const k = 400 / size, x = event.nativeEvent.locationX * k, y = event.nativeEvent.locationY * k;
    const r = Math.hypot(x - C, y - C);
    if (r >= RING.inner - 4 && r <= RING.outer + 4) {
      const a = (Math.atan2(y - C, x - C) * 180 / Math.PI + 105 + 360) % 360;
      onSphere(Math.floor(a / 30) % 12);
      return;
    }
    if (x >= VALUES.x && x <= VALUES.x + VALUES.w && y >= VALUES.y && y <= VALUES.y + VALUES.h) { onPoint('spiritual'); return; }
    let best: { symbol: string; d: number } | null = null;
    for (const point of PAIR_POINTS) {
      const d = Math.hypot(point.x - x, point.y - y);
      if (d < Math.max(SIZE[point.kind][0] + 5, 14) && (!best || d < best.d)) best = { symbol: point.symbol, d };
    }
    if (best) onPoint(best.symbol);
  };
  return <Pressable testID="pair-dial" accessibilityRole="image" accessibilityLabel={accessibilityLabel} onPress={press}
    onLayout={event => setSize(event.nativeEvent.layout.width)} style={s.box}>
    <PairBase values={values} labels={labels} centre={centre} valuesLabel={valuesLabel} />
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: fade }]}>
      <PairOverlay index={index} values={values} label={labels[index]} valuesLabel={valuesLabel} />
    </Animated.View>
  </Pressable>;
}

export function BlankPairDial({ mine, labels }: { mine: Record<string, number>; labels: string[] }) {
  return <Pressable accessible={false} disabled style={s.box}>
    <PairBase values={mine} labels={labels} centre="" valuesLabel="" blank />
  </Pressable>;
}

const s = StyleSheet.create({ box: { width: '100%', aspectRatio: 1 } });
