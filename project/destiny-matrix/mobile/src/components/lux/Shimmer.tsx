import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useMotion } from './motion';
import { lux } from './palette';
import { useApp } from '../../state/AppState';
import { c } from '../../theme/scheme';

export function Shimmer({ width = 320, interval = 4300 }: { width?: number; interval?: number }) {
  const { running } = useMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = 0;
    if (running) progress.value = withDelay(interval, withTiming(1, { duration: 1250 }));
    return () => cancelAnimation(progress);
  }, [running, interval, progress]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -width + progress.value * width * 2.5 }, { rotate: '18deg' }],
  }));
  if (!running) return null;
  return <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
    <Animated.View style={[{ width: width * 0.5, height: '180%', top: '-40%' }, style]}>
      <LinearGradient colors={['transparent', c('#fff7dc45'), 'transparent']}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </Animated.View>
  </View>;
}

export function LuxSkeleton() {
  const { t } = useApp();
  return <View accessibilityRole="progressbar" accessibilityLabel={t('Загрузка', 'Loading')}
    style={{ gap: 12, padding: 20, backgroundColor: lux.paper, borderRadius: 16, overflow: 'hidden' }}>
    {[76, 100, 90].map((width, i) => <View key={width}
      style={{ width: `${width}%`, height: i ? 12 : 22, borderRadius: 6, backgroundColor: c('#e9ddc6') }} />)}
    <Shimmer interval={250} />
  </View>;
}
