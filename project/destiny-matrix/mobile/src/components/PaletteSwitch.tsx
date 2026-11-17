import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../state/AppState';
import { useScheme } from '../theme/scheme';
import { changeScheme } from '../theme/schemeSwitch';

// Its own colours are literal: the gold and the silver must look the same in either palette (no c()).
const TRACK = { gold: ['#f0d999', '#cfa850', '#a47d25'], light: ['#f4f6f8', '#cdd2d8', '#98a0a9'] } as const;
const KNOB = { gold: ['#fffaf0', '#f3dfa6'], light: ['#ffffff', '#e3e7eb'] } as const;
const W = 48, H = 28, K = 22;

export function PaletteSwitch() {
  const { t } = useApp();
  const scheme = useScheme();
  const gold = scheme === 'gold';
  const [x] = useState(() => new Animated.Value(gold ? 0 : 1));
  useEffect(() => { x.setValue(gold ? 0 : 1); }, [gold, x]);
  const flip = () => {
    const next = gold ? 'light' : 'gold';
    Animated.timing(x, { toValue: gold ? 1 : 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => changeScheme(next));
  };
  return <Pressable testID="palette-switch" accessibilityRole="switch" accessibilityState={{ checked: gold }} hitSlop={8}
    accessibilityLabel={gold ? t('Палитра: золотая', 'Palette: gold') : t('Палитра: серебристая', 'Palette: silver')} onPress={flip}>
    <LinearGradient colors={TRACK[gold ? 'gold' : 'light']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.track}>
      <View style={[s.spark, s.left, { opacity: gold ? 0 : 0.55 }]} />
      <View style={[s.spark, s.right, { opacity: gold ? 0.6 : 0 }]} />
      <Animated.View style={[s.knob, { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, W - K - 6] }) }] }]}>
        <LinearGradient colors={KNOB[gold ? 'gold' : 'light']} style={s.knobFill}>
          <View style={[s.dot, { backgroundColor: gold ? '#b8902a' : '#8a929b' }]} />
        </LinearGradient>
      </Animated.View>
    </LinearGradient>
  </Pressable>;
}

const s = StyleSheet.create({
  track: { width: W, height: H, borderRadius: H / 2, padding: 3, justifyContent: 'center', borderWidth: 1, borderColor: '#ffffff80',
    boxShadow: 'inset 0 1px 3px #00000030, 0 2px 6px -3px #5a4a2a80' },
  knob: { width: K, height: K, borderRadius: K / 2, boxShadow: '0 2px 4px #0000003d' },
  knobFill: { flex: 1, borderRadius: K / 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 1.5, transform: [{ rotate: '45deg' }] },
  spark: { position: 'absolute', width: 5, height: 5, borderRadius: 1, backgroundColor: '#ffffff', transform: [{ rotate: '45deg' }] },
  left: { left: 10 },
  right: { right: 10 },
});
