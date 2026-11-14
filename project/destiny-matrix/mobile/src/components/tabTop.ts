import { useContext, useEffect, useRef, type Ref, type RefObject } from 'react';
import { NavigationContext } from 'expo-router/react-navigation';

type Scrollable = { scrollTo?: (to: { y: number; animated: boolean }) => void };

// A second press on the open tab brings its screen back to the top, as tab bars do.
export function useTabTop<T>(external: Ref<T> | undefined, tab: boolean): Ref<T> {
  const navigation = useContext(NavigationContext);
  const own = useRef<T>(null);
  const ref = external && typeof external === 'object' ? external : own;
  useEffect(() => {
    if (!tab || !navigation) return;
    return navigation.addListener('tabPress' as never, () => {
      if (!navigation.isFocused()) return;
      requestAnimationFrame(() => ((ref as RefObject<Scrollable | null>).current)?.scrollTo?.({ y: 0, animated: true }));
    });
  }, [navigation, tab, ref]);
  return external && typeof external === 'function' ? external : ref;
}
