import { useCallback, useMemo, useState } from 'react';
import { Animated, PanResponder } from 'react-native';
import * as Haptics from 'expo-haptics';

// `fade`: the page fades out as it leaves while the next chapter is already being built (~80 ms); the arriving chapter
// calls `settle` and slides in. The text that came back to its place and stood there while the next chapter was built
// read as a jerk at the end of every swipe.
export function useSwipePages(onNext?: () => void, onPrevious?: () => void, fade?: Animated.Value) {
  const [shift] = useState(() => new Animated.Value(0));
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 22 && Math.abs(g.dx) > Math.abs(g.dy) * 2.5,
    onPanResponderMove: (_, g) => shift.setValue((g.dx < 0 ? onNext : onPrevious) ? g.dx * 0.45 : g.dx * 0.12),
    onPanResponderRelease: (_, g) => {
      const go = g.dx < -80 ? onNext : g.dx > 80 ? onPrevious : undefined;
      if (!go) return Animated.spring(shift, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
      void Promise.resolve().then(() => Haptics.selectionAsync()).catch(() => {});
      if (!fade) {
        Animated.timing(shift, { toValue: g.dx < 0 ? -60 : 60, duration: 120, useNativeDriver: true }).start(() => {
          shift.setValue(0);
          go();
        });
        return;
      }
      Animated.parallel([
        Animated.timing(shift, { toValue: g.dx < 0 ? -60 : 60, duration: 120, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0, duration: 120, useNativeDriver: true }),
      ]).start(() => shift.setValue(0));
      go();
      // the arriving chapter fades itself in; should none arrive, the page must not stay invisible
      setTimeout(() => Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: true }).start(), 700);
    },
    onPanResponderTerminate: () => Animated.spring(shift, { toValue: 0, useNativeDriver: true }).start(),
  }), [shift, onNext, onPrevious, fade]);
  const settle = useCallback(() => { shift.stopAnimation(); shift.setValue(0); }, [shift]);
  return { handlers: responder.panHandlers, shift, style: { transform: [{ translateX: shift }] }, settle };
}
