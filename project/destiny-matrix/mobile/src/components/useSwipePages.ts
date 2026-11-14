import { useMemo, useState } from 'react';
import { Animated, PanResponder } from 'react-native';
import * as Haptics from 'expo-haptics';

export function useSwipePages(onNext?: () => void, onPrevious?: () => void) {
  const [shift] = useState(() => new Animated.Value(0));
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 22 && Math.abs(g.dx) > Math.abs(g.dy) * 2.5,
    onPanResponderMove: (_, g) => shift.setValue((g.dx < 0 ? onNext : onPrevious) ? g.dx * 0.45 : g.dx * 0.12),
    onPanResponderRelease: (_, g) => {
      const go = g.dx < -80 ? onNext : g.dx > 80 ? onPrevious : undefined;
      if (!go) return Animated.spring(shift, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
      void Promise.resolve().then(() => Haptics.selectionAsync()).catch(() => {});
      Animated.timing(shift, { toValue: g.dx < 0 ? -60 : 60, duration: 120, useNativeDriver: true }).start(() => {
        shift.setValue(0);
        go();
      });
    },
    onPanResponderTerminate: () => Animated.spring(shift, { toValue: 0, useNativeDriver: true }).start(),
  }), [shift, onNext, onPrevious]);
  return { handlers: responder.panHandlers, style: { transform: [{ translateX: shift }] } };
}
