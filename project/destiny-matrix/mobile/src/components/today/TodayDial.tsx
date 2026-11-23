import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, PixelRatio, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, Polygon, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';
import { MAP_POINTS } from '@/lib/matrixMap';
import type { Day } from '@/lib/today/model';
import { yearFraction } from '../../daily/todayModel';
import { fonts } from '../ui';
import { useReducedMotion } from '../lux/motion';
import {
  C, DOT, MONTH, RO, W, WEEK, YEAR, arc, dialRadius, f1, kindOf, monthAngle, polar, poly, sector, weekAngle, yearAngle,
} from './dialGeometry';
import { c, themed, tokens } from '../../theme/scheme';
import { useWhyRender } from '../../perf/PerformanceLogger';

export const dial = tokens({
  cream: '#fff3d7', gold: '#efd39a', goldDeep: '#d7b25e', teal: '#17a297', mint: '#9ff0e8', night: '#082f32',
  dot: '#0f4446', chip: '#0a3436', text: '#f3ecd9',
});
const FONT = fonts.bold;
const POINTS = MAP_POINTS.map(point => {
  const r = dialRadius(point), [x, y] = polar(point.angle, r);
  return { symbol: point.symbol, angle: point.angle, r, x, y, kind: kindOf(point) };
});
const PERIOD_STARTS = [0, 4, 8, 12];

export interface DialYear { n: number; periods: readonly number[] }
interface BaseProps {
  points: Record<string, number>; week: Day[]; weekdays: string[]; month: number; year: DialYear;
  period: number; today: Date;
}

