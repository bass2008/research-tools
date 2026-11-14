import { createContext, useContext, type ComponentRef, type RefObject } from 'react';
import type { View } from 'react-native';
import type Animated from 'react-native-reanimated';

export const TodayScroll = createContext<RefObject<Animated.ScrollView | null> | null>(null);
export type JumpTarget = RefObject<ComponentRef<typeof View> | null>;

// the site's «↓» links scroll to a card further down the same screen
export function useJump() {
  const scroll = useContext(TodayScroll);
  return (target: JumpTarget) => {
    const page = scroll?.current as unknown as { getInnerViewRef?: () => unknown; scrollTo: (o: { y: number; animated: boolean }) => void } | null;
    const content = page?.getInnerViewRef?.();
    if (!page || !content || !target.current) return;
    target.current.measureLayout(content as never, (_x: number, y: number) => page.scrollTo({ y: Math.max(0, y - 12), animated: true }), () => {});
  };
}
