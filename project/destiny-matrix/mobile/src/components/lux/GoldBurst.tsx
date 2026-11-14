import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useMotion } from './motion';
import { lux } from './palette';
import { c, themed } from '../../theme/scheme';

const SPARKS = Array.from({ length: 18 }, (_, i) => ({
  angle: (i / 18) * Math.PI * 2 + (i % 2 ? 0.17 : 0),
  distance: 70 + ((i * 37) % 60),
  size: i % 3 === 0 ? 15 : 10,
  delay: (i % 6) * 70,
}));

function Spark({ angle, distance, size, delay, running }: typeof SPARKS[number] & { running: boolean }) {
  const t = useSharedValue(running ? 0 : 1);
  useEffect(() => {
    if (!running) return;
    t.value = 0;
    t.value = withDelay(250 + delay, withTiming(1, { duration: 1300, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(t);
  }, [running, delay, t]);
  const style = useAnimatedStyle(() => ({
    opacity: running ? (t.value < 0.15 ? t.value / 0.15 : 1 - (t.value - 0.15) / 0.85) : 0,
    transform: [
      { translateX: Math.cos(angle) * distance * t.value },
      { translateY: Math.sin(angle) * distance * t.value - 30 * t.value },
      { scale: 0.4 + t.value * 0.8 },
      { rotate: `${t.value * 90}deg` },
    ],
  }));
  return <Animated.Text style={[s.spark, { fontSize: size }, style]}>✦</Animated.Text>;
}

export function GoldBurst() {
  const { running } = useMotion();
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={s.box}>
    {SPARKS.map((spark, i) => <Spark key={i} {...spark} running={running} />)}
  </View>;
}

const s = themed(() => StyleSheet.create({
  box: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', color: lux.goldLight, textShadowColor: c('#efd39a'), textShadowRadius: 8 },
}));
