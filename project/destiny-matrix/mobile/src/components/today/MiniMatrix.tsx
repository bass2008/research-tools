import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Polygon, Text as SvgText } from 'react-native-svg';
import { MAP_POINTS } from '@/lib/matrixMap';
import { fonts } from '../ui';
import { lux } from '../lux/palette';
import { c } from '../../theme/scheme';
import { C, RO, dialRadius, poly, polar } from './dialGeometry';

const DOTS = MAP_POINTS.map(point => ({ symbol: point.symbol, xy: polar(point.angle, dialRadius(point)) }));
const BOX = RO + 14, VIEW = `${C - BOX} ${C - BOX} ${BOX * 2} ${BOX * 2}`;

// A matrix in miniature: the octagram and the points the day lights up; with `points`, their numbers
// and the quiet points too, as the site's small scheme of someone close.
export function MiniMatrix({ lit, points, style }: { lit: string[]; points?: Record<string, number>; style?: StyleProp<ViewStyle> }) {
  const line = { fill: 'none', stroke: c('#c8ac70'), strokeOpacity: 0.55, strokeWidth: points ? 2.5 : 5 };
  const on = DOTS.filter(dot => lit.includes(dot.symbol));
  return <Svg pointerEvents="none" viewBox={VIEW} style={style}>
    <Polygon points={poly([180, 225, -90, -45, 0, 45, 90, 135], RO)} {...line} />
    <Polygon points={poly([-90, 0, 90, 180], RO * 142 / 248)} {...line} strokeOpacity={0.35} />
    <Polygon points={poly([-45, 45, 135, 225], RO * 142 / 248)} {...line} strokeOpacity={0.35} />
    {points && DOTS.filter(dot => !lit.includes(dot.symbol)).map(dot => <Circle key={dot.symbol} cx={dot.xy[0]} cy={dot.xy[1]} r={RO * 0.05}
      fill={c('#b8a47a')} />)}
    {on.map(dot => <Circle key={`${dot.symbol}-glow`} cx={dot.xy[0]} cy={dot.xy[1]} r={RO * 0.32} fill={lux.teal} fillOpacity={0.18} />)}
    {on.map(dot => <Circle key={`${dot.symbol}-dot`} cx={dot.xy[0]} cy={dot.xy[1]} r={RO * (points ? 0.17 : 0.15)} fill={lux.teal} />)}
    {points && on.map(dot => <SvgText key={`${dot.symbol}-n`} x={dot.xy[0]} y={dot.xy[1] + RO * 0.07} textAnchor="middle" fontFamily={fonts.bold}
      fontSize={RO * 0.19} fill={c('#ffffff')}>{String(points[dot.symbol])}</SvgText>)}
  </Svg>;
}
