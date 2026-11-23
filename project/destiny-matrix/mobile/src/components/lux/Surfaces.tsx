import { type ReactNode } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { lux } from './palette';
import { c, themed } from '../../theme/scheme';

export function Ornament({ light = false }: { light?: boolean }) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" style={s.ornament}>
    <LinearGradient colors={['transparent', light ? c('#d6b570') : c('#ac8129')]} style={s.line} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
    <Svg width={25} height={20} viewBox="0 0 25 20">
      <Path d="M12.5 2 L15 8 L21 10 L15 12 L12.5 18 L10 12 L4 10 L10 8 Z" fill="none" stroke={light ? lux.goldLight : lux.gold} strokeWidth={0.8} />
      <Circle cx={12.5} cy={10} r={1.5} fill={light ? lux.goldLight : lux.gold} />
    </Svg>
    <LinearGradient colors={[light ? c('#d6b570') : c('#ac8129'), 'transparent']} style={s.line} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
  </View>;
}

// A repeated pattern is drawn into one bitmap as large as the area it covers: sized by its 1080 px file, the star layer
// was a 4050 px, 65 MB texture on a 1440p phone, uploaded again on every return to a screen with a dark card.
const vignette = require('../../../assets/night-vignette.png');
const stars = require('../../../assets/night-stars.png');

// Pre-rendered vignette and star dust: fifty SVG circles per card made every push stall.
export function NightSurface({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.nightShadow, style]}>
    <LinearGradient colors={[c('#154e4b'), lux.night, lux.nightDeep]} locations={[0, 0.44, 1]} style={s.night}>
      <View pointerEvents="none" style={s.layer}>
        <Image source={vignette} resizeMode="stretch" accessible={false} style={s.fill} />
        <Image source={stars} resizeMode="repeat" accessible={false} style={s.fill} />
      </View>
      <View pointerEvents="none" style={[s.innerBorder, { borderColor: c('#d8b86a38') }]} />
      {children}
    </LinearGradient>
  </View>;
}

export function LuxCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>
    <LinearGradient pointerEvents="none" colors={[c('#fffef9'), lux.paper, c('#f2e5c9')]}
      locations={[0, 0.66, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />
    <View pointerEvents="none" style={s.innerBorder} />
    {children}
  </View>;
}

const s = themed(() => StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, borderColor: c('#c8ac7090'), padding: 20, gap: 16,
    backgroundColor: lux.paper, boxShadow: c('0 12px 24px -10px #66502530, 0 2px 5px #82622d12') },
  innerBorder: { position: 'absolute', top: 5, bottom: 5, left: 5, right: 5,
    borderWidth: 1, borderColor: c('#d6bb7e65'), borderRadius: 12 },
  nightShadow: { borderRadius: 22, boxShadow: c('0 18px 35px -12px #05272f77, 0 2px 5px #ac812926') },
  night: { borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: c('#b69a5c'), padding: 23, gap: 18 },
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  // a bundled image takes its file's size unless told otherwise; percentages of the padded card itself fell short of it
  fill: { position: 'absolute', width: '100%', height: '100%' },
  ornament: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  line: { height: 1, flex: 1 },
}));
