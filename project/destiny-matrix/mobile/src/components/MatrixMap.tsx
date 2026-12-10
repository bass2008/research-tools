import { useContext, useEffect, useId, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, PixelRatio, View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, RadialGradient, Path, Polygon, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { forLocale as mapForLocale } from '@/lib/matrixMap';
import { CHAKRA_COLORS } from '@/lib/octagramColors';
import { D } from '@/lib/i18n';
import type { YearKey } from '@/lib/yearMatrix';
import { useApp } from '../state/AppState';
import { pointArticle } from '../native/personalReading';
import { AppLink } from './AppLink';
import { colors, fonts, styles } from './ui';
import { CENTER as C, INNER, OUTER, OUTLINE, YEAR_EDGES, YEAR_RADIUS, YEAR_THIRDS, hitRegion, linkPath, nodeSize, polygon, xy } from './matrixMapGeometry';
import { NavigationContext } from 'expo-router/react-navigation';
import { c, themed, tokens } from '../theme/scheme';
import { useWhyRender } from '../perf/PerformanceLogger';

const FONT = fonts.bold;
const color: Record<string, string> = tokens({ A: CHAKRA_COLORS[2], B: CHAKRA_COLORS[6], C: CHAKRA_COLORS[4], D: CHAKRA_COLORS[0],
  E: '#0e8f88', F: CHAKRA_COLORS[5], G: CHAKRA_COLORS[5], H: CHAKRA_COLORS[3], I: CHAKRA_COLORS[1] });
const frame = tokens({ ring: '#dbe4e9', side: '#8399a8', diag: '#b3c2cc', axis: '#cbd6dd', label: '#8395a3' });
const yearFrame = tokens({ ring: '#eadbb8', side: '#d8c290', diag: '#e2cfa2', axis: '#e2d0a6', label: '#9a7f45' });

export interface MatrixMapProps {
  points: Record<string, number>;
  highlight?: string[];
  year?: boolean;
  selectedPoint?: string;
  onSelectPoint?: (symbol: string) => void;
  showCaption?: boolean;
  miniature?: boolean;
  luxury?: boolean;
  variant?: 'personal' | 'pair';
  /** A point of one person's chart opens its «N аркан в позиции» article (Decision 46); a chart of two people
   *  drawn as a personal one (work compatibility) is not one person's chart and opens the arcanum. */
  pointArticles?: boolean;
  /** Existing model links, for the year chart; no recalculation or entitlement lookup here. */
  links?: { keys: readonly string[]; color: string }[];
}

export function MatrixMap({ points, highlight = [], year = false, variant = 'personal', pointArticles = true, links = [], selectedPoint, onSelectPoint, showCaption = true, miniature = false, luxury = false }: MatrixMapProps) {
  useWhyRender('MatrixMap', { points, highlight, year, variant, pointArticles, links, selectedPoint, onSelectPoint, showCaption, miniature, luxury });
  const { locale, t } = useApp();
  const map = mapForLocale(locale);
  const [localSelected, setSelected] = useState<string | null>(null);
  const selected = selectedPoint ?? localSelected;
  const [reducedMotion, setReducedMotion] = useState<boolean | null>(null);
  const [reveal] = useState(() => new Animated.Value(1));
  const [pulse] = useState(() => new Animated.Value(0));
  // whether it comes in with motion is decided once: a focus subscription re-rendered the whole chart on every
  // visit to the cabinet, and the tabs then drew it from scratch on the way back
  const navigation = useContext(NavigationContext);
  const [entering] = useState(() => (navigation?.isFocused() ?? true) && AppState.currentState === 'active');
  useEffect(() => {
    let live = true;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (live) setReducedMotion(value); }).catch(() => { /* quiet: motion stays on by default */ });
    return () => { live = false; listener.remove(); };
  }, []);
  // The chart comes in once. A chart already drawn (a tab the pager mounted ahead, a focus coming back) never
  // fades out again: on every visit to «Матрица» it vanished and grew back 320 ms after the turn.
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current || reducedMotion === null) return;
    shown.current = true;
    if (reducedMotion || miniature || (luxury && !entering)) { reveal.setValue(1); return; }
    reveal.setValue(0);
    const animation = Animated.timing(reveal, { toValue: 1, duration: luxury ? 700 : 420, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => { animation.stop(); reveal.setValue(1); };
  }, [reducedMotion, reveal, luxury, entering, miniature]);
  useEffect(() => {
    if (reducedMotion !== false || !selected || !luxury) { pulse.setValue(0); return; }
    pulse.setValue(0);
    const animation = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1400,
      easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }), { iterations: 3 });
    animation.start();
    return () => animation.stop();
  }, [selected, reducedMotion, pulse, luxury]);
  // until measured the chart is drawn at 350 and hidden: a miniature a third of that wide showed one oversized frame
  const [measured, setWidth] = useState<number | null>(null);
  const width = measured ?? 350;
  // The library draws the chart as one bitmap of the view's size: 1100 px a side, 5 MB, on a 1440p phone. With every
  // chart, dial and card the tabs passed the GPU cache and each frame of a swipe uploaded them again (150 ms frames).
  // Drawn at up to 720 px and scaled up, it looks the same at 3.5× and takes half the memory.
  const sharpness = Math.min(1, 720 / Math.max(1, width * PixelRatio.get()));
  const gradientId = useId().replace(/\W/g, '');
  const guide = Object.keys(points).length === 0;
  const palette = year ? yearFrame : luxury
    ? { ring: c('#d5bd83'), side: c('#aa8c4f'), diag: c('#bba471'), axis: c('#cdbd97'), label: c('#938365') } : frame;
  const places = year ? [
    ...map.MAP_POINTS.filter(point => point.radius === OUTER || point.radius === 0),
    ...Object.entries(YEAR_THIRDS).map(([symbol, angle]) => ({ key: symbol, symbol, label: '', angle, radius: YEAR_RADIUS, size: 'mid' as const })),
  ] : map.MAP_POINTS;
  const nodes = places.flatMap(point => {
    const value = guide ? point.symbol : points[point.symbol] ?? points[point.key];
    const label = year ? D.yearLinks.points[locale][point.symbol as YearKey]?.[0] ?? point.label : point.label;
    return value ? [{ ...point, label, value }] : [];
  });
  const positions = new Map(nodes.map(point => [point.symbol, xy(point.angle, point.radius)]));
  const owners = new Map(links.flatMap(link => link.keys.map(key => [key, link.color] as const)));
  const active = nodes.find(point => point.symbol === selected);
  const marked = (key: string, symbol: string) => highlight.includes(key) || highlight.includes(symbol);
  const showAges = !year && !guide && variant === 'personal';
  const showAxesLabels = !year && !guide && variant === 'personal';
  const summary = ['A', 'B', 'C', 'D', 'E'].map(symbol => points[symbol] ?? points[map.MAP_POINTS.find(point => point.symbol === symbol)!.key]).filter(Boolean).join(' · ');

  const ring = active && luxury && !miniature ? (() => {
    const [x, y] = xy(active.angle, active.radius), k = width / 620, d = (nodeSize(active, guide).radius + 10) * 2 * k;
    return { left: x * k - d / 2, top: y * k - d / 2, width: d, height: d, borderRadius: d / 2 };
  })() : null;
  return <View style={chart.wrap} onLayout={event => { if (event.nativeEvent.layout.width > 0) setWidth(event.nativeEvent.layout.width); }}>
    <Animated.View style={{ opacity: reveal, transform: [{ scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }}>
    <View style={{ width: '100%', aspectRatio: 1, opacity: measured === null ? 0 : 1 }}>
    <Svg testID="matrix-chart" viewBox="0 0 620 620" width={width * sharpness} height={width * sharpness}
      style={sharpness < 1 ? { transform: [{ scale: 1 / sharpness }], transformOrigin: 'top left' } : undefined}
      accessibilityLabel={year ? t('Матрица года', 'Year matrix') : t('Схема матрицы', 'Matrix chart')}>
      {year && <>
        <Defs><LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor={c("#fffaf0")} /><Stop offset="100%" stopColor={c("#f6ecd4")} />
        </LinearGradient></Defs>
        <Rect x={0} y={0} width={620} height={620} rx={24} fill={`url(#${gradientId})`} />
      </>}
      {luxury && <Defs>
        {nodes.map(point => <RadialGradient key={point.symbol} id={`${gradientId}-${point.symbol}`} cx="32%" cy="22%" r="85%">
          <Stop offset="0" stopColor={c("#ffffff")} stopOpacity={0.6} />
          <Stop offset="0.36" stopColor={c("#ffffff")} stopOpacity={0.04} />
          <Stop offset="0.72" stopColor={c("#000d26")} stopOpacity={0.04} />
          <Stop offset="1" stopColor={c("#001322")} stopOpacity={0.4} />
        </RadialGradient>)}
        <RadialGradient id={`${gradientId}-glow`}>
          <Stop offset="0" stopColor={c("#e0bd69")} stopOpacity={0.4} />
          <Stop offset="1" stopColor={c("#e0bd69")} stopOpacity={0} />
        </RadialGradient>
      </Defs>}
      <G accessible={false}>
        <Circle cx={C} cy={C} r={OUTER + (year ? 30 : 38)} fill="none" stroke={palette.ring} />
        <Circle cx={C} cy={C} r={OUTER + (year ? 18 : 22)} fill="none" stroke={palette.ring} />
        {showAges && Array.from({ length: 80 }, (_, index) => {
          const angle = 180 + index * 4.5, [x1, y1] = xy(angle, OUTER + 22), [x2, y2] = xy(angle, OUTER + (index % 5 ? 27 : 31));
          const [tx, ty] = xy(angle, OUTER + 44);
          return <G key={index}>
            <Line testID={`matrix-age-tick-${index}`} {...{ x1, y1, x2, y2 }} stroke={c("#b9c6ce")} strokeWidth={index % 5 ? 0.8 : 1.4} />
            {index > 0 && index % 10 === 0 && <SvgText x={tx} y={ty + 5} textAnchor="middle" fontFamily={FONT} fontSize={16} fill={palette.label}>{index}</SvgText>}
          </G>;
        })}
        <Polygon testID="matrix-outline" points={polygon(OUTLINE, OUTER)} fill="none" stroke={palette.side} strokeWidth={1.8} />
        <Polygon testID="matrix-cardinal-frame" points={polygon([-90, 0, 90, 180], year ? OUTER : INNER)} fill="none" stroke={palette.diag} strokeWidth={1.2} />
        <Polygon testID="matrix-diagonal-frame" points={polygon([-45, 45, 135, 225], year ? OUTER : INNER)} fill="none" stroke={palette.diag} strokeWidth={1.2} />
        {[180, 225, -90, -45].map(angle => {
          const [x1, y1] = xy(angle, OUTER), [x2, y2] = xy(angle + 180, OUTER);
          return <Line key={angle} {...{ x1, y1, x2, y2 }} stroke={palette.axis} strokeWidth={1}
            strokeDasharray={year ? '2 6' : undefined} />;
        })}
        {showAxesLabels && [[C, C - INNER + 30, D.octagram.sky[locale]], [C, C + INNER - 30, D.octagram.sky[locale]],
          [C - INNER + 4, C - 30, D.octagram.earth[locale]], [C + INNER - 4, C - 30, D.octagram.earth[locale]]].map(([x, y, label], index) =>
          <SvgText key={index} x={x} y={Number(y) + 5} textAnchor="middle" fontFamily={FONT} fontSize={16} letterSpacing={1} fill={palette.label}>{String(label).toUpperCase()}</SvgText>)}
        {year && <>
          <Circle testID="matrix-year-wheel" cx={C} cy={C} r={YEAR_RADIUS} fill="none" stroke={c("#c9a95c")} strokeWidth={1.2} strokeDasharray="3 5" />
          {YEAR_EDGES.map(angle => {
            const [x1, y1] = xy(angle, YEAR_RADIUS - 9), [x2, y2] = xy(angle, YEAR_RADIUS + 9);
            return <Line key={angle} {...{ x1, y1, x2, y2 }} stroke={c("#c9a95c")} strokeWidth={1.6} />;
          })}
          {Object.values(YEAR_THIRDS).map((angle, index) => {
            const side = Math.cos(angle * Math.PI / 180), [x, y] = xy(angle, YEAR_RADIUS + (Math.abs(side) > 0.3 ? 26 : 44));
            return <SvgText key={angle} x={x} y={y + (Math.abs(side) > 0.3 ? -14 : 12)}
              textAnchor={side > 0.3 ? 'start' : side < -0.3 ? 'end' : 'middle'} fontFamily={FONT} fontSize={22} fill={palette.label}>{D.yearLinks.wheel[locale][index]}</SvgText>;
          })}
        </>}
        {links.map((link, index) => <Path key={index} testID={`matrix-link-${index}`} d={linkPath(link.keys, positions)} stroke={link.color}
          fill="none" strokeWidth={6.5} strokeLinecap="round" strokeLinejoin="round" opacity={selected && !link.keys.includes(selected) ? 0.2 : 1} />)}
      </G>
      {nodes.map(point => {
        const [x, y] = xy(point.angle, point.radius), focused = marked(point.key, point.symbol) || selected === point.symbol;
        const size = nodeSize(point, guide), linkColor = owners.get(point.symbol);
        const fill = guide ? focused ? colors.teal : c('#ced9e0') : year ? linkColor ? c('#ffffff') : point.size === 'big' ? c('#fff4dc') : c('#fffaf0') : color[point.symbol] ?? c('#7d92a1');
        const ink = guide ? focused ? c('#ffffff') : c('#60707c') : year ? linkColor ? c('#121b29') : c('#6b5a35') : c('#ffffff');
        // a selected point is marked by its ring; the rest stay clear (dimming them made the chart murky)
        const opacity = !guide && !selected && highlight.length && !focused ? 0.35 : variant === 'pair' && ['S', 'T'].includes(point.symbol) && !focused ? 0.55 : 1;
        return <G key={point.symbol} accessible={false} opacity={opacity}>
          {luxury && <Circle cx={x} cy={y} r={size.radius + (focused ? 26 : 12)} fill={`url(#${gradientId}-glow)`} />}
          {focused && <Circle testID={`matrix-focus-${point.symbol}`} cx={x} cy={y} r={size.radius + 8}
            stroke={luxury ? c('#ac8129') : colors.teal} strokeWidth={guide ? 8 : 3}
            strokeOpacity={guide ? 0.4 : 0.8} fill="none" />}
          {year && linkColor && <Circle cx={x} cy={y} r={size.radius + 5} fill={c("#ffffff")} stroke={linkColor} strokeWidth={4} />}
          <Circle testID={`matrix-dot-${point.symbol}`} cx={x} cy={y} r={size.radius} fill={fill}
            stroke={year && !linkColor ? c('#d6bf8a') : 'none'} strokeWidth={1.2} />
          {luxury && <Circle cx={x} cy={y} r={size.radius} fill={`url(#${gradientId}-${point.symbol})`}
            stroke={c("#ffefbf80")} strokeWidth={1.2} />}
          <SvgText x={x} y={y + size.font * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={size.font} fill={ink}>{point.value}</SvgText>
        </G>;
      })}
      {/* Separate top layer: decoration cannot expand a neighbour's touch target. */}
      {!miniature && nodes.map(point => <G key={point.symbol} testID={`matrix-point-${point.symbol}`} accessible
        accessibilityLabel={`${point.label} · ${point.symbol} · ${point.value}`} onPress={() => { setSelected(point.symbol); onSelectPoint?.(point.symbol); }}>
        <Polygon testID={`matrix-hit-${point.symbol}`}
          points={hitRegion(positions.get(point.symbol)!, [...positions.values()], width).map(vertex => vertex.join(',')).join(' ')} fill="transparent" />
      </G>)}
    </Svg>
    </View>
    {ring && <Animated.View pointerEvents="none" style={[chart.ring, ring, {
      opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 0] }),
      transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }],
    }]} />}
    </Animated.View>
    {!miniature && <Text testID="matrix-summary" style={[styles.muted, chart.summary]}>{summary}</Text>}
    {showCaption && !miniature && <View style={chart.caption}>
      {active ? <AppLink href={guide ? `/encyclopedia/position/${active.key}` : variant === 'personal' && pointArticles && !year ? pointArticle(locale, active.key, Number(active.value)) : `/encyclopedia/arcanum/${active.value}`} label={`${active.label} · ${active.value}`} />
        : <Text style={[styles.muted, chart.hint]}>{t('Нажмите на точку схемы', 'Tap a point on the chart')}</Text>}
    </View>}
  </View>;
}

const chart = themed(() => StyleSheet.create({
  wrap: { gap: 8, width: '100%' },
  svg: { aspectRatio: 1 },
  ring: { position: 'absolute', borderWidth: 2, borderColor: c('#c9a04a') },
  summary: { textAlign: 'center', letterSpacing: 2 },
  caption: { minHeight: 46, borderTopWidth: 1, borderTopColor: c('#edf1f3'), paddingTop: 5, justifyContent: 'center' },
  hint: { textAlign: 'center', fontSize: 12 },
}));