const DialBase = memo(function DialBase({ week, weekdays, month, year, period, today }: Omit<BaseProps, 'points'>) {
  const y = today.getFullYear(), days = new Date(y, today.getMonth() + 1, 0).getDate(), td = today.getDate();
  const fractions = PERIOD_STARTS.map(m => m === 12 ? 1 : yearFraction(new Date(y, m, 1, 12)));
  return <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 400 400">
    <Defs>
      <RadialGradient id="dialDisc" cx="50%" cy="42%" r="60%">
        <Stop offset="0" stopColor={c("#1d625c")} /><Stop offset="0.62" stopColor={c("#0b3a3c")} /><Stop offset="1" stopColor={c("#04212a")} />
      </RadialGradient>
    </Defs>
    <Circle cx={C} cy={C} r={199.5} fill="url(#dialDisc)" />
    <Circle cx={C} cy={C} r={197.5} fill="none" stroke={dial.goldDeep} strokeOpacity={0.45} strokeWidth={1} />
    {[0, 1, 2].map(i => <Path key={i} d={arc(YEAR.radius, yearAngle(fractions[i]) + 1.8, yearAngle(fractions[i + 1]) - 1.8)}
      fill="none" stroke={dial.cream} strokeOpacity={i < period ? 0.36 : i === period ? 0.8 : 0.2} strokeWidth={2.4} strokeLinecap="round" />)}
    {[0, 1, 2].map(i => {
      const [x, cy] = polar(yearAngle((fractions[i] + fractions[i + 1]) / 2), YEAR.radius);
      return <G key={i}>
        <Circle cx={x} cy={cy} r={9.8} fill={dial.chip} stroke={dial.cream} strokeOpacity={i === period ? 0.95 : 0.5} strokeWidth={i === period ? 1.4 : 1} />
        <SvgText x={x} y={cy + 10.4 * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={10.4} fill={dial.text}>{String(year.periods[i])}</SvgText>
      </G>;
    })}
    {Array.from({ length: days }, (_, i) => {
      const day = i + 1, a = monthAngle(day, days), isToday = day === td;
      const [x1, y1] = polar(a, isToday ? MONTH.inner - 0.5 : MONTH.inner + 1.5), [x2, y2] = polar(a, isToday ? MONTH.outer + 1 : MONTH.outer - 1.5);
      return <Line key={day} x1={f1(x1)} y1={f1(y1)} x2={f1(x2)} y2={f1(y2)} strokeLinecap="round"
        stroke={isToday ? dial.gold : dial.cream} strokeOpacity={isToday ? 1 : day < td ? 0.5 : 0.2} strokeWidth={isToday ? 2.4 : 1.2} />;
    })}
    {week.map((_, i) => <Path key={i} d={sector(WEEK.inner, WEEK.outer, weekAngle(i) - W / 2 + 1, weekAngle(i) + W / 2 - 1)}
      fill={dial.cream} fillOpacity={0.06} />)}
    {week.map((day, i) => {
      const [x, cy] = polar(weekAngle(i), WEEK.mid);
      return <G key={i}>
        <SvgText x={x - 7.5} y={cy + 6.4 * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={6.4} letterSpacing={0.4} fill={dial.text} fillOpacity={0.45}>{weekdays[i]}</SvgText>
        <SvgText x={x + 6} y={cy + 11.5 * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={11.5} fill={dial.text} fillOpacity={0.85}>{String(day.n)}</SvgText>
      </G>;
    })}
    <Circle cx={C} cy={C - WEEK.inner + 3.4} r={1.7} fill={dial.mint} />
    <Polygon points={poly([180, 225, -90, -45, 0, 45, 90, 135], RO)} fill="none" stroke={dial.gold} strokeOpacity={0.32} strokeWidth={1} />
    <Polygon points={poly([-90, 0, 90, 180], RO * 142 / 248)} fill="none" stroke={dial.gold} strokeOpacity={0.16} strokeWidth={0.9} />
    <Polygon points={poly([-45, 45, 135, 225], RO * 142 / 248)} fill="none" stroke={dial.gold} strokeOpacity={0.16} strokeWidth={0.9} />
    {[180, 225, -90, -45].map(a => {
      const [x1, y1] = polar(a, RO), [x2, y2] = polar(a + 180, RO);
      return <Line key={a} x1={f1(x1)} y1={f1(y1)} x2={f1(x2)} y2={f1(y2)} stroke={dial.cream} strokeOpacity={0.09} strokeWidth={0.8} />;
    })}
    <Circle cx={C} cy={C - MONTH.chip} r={8.6} fill={dial.chip} stroke={dial.cream} strokeOpacity={0.55} />
    <SvgText x={C} y={C - MONTH.chip + 9.6 * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={9.6} fill={dial.text}>{String(month)}</SvgText>
    <Circle cx={C} cy={C - YEAR.radius} r={10.6} fill={dial.chip} stroke={dial.cream} strokeOpacity={0.55} />
    <SvgText x={C} y={C - YEAR.radius + 11 * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={11} fill={dial.text}>{String(year.n)}</SvgText>
  </Svg>;
});

// Points sit above the hand, so the hand passes under every circle on its ray.
const DialPoints = memo(function DialPoints({ points }: { points: Record<string, number> }) {
  return <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 400 400" style={StyleSheet.absoluteFill}>
    {POINTS.map(point => {
      const size = DOT[point.kind], centre = point.kind === 'ctr';
      return <G key={point.symbol}>
        <Circle cx={point.x} cy={point.y} r={size.r} fill={centre ? dial.cream : dial.dot}
          stroke={centre ? dial.cream : dial.cream} strokeOpacity={centre ? 1 : point.kind === 'big' ? 0.66 : 0.42} strokeWidth={point.kind === 'big' ? 1.2 : 1} />
        <SvgText x={point.x} y={point.y + size.font * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={size.font}
          fill={centre ? dial.night : dial.text} fillOpacity={point.kind === 'sm' ? 0.88 : 1}>{String(points[point.symbol] ?? '')}</SvgText>
      </G>;
    })}
  </Svg>;
});

interface OverlayProps {
  points: Record<string, number>; selected: number; day: Day; label: string; lit: string[]; tomorrow: string[] | null;
  monthHot: boolean; yearHot: boolean; tick: number | null; days: number; month: number; year: number; date: Date;
}

const DialOverlay = memo(function DialOverlay({ points, selected, day, label, lit, tomorrow, monthHot, yearHot, tick, days, month, year, date }: OverlayProps) {
  const [wx, wy] = polar(weekAngle(selected), WEEK.mid);
  const warm = !lit.length;
  const chip = (cy: number, r: number, font: number, value: number, hot: boolean) => (hot || warm) && <G>
    {hot && <Circle cx={C} cy={cy} r={r + 9} fill="url(#dialHalo)" />}
    <Circle cx={C} cy={cy} r={r} fill={hot ? dial.teal : dial.cream} stroke={hot ? dial.mint : dial.cream} strokeWidth={1.2} />
    <SvgText x={C} y={cy + font * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={font} fill={hot ? c('#ffffff') : dial.night}>{String(value)}</SvgText>
  </G>;
  const [mx, my] = polar(yearAngle(yearFraction(date)), YEAR.radius);
  const markAngle = yearAngle(yearFraction(date)) + 90;
  return <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 400 400" style={StyleSheet.absoluteFill}>
    <Defs>
      <RadialGradient id="dialHalo">
        <Stop offset="0" stopColor={c("#5fd3c9")} stopOpacity={0.85} /><Stop offset="0.55" stopColor={c("#5fd3c9")} stopOpacity={0.26} />
        <Stop offset="1" stopColor={c("#5fd3c9")} stopOpacity={0} />
      </RadialGradient>
    </Defs>
    <Path d={sector(WEEK.inner, WEEK.outer, weekAngle(selected) - W / 2 + 1, weekAngle(selected) + W / 2 - 1)} fill={dial.gold} />
    {tomorrow && <Evening tomorrow={tomorrow} lit={lit} />}
    <SvgText x={wx - 7.5} y={wy + 6.4 * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={6.4} letterSpacing={0.4} fill={dial.night} fillOpacity={0.7}>{label}</SvgText>
    <SvgText x={wx + 6} y={wy + 11.5 * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={11.5} fill={dial.night}>{String(day.n)}</SvgText>
    {tick !== null && (() => {
      const a = monthAngle(tick, days), [x1, y1] = polar(a, MONTH.inner - 0.5), [x2, y2] = polar(a, MONTH.outer + 1);
      return <Line x1={f1(x1)} y1={f1(y1)} x2={f1(x2)} y2={f1(y2)} stroke={dial.cream} strokeWidth={2.2} strokeLinecap="round" />;
    })()}
    <G transform={`rotate(${f1(markAngle)} ${f1(mx)} ${f1(my)})`}>
      <Path d={`M${f1(mx)} ${f1(my - 4)} l-3.8 -7 h7.6 z`} fill={dial.gold} />
    </G>
    <Circle cx={mx} cy={my} r={2.4} fill={dial.gold} />
    {chip(C - MONTH.chip, 8.6, 9.6, month, monthHot)}
    {chip(C - YEAR.radius, 10.6, 11, year, yearHot)}
    {POINTS.filter(point => lit.includes(point.symbol)).map(point => {
      const size = DOT[point.kind], r = size.r + 1.5;
      return <G key={point.symbol}>
        <Circle cx={point.x} cy={point.y} r={r + 13} fill="url(#dialHalo)" />
        <Circle cx={point.x} cy={point.y} r={r} fill={dial.teal} stroke={dial.mint} strokeWidth={1.5} />
        <SvgText x={point.x} y={point.y + size.font * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={size.font} fill={c("#ffffff")}>{String(points[point.symbol])}</SvgText>
      </G>;
    })}
  </Svg>;
});

// Evening: tomorrow's week sector, its points and a dashed hand to the first of them.
function Evening({ tomorrow, lit }: { tomorrow: string[]; lit: string[] }) {
  const ahead = POINTS.filter(point => tomorrow.includes(point.symbol) && !lit.includes(point.symbol));
  const target = POINTS.find(point => point.symbol !== 'E' && tomorrow.includes(point.symbol));
  const dash = { stroke: dial.mint, strokeDasharray: '3 3', strokeLinecap: 'round' as const };
  return <G testID="dial-evening">
    <Path d={sector(WEEK.inner, WEEK.outer, weekAngle(1) - W / 2 + 1, weekAngle(1) + W / 2 - 1)} fill={dial.mint} fillOpacity={0.16}
      stroke={dial.mint} strokeWidth={0.9} strokeDasharray="2.4 2.2" />
    {ahead.map(point => <Circle key={point.symbol} cx={point.x} cy={point.y} r={DOT[point.kind].r + 4} fill="none" strokeWidth={1.4} {...dash} />)}
    {target && (() => {
      const [x1, y1] = polar(target.angle, DOT.ctr.r + 3), [x2, y2] = polar(target.angle, target.r - DOT[target.kind].r - 7);
      return <Line x1={f1(x1)} y1={f1(y1)} x2={f1(x2)} y2={f1(y2)} strokeWidth={1.1} strokeOpacity={0.6} {...dash} />;
    })()}
  </G>;
}

const HAND_MAX = 130;
const shortest = (from: number, to: number) => from + ((((to - from) % 360) + 540) % 360 - 180);

export interface TodayDialProps extends BaseProps {
  selected: number; lit: string[]; accessibilityLabel: string; evening?: boolean;
  onSelectDay: (index: number) => void; onPoint: (symbol: string) => void; onRing?: (ring: 'month' | 'year') => void;
}

export function TodayDial({ selected, lit, onSelectDay, onPoint, onRing, accessibilityLabel, evening = false, ...base }: TodayDialProps) {
  useWhyRender('TodayDial', { selected, lit, onSelectDay, onPoint, onRing, accessibilityLabel, evening, ...base });
  const reduced = useReducedMotion();
  const [size, setSize] = useState(0);
  const day = base.week[selected];
  const target = POINTS.find(point => point.symbol !== 'E' && lit.includes(point.symbol));
  const handLength = (point: typeof target) => point ? (point.r - DOT[point.kind].r - 3) / HAND_MAX : 0;
  const [angle] = useState(() => new Animated.Value(target?.angle ?? -90));
  const [length] = useState(() => new Animated.Value(handLength(target)));
  const [shown] = useState(() => new Animated.Value(target ? 1 : 0));
  const [fade] = useState(() => new Animated.Value(1));
  const current = useRef(target?.angle ?? -90);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const to = target ? shortest(current.current, target.angle) : current.current;
    current.current = to;
    const config = { duration: reduced ? 0 : 620, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false };
    fade.setValue(reduced ? 1 : 0.15);
    const animation = Animated.parallel([
      Animated.timing(angle, { ...config, toValue: to }),
      Animated.timing(length, { ...config, toValue: handLength(target) }),
      Animated.timing(shown, { ...config, toValue: target ? 1 : 0 }),
      Animated.timing(fade, { ...config, duration: reduced ? 0 : 380, toValue: 1 }),
    ]);
    animation.start();
    return () => animation.stop();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, reduced, angle, length, shown, fade]);
  const today = base.today;
  const sameYear = day.date.getFullYear() === today.getFullYear();
  const sameMonth = sameYear && day.date.getMonth() === today.getMonth();
  const days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const press = (event: GestureResponderEvent) => {
    if (!size) return;
    const k = 400 / size, x = event.nativeEvent.locationX * k, y = event.nativeEvent.locationY * k;
    let best: { symbol: string; d: number } | null = null;
    for (const point of POINTS) {
      const d = Math.hypot(point.x - x, point.y - y);
      if (d < Math.max(DOT[point.kind].r + 5, 13) && (!best || d < best.d)) best = { symbol: point.symbol, d };
    }
    if (best) { onPoint(best.symbol); return; }
    const r = Math.hypot(x - C, y - C);
    if (r >= WEEK.inner - 4 && r <= WEEK.outer + 4) {
      const a = (Math.atan2(y - C, x - C) * 180 / Math.PI + 90 + 360) % 360;
      onSelectDay(Math.round(a / W) % 7);
      return;
    }
    // the site's hit bands: the year ring 175–197, the month ring 160–170
    if (Math.abs(r - YEAR.radius) <= 11) onRing?.('year');
    else if (r >= MONTH.inner - 1 && r <= MONTH.outer + 1) onRing?.('month');
  };
  const scale = size / 400;
  // each layer is a bitmap of the dial's size, 1300 px a side on a 1440p phone: drawn at up to 720 px and scaled up
  // they look the same and keep the tabs inside the GPU cache (MatrixMap has the same note)
  const sharp = size > 0 ? Math.min(1, 720 / (size * PixelRatio.get())) : 1;
  const layer = sharp < 1 ? { position: 'absolute' as const, left: 0, top: 0, width: size * sharp, height: size * sharp,
    transform: [{ scale: 1 / sharp }], transformOrigin: 'top left' } : StyleSheet.absoluteFill;
  return <Pressable testID="today-dial" accessibilityRole="image" accessibilityLabel={accessibilityLabel}
    onPress={press} onLayout={event => setSize(event.nativeEvent.layout.width)} style={s.box}>
    {/* drawn once its size is known: the first frame drew all three layers at full size, 1380 px and 7 MB each */}
    {size > 0 && <View pointerEvents="none" style={layer}>
      <DialBase week={base.week} weekdays={base.weekdays} month={base.month} year={base.year} period={base.period} today={today} />
    </View>}
    {size > 0 && <Animated.View pointerEvents="none" style={[s.hand, {
      left: size / 2, top: size / 2 - 1.5, width: HAND_MAX * scale, opacity: shown,
      transform: [{ rotate: angle.interpolate({ inputRange: [-3600, 3600], outputRange: ['-3600deg', '3600deg'] }) }, { scaleX: length }],
    }]} />}
    {size > 0 && <View pointerEvents="none" style={layer}><DialPoints points={base.points} /></View>}
    {size > 0 && <Animated.View pointerEvents="none" style={[layer, { opacity: fade }]}>
      <DialOverlay points={base.points} selected={selected} day={day} label={base.weekdays[selected]} lit={lit}
        tomorrow={evening && selected === 0 && base.week[1] ? base.week[1].where : null}
        monthHot={sameMonth && day.n === base.month} yearHot={sameYear && day.n === base.year.n}
        tick={sameMonth && selected > 0 ? day.date.getDate() : null} days={days} month={base.month} year={base.year.n} date={day.date} />
    </Animated.View>}
  </Pressable>;
}

const s = themed(() => StyleSheet.create({
  box: { width: '100%', aspectRatio: 1 },
  hand: { position: 'absolute', height: 3, borderRadius: 2, backgroundColor: c('#7fe3d7'), transformOrigin: 'left center',
    boxShadow: c('0 0 6px #5fd3c9') },
}));
