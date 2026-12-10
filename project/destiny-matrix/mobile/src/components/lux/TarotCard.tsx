import { useContext, useEffect, useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { ArcanumImage } from '../ArcanumImage';
import { fonts } from '../ui';
import { ScrollMotion, useMotion } from './motion';
import { Shimmer } from './Shimmer';
import { lux } from './palette';
import { Ornament } from './Surfaces';
import { c, themed } from '../../theme/scheme';

const revealedDays = new Set<string>();

export function TarotCard({ n, width = 172, dayKey, shine = true }: {
  n: number; width?: number; dayKey?: string; shine?: boolean;
}) {
  const { reduced, focused, ready } = useMotion();
  const flip = useSharedValue(dayKey && !revealedDays.has(dayKey) ? 0 : 1);
  useEffect(() => {
    let live = true;
    if (!dayKey || revealedDays.has(dayKey)) {
      flip.value = 1;
      return;
    }
    if (!ready || !focused) return;
    void SecureStore.getItemAsync('arcana.card-revealed').then(last => {
      if (!live) return;
      if (last === dayKey || revealedDays.has(dayKey)) { flip.value = 1; return; }
      revealedDays.add(dayKey);
      if (!reduced) flip.value = 0;
      flip.value = reduced ? 1 : withDelay(300, withTiming(1, { duration: 1150 }));
      void SecureStore.setItemAsync('arcana.card-revealed', dayKey).catch(() => { /* quiet: a reveal flag */ });
    }).catch(() => { if (live) flip.value = 1; });
    return () => { live = false; cancelAnimation(flip); };
  }, [dayKey, reduced, focused, ready, flip]);
  const front = useAnimatedStyle(() => ({ transform: [{ perspective: 900 }, { rotateY: `${(1 - flip.value) * 180}deg` }] }));
  const back = useAnimatedStyle(() => ({ transform: [{ perspective: 900 }, { rotateY: `${flip.value * -180}deg` }] }));
  return <View style={{ width, height: width * 700 / 520, alignSelf: 'center' }}>
    <View pointerEvents="none" style={[s.glow, { width: width + 8, height: width * 700 / 520 + 8 }]} />
    <Animated.View style={[s.face, front]}>
      <ArcanumImage n={n} width={width} decorative />
      <View pointerEvents="none" style={s.edge} />
      {shine && <Shimmer width={width} />}
    </Animated.View>
    <Animated.View accessible={false} importantForAccessibility="no-hide-descendants" style={[s.face, back]}>
      <LinearGradient colors={[c('#18544f'), lux.nightDeep]} style={[s.back, { width, height: width * 700 / 520 }]}>
        <View style={s.backFrame}>
          <Text style={s.brand}>ARCANA</Text><Ornament light />
          <Text style={s.star}>✧</Text>
          <Ornament light /><Text style={s.brand}>SENSE</Text>
        </View>
      </LinearGradient>
    </Animated.View>
  </View>;
}

export function DeckFan() {
  const { running } = useMotion();
  const scroll = useContext(ScrollMotion);
  const opened = useSharedValue(1);
  const id = useId().replace(/\W/g, '');
  useEffect(() => {
    opened.value = running ? 0 : 1;
    if (running) opened.value = withTiming(1, { duration: 1100 });
    return () => cancelAnimation(opened);
  }, [running, opened]);
  const left = useAnimatedStyle(() => ({ transform: [
    { translateX: -70 * opened.value }, { translateY: 18 + (running ? (scroll?.value ?? 0) * 0.12 : 0) },
    { rotate: `${-17 * opened.value}deg` },
  ] }));
  const right = useAnimatedStyle(() => ({ transform: [
    { translateX: 70 * opened.value }, { translateY: 18 + (running ? (scroll?.value ?? 0) * 0.08 : 0) },
    { rotate: `${17 * opened.value}deg` },
  ] }));
  const center = useAnimatedStyle(() => ({ transform: [{ translateY: running ? -(scroll?.value ?? 0) * 0.08 : 0 }] }));
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={s.fan}>
    <Svg pointerEvents="none" width="100%" height={230} viewBox="0 0 340 230" style={StyleSheet.absoluteFill}>
      <Defs><RadialGradient id={id}>
        <Stop offset="0" stopColor={c("#d6ad57")} stopOpacity={0.4} />
        <Stop offset="1" stopColor={c("#d6ad57")} stopOpacity={0} />
      </RadialGradient></Defs>
      <Rect width={340} height={230} fill={`url(#${id})`} />
      <Circle cx={170} cy={112} r={98} stroke={c("#bc945456")} fill="none" />
      <Circle cx={170} cy={112} r={111} stroke={c("#bc945428")} fill="none" />
    </Svg>
    <Animated.View style={[s.fanCard, left]}><TarotCard n={2} width={106} shine={false} /></Animated.View>
    <Animated.View style={[s.fanCard, right]}><TarotCard n={21} width={106} shine={false} /></Animated.View>
    <Animated.View style={[s.fanCard, center]}><TarotCard n={17} width={126} /></Animated.View>
  </View>;
}

const s = themed(() => StyleSheet.create({
  face: { position: 'absolute', top: 0, left: 0, backfaceVisibility: 'hidden', borderRadius: 8, overflow: 'hidden' },
  glow: { position: 'absolute', top: -4, left: -4, borderRadius: 12, backgroundColor: c('#caa65a20'),
    boxShadow: c('0 0 28px 5px #dcba6155, 0 15px 24px -8px #000f2390') },
  edge: { ...StyleSheet.absoluteFill, borderWidth: 1, borderRadius: 7, borderColor: c('#ebd290b0') },
  back: { padding: 7, borderWidth: 1, borderColor: c('#d9bc77'), borderRadius: 8 },
  backFrame: { flex: 1, borderWidth: 1, borderColor: c('#c3a25a'), padding: 9, justifyContent: 'space-evenly' },
  brand: { fontFamily: fonts.body, fontSize: 10, letterSpacing: 2.5, color: lux.goldLight, textAlign: 'center' },
  star: { fontFamily: fonts.display, fontSize: 54, textAlign: 'center', color: lux.goldLight },
  fan: { height: 225, alignItems: 'center', justifyContent: 'center' },
  fanCard: { position: 'absolute' },
}));
