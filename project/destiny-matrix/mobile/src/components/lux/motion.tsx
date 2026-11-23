import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, AppState, View, useWindowDimensions } from 'react-native';
import { NavigationContext } from 'expo-router/react-navigation';
import { schemeSettling } from '../../theme/schemeSwitch';
import Animated, {
  cancelAnimation, measure, useAnimatedReaction, useAnimatedRef, useAnimatedStyle,
  useSharedValue, withDelay, withTiming, type SharedValue,
} from 'react-native-reanimated';

export const ScrollMotion = createContext<SharedValue<number> | null>(null);

// One app-wide reduced-motion value: a per-component async query re-rendered every animated
// component twice after mount.
let knownReduced: boolean | null = null;
let systemSubscription: { remove: () => void } | null = null;
const reducedListeners = new Set<(value: boolean) => void>();
function subscribeReduced(listener: (value: boolean) => void) {
  const fresh = !systemSubscription;
  if (fresh) {
    systemSubscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      knownReduced = value;
      reducedListeners.forEach(each => each(value));
    });
  }
  reducedListeners.add(listener);
  if (fresh || knownReduced === null) {
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      knownReduced = value;
      reducedListeners.forEach(each => each(value));
    }).catch(() => { knownReduced = true; reducedListeners.forEach(each => each(true)); });
  }
  return () => {
    reducedListeners.delete(listener);
    if (reducedListeners.size === 0) { systemSubscription?.remove(); systemSubscription = null; }
  };
}

// Focus changes re-render every animated component of a screen; landing them in the first frames
// of a push or a tab switch stalls the transition, so they wait for it to finish.
const BLUR_DELAY = 650, FOCUS_DELAY = 320;

export function useMotion() {
  const navigation = useContext(NavigationContext);
  const [preference, setReduced] = useState<boolean | null>(knownReduced);
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (value: boolean, delay: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setFocused(value), delay);
    };
    const unsubscribe = subscribeReduced(setReduced);
    const state = AppState.addEventListener('change', value => setActive(value === 'active'));
    const focus = navigation?.addListener('focus', () => later(true, FOCUS_DELAY));
    const blur = navigation?.addListener('blur', () => later(false, BLUR_DELAY));
    return () => { if (timer) clearTimeout(timer); unsubscribe(); state.remove(); focus?.(); blur?.(); };
  }, [navigation]);
  const reduced = preference !== false;
  return { reduced, ready: preference !== null, running: !reduced && focused && active, focused: focused && active };
}

// The reduced-motion setting alone: useMotion re-renders on every focus change, and a chart re-rendered behind the
// cabinet is drawn again from scratch when the tabs come back.
export function useReducedMotion() {
  const [preference, setReduced] = useState<boolean | null>(knownReduced);
  useEffect(() => subscribeReduced(setReduced), []);
  return preference !== false;
}

export function Reveal({ children, order = 0 }: { children: ReactNode; order?: number }) {
  const motion = useMotion();
  // a block remounted by a palette change is already on screen: no entrance again
  const [settled] = useState(schemeSettling);
  const running = motion.running && !settled;
  const scroll = useContext(ScrollMotion);
  const ref = useAnimatedRef<View>();
  const ready = useSharedValue(0);
  const shown = useSharedValue(running ? 0 : 1);
  const progress = useSharedValue(running ? 0 : 1);
  const revealed = useSharedValue(0);
  const { height } = useWindowDimensions();
  const known = motion.ready;
  useEffect(() => {
    if (revealed.value) return;
    cancelAnimation(progress);
    // a block already drawn without motion stays drawn: a tab the pager mounted ahead must not hide and fade in again
    if (!running && known) { shown.value = 1; progress.value = 1; revealed.value = 1; return; }
    shown.value = running ? 0 : 1;
    progress.value = running ? 0 : 1;
    ready.value += 1;
  }, [running, known, progress, shown, ready, revealed]);
  useEffect(() => () => cancelAnimation(progress), [progress]);
  const checked = useSharedValue(-1000);
  useAnimatedReaction(() => (scroll?.value ?? 0) + ready.value, current => {
    if (!running || shown.value) return;
    // measure() on every scroll frame for every hidden block stalls long pages.
    if (Math.abs(current - checked.value) < 48) return;
    checked.value = current;
    const box = measure(ref);
    if (box && box.pageY < height - 80 && box.pageY + box.height > 0) {
      shown.set(1);
      revealed.set(1);
      progress.set(withDelay(order * 65, withTiming(1, { duration: 620 })));
    }
  });
  const style = useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ translateY: (1 - progress.value) * 22 }] }));
  return <Animated.View ref={ref} collapsable={false} onLayout={() => { ready.set(value => value + 1); }} style={style}>{children}</Animated.View>;
}
