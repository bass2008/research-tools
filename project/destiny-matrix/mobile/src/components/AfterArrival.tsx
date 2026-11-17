import { useContext, useEffect, useState, type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { NavigationContext } from 'expo-router/react-navigation';

// A heavy screen pushed over the tabs drew all of itself during the slide in: its cards, shadows and images cost
// 100–150 ms frames. Its body is mounted once the slide has ended and fades in.
export function AfterArrival({ children, style, pointerEvents }: { children: ReactNode; style?: StyleProp<ViewStyle>; pointerEvents?: ViewProps['pointerEvents'] }) {
  const navigation = useContext(NavigationContext);
  const [arrived, setArrived] = useState(!navigation);
  const [opacity] = useState(() => new Animated.Value(navigation ? 0 : 1));
  useEffect(() => {
    if (!navigation) return;
    const done = () => setArrived(true);
    const timer = setTimeout(done, 450);
    const off = navigation.addListener('transitionEnd' as never, done);
    return () => { clearTimeout(timer); off(); };
  }, [navigation]);
  useEffect(() => {
    if (arrived) Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
  }, [arrived, opacity]);
  return arrived ? <Animated.View pointerEvents={pointerEvents} style={[style, { opacity }]}>{children}</Animated.View> : null;
}
