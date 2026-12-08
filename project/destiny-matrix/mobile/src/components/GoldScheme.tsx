import { memo } from 'react';
import Svg, { Circle, G, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import { MAP_POINTS } from '@/lib/matrixMap';
import { D } from '@/lib/i18n';
import { LIGHT_COLORS, ORDER } from '@/lib/individualLinks';
import { PAIR_ORDER } from '@/lib/pairLinks';
import { useApp } from '../state/AppState';
import { useNavigate } from './AppLink';
import { lettersArticle } from '../native/personalReading';
import { fonts } from './ui';
import { CENTER as CX, INNER, OUTER, OUTLINE, YEAR_EDGES, YEAR_RADIUS, YEAR_THIRDS, linkPath, polygon, xy } from './matrixMapGeometry';
import { c, tokens } from '../theme/scheme';
import { useWhyRender } from '../perf/PerformanceLogger';

export type SchemeKind = 'personal' | 'pair' | 'year' | 'month';
type Size = 'big' | 'mid' | 'in' | 'sm' | 'ctr';

const KEYS: Record<SchemeKind, readonly string[]> = {
  personal: ORDER, pair: PAIR_ORDER,
  year: ['A', 'B', 'C', 'D', 'F', 'G', 'H', 'I', 'P1', 'P2', 'P3', 'E'], month: ['A', 'B', 'C', 'D', 'F', 'G', 'H', 'I', 'E'],
};
// a link of the couple's amplifiers and continuations alone says nothing (Lisovskaya, "Compatibility", ch. 3)
const MINOR = new Set(['H', 'I', 'K', 'P', 'N', 'O', 'Q']);
// the site's hues without its two golds: on the gold background they do not read as a highlight
const PALETTE = LIGHT_COLORS.filter((_, i) => i !== 0 && i !== 7);
const SIZE: Record<Size, [number, number]> = { big: [24, 20], mid: [21, 17.5], in: [19, 16], sm: [15.5, 13.5], ctr: [33, 27] };
const POINT = new Map(MAP_POINTS.map(p => [p.symbol as string, p]));
const ink = tokens({ ring: '#eadbb8', side: '#d8c290', diag: '#e2cfa2', axis: '#e2d0a6', tick: '#dcc79a', age: '#a48d5c', label: '#b39b66',
  node: '#fffaf0', nodeBig: '#fff4dc', nodeLine: '#d6bf8a', text: '#6b5a35', on: '#ffffff', onText: '#121b29',
  miniSide: '#b4964f', miniDiag: '#c9ad6e', miniAxis: '#cfb67e' });

const at = (forecast: boolean) => (k: string): [number, number] => {
  if (forecast && k in YEAR_THIRDS) return xy(YEAR_THIRDS[k as keyof typeof YEAR_THIRDS], YEAR_RADIUS);
  const p = POINT.get(k)!;
  return xy(p.angle, p.radius);
};
const sizeOf = (forecast: boolean) => (k: string): Size => {
  if (forecast) return k in YEAR_THIRDS ? 'in' : k === 'E' ? 'ctr' : 'ABCD'.includes(k) ? 'big' : 'mid';
  const p = POINT.get(k)!;
  return p.radius === 0 ? 'ctr' : p.size === 'small' ? 'sm' : p.size === 'big' ? 'big' : p.radius === OUTER ? 'mid' : 'in';
};

/** The site's scheme on the gold background (web GoldScheme): white points, a ring and an arc for each link.
 *  `all` shows every repeat of the chart; otherwise only the `focus` points and the links between them. */
export const GoldScheme = memo(function GoldScheme({ kind, values, focus, all = false, mini = false, label }: {
  kind: SchemeKind; values: Record<string, number | undefined>; focus?: readonly string[]; all?: boolean; mini?: boolean; label: string;
}) {
  useWhyRender('GoldScheme', { kind, values, focus, all, mini, label });
  const { locale } = useApp();
  const navigate = useNavigate();
  const forecast = kind === 'year' || kind === 'month';
  const pos = at(forecast), size = sizeOf(forecast);
  const keys = KEYS[kind].filter(k => values[k] !== undefined && (forecast && k in YEAR_THIRDS || POINT.has(k)));
  const linksOf = (pool: readonly string[]) => {
    const byValue = new Map<number, string[]>();
    pool.forEach(k => byValue.set(values[k]!, [...(byValue.get(values[k]!) ?? []), k]));
    return [...byValue.values()].filter(g => g.length > 1 && !(kind === 'pair' && g.every(k => MINOR.has(k))));
  };
  // a link keeps the colour it has on the whole scheme, so a thumbnail matches the scheme at the top of the reading
  const whole = new Map<string, string>();
  linksOf(keys).forEach((g, i) => g.forEach(k => whole.set(k, PALETTE[i % PALETTE.length])));
  const tint = (k: string) => whole.get(k) ?? PALETTE[0];
  const groups = all ? linksOf(keys) : linksOf((focus ?? []).filter(k => keys.includes(k)));
  const lit: Record<string, string> = {};
  groups.forEach(g => g.forEach(k => { lit[k] = tint(g[0]); }));
  if (!all) focus?.forEach(k => { if (keys.includes(k)) lit[k] ??= tint(k); });
  const positions = new Map(keys.map(k => [k, pos(k)] as const));
  const line = mini ? { side: ink.miniSide, diag: ink.miniDiag, axis: ink.miniAxis, sideW: 3.2, diagW: 2.4, axisW: 2, nodeW: 2.6, halo: 7, route: 17 }
    : { side: ink.side, diag: ink.diag, axis: ink.axis, sideW: 1.5, diagW: 1.1, axisW: 1, nodeW: 1.4, halo: 4, route: 6.5 };
  // a native view per line and point made a reading with thirty schemes stall: plain strokes go into one outline each
  const seg = (x1: number, y1: number, x2: number, y2: number) => `M${x1.toFixed(1)},${y1.toFixed(1)}L${x2.toFixed(1)},${y2.toFixed(1)}`;
  const axes = <Path d={[180, 225, -90, -45].map(a => { const [x1, y1] = xy(a, OUTER), [x2, y2] = xy(a + 180, OUTER); return seg(x1, y1, x2, y2); }).join('')}
    stroke={line.axis} strokeWidth={line.axisW} strokeDasharray="2 6" fill="none" />;
  const ring = (x: number, y: number, r: number) => `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
  const inner = forecast ? OUTER : INNER;
  const node = (k: string) => {
    const [x, y] = positions.get(k)!, v = values[k]!, on = lit[k], s = size(k);
    // on a thumbnail the discussed point must stay readable while the rest fades out
    const grow = mini && focus?.includes(k) ? 1.35 : 1, r = SIZE[s][0] * grow, fs = SIZE[s][1] * grow;
    const solid = mini && on;
    const label = <SvgText key={`t${k}`} x={x} y={y + fs * 0.36} textAnchor="middle" fontFamily={fonts.bold} fontSize={fs}
      fill={solid ? c('#ffffff') : on ? ink.onText : ink.text}>{v}</SvgText>;
    if (mini && !on) return label;
    const body = <>
      {on && <Circle cx={x} cy={y} r={r + 5} fill={ink.on} stroke={on} strokeWidth={line.halo} />}
      <Circle cx={x} cy={y} r={r} fill={solid ? on : on ? ink.on : s === 'big' ? ink.nodeBig : ink.node}
        stroke={on ? 'none' : ink.nodeLine} strokeWidth={line.nodeW} />
      {label}
    </>;
    // Decision 46: a point of the personal scheme leads to its «N аркан в позиции» article when there is one
    const href = kind === 'personal' ? lettersArticle(locale, [k], v) : `/encyclopedia/arcanum/${v}`;
    return mini ? <G key={k}>{body}</G> : <G key={k} onPress={() => { void navigate(href); }}>{body}</G>;
  };
  const order = [...keys.filter(k => k !== 'E'), ...keys.filter(k => k === 'E')];
  const plain = (big: boolean) => order.filter(k => !lit[k] && (size(k) === 'big') === big)
    .map(k => { const [x, y] = positions.get(k)!; return ring(x, y, SIZE[size(k)][0]); }).join('');
  return <Svg testID={mini ? 'gold-scheme-mini' : 'gold-scheme'} viewBox={mini ? '0 0 620 620' : '8 8 604 604'} width="100%"
    style={{ aspectRatio: 1 }} accessibilityLabel={label}>
    {!mini && <><Circle cx={CX} cy={CX} r={OUTER + 30} fill="none" stroke={ink.ring} /><Circle cx={CX} cy={CX} r={OUTER + 18} fill="none" stroke={ink.ring} /></>}
    {!mini && kind === 'personal' && <>
      {[true, false].map(major => <Path key={String(major)} fill="none" stroke={ink.tick} strokeWidth={major ? 1.3 : 0.7}
        d={Array.from({ length: 80 }, (_, i) => i).filter(i => (i % 5 === 0) === major).map(i => {
          const a = 180 + i * 4.5, [x1, y1] = xy(a, OUTER + 18), [x2, y2] = xy(a, OUTER + (major ? 27 : 23));
          return seg(x1, y1, x2, y2);
        }).join('')} />)}
      {[10, 20, 30, 40, 50, 60, 70].map(i => { const [x, y] = xy(180 + i * 4.5, OUTER + 39);
        return <SvgText key={i} x={x} y={y + 5} textAnchor="middle" fontFamily={fonts.bold} fontSize={14} fill={ink.age}>{i}</SvgText>; })}
    </>}
    <Polygon points={polygon(OUTLINE, OUTER)} fill="none" stroke={line.side} strokeWidth={line.sideW} />
    <Polygon points={polygon([-90, 0, 90, 180], inner)} fill="none" stroke={line.diag} strokeWidth={line.diagW} />
    <Polygon points={polygon([-45, 45, 135, 225], inner)} fill="none" stroke={line.diag} strokeWidth={line.diagW} />
    {axes}
    {kind === 'year' && <>
      <Circle cx={CX} cy={CX} r={YEAR_RADIUS} fill="none" stroke={line.side} strokeWidth={mini ? 2.6 : 1.2} />
      {YEAR_EDGES.map(a => { const [x1, y1] = xy(a, YEAR_RADIUS - 9), [x2, y2] = xy(a, YEAR_RADIUS + 9);
        return <Line key={a} x1={x1} y1={y1} x2={x2} y2={y2} stroke={line.side} strokeWidth={mini ? 2.6 : 1.2} />; })}
      {!mini && Object.values(YEAR_THIRDS).map((a, i) => {
        const side = Math.cos(a * Math.PI / 180), [x, y] = xy(a, YEAR_RADIUS + (Math.abs(side) > 0.3 ? 26 : 44));
        return <SvgText key={a} x={x} y={y + (Math.abs(side) > 0.3 ? -14 : 12)} textAnchor={side > 0.3 ? 'start' : side < -0.3 ? 'end' : 'middle'}
          fontFamily={fonts.bold} fontSize={12.5} letterSpacing={2} fill={ink.label}>{D.yearLinks.wheel[locale][i]}</SvgText>;
      })}
    </>}
    {!mini && kind === 'personal' && <>
      <SvgText x={CX} y={CX - INNER + 34} textAnchor="middle" fontFamily={fonts.bold} fontSize={12.5} letterSpacing={2} fill={ink.label}>{D.individualLinks.sky[locale]}</SvgText>
      <SvgText x={CX} y={CX + INNER - 26} textAnchor="middle" fontFamily={fonts.bold} fontSize={12.5} letterSpacing={2} fill={ink.label}>{D.individualLinks.sky[locale]}</SvgText>
      <SvgText x={CX - INNER} y={CX - 30} textAnchor="middle" fontFamily={fonts.bold} fontSize={12.5} letterSpacing={2} fill={ink.label}>{D.individualLinks.earth[locale]}</SvgText>
      <SvgText x={CX + INNER} y={CX - 30} textAnchor="middle" fontFamily={fonts.bold} fontSize={12.5} letterSpacing={2} fill={ink.label}>{D.individualLinks.earth[locale]}</SvgText>
    </>}
    <G>{groups.map(g => <Path key={g.join()} testID={`gold-link-${g.join('-')}`} d={linkPath(g, positions)} fill="none" stroke={tint(g[0])} strokeWidth={line.route}
      strokeLinecap="round" strokeLinejoin="round" />)}</G>
    {mini ? <>
      <G opacity={focus ? 0.5 : 1}>
        <Path d={plain(false)} fill={ink.node} stroke={line.side} strokeWidth={line.nodeW} />
        <Path d={plain(true)} fill={ink.nodeBig} stroke={line.side} strokeWidth={line.nodeW} />
        {order.filter(k => !lit[k]).map(node)}
      </G>
      {order.filter(k => lit[k]).map(node)}
    </> : <G>{order.map(node)}</G>}
  </Svg>;
});
