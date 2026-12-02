import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { useNavigation } from 'expo-router';
import { TopTabs } from 'expo-router/js-top-tabs';
import { TabActions } from 'expo-router/react-navigation';
import PagerView from 'react-native-pager-view';
import { useApp } from '../../state/AppState';
import { useDesign } from '../../state/Design';
import { BrandLogo } from '../../components/BrandArt';
import { TabBarSlot } from '../../components/tabBarSlot';
import { SwipeLock } from '../../native/SwipeLock';
import { tabsKey } from '../../native/tabs';
import { TopBar } from '../../components/TopBar';
import { AppTabBar, type TabName } from '../../components/AppTabBar';
import { NewReadingFab, NewReadingSlot, createNewReadingHost } from '../../components/NewReadingFab';

// Only the neighbours stay attached. With all five tabs attached their pictures (charts drawn as screen-wide bitmaps,
// card art) took ~200 MB of GPU textures on a 1440p phone: past the cache, every frame of a swipe uploaded them again
// (150 ms frames). A tab coming back from further away is drawn again once instead.
(PagerView as { defaultProps?: { offscreenPageLimit: number } }).defaultProps = { offscreenPageLimit: 1 };

let warmed = false;

// Every tab is drawn once behind the start screen: the first look at a tab (its chart, card images, the couple's
// picture) cost 60–150 ms frames in the middle of the first swipe to it. It turns the tabs by jumpTo: navigate also
// focuses the tabs in the stack and closed the screen a link had opened above them (a push's notifications).
function Warmup({ keys, start, go, onDone }: { keys: string[]; start: string; go: (key: string) => void; onDone: () => void }) {
  const latest = useRef({ keys, start, go, onDone });
  useEffect(() => {
    const { keys: all, start: home, go: open, onDone: done } = latest.current;
    const order = [...all.filter(key => key !== home), home];
    let step = 0, timer: ReturnType<typeof setTimeout>;
    const next = () => {
      if (step === order.length) { done(); return; }
      open(order[step++]);
      timer = setTimeout(next, 90);
    };
    timer = setTimeout(next, 0);
    return () => clearTimeout(timer);
  }, []);
  return null;
}

// The five screens turn like pages, right to left, with the site's bottom panel under them
export default function TabLayout() {
  const { t } = useApp();
  const { design } = useDesign();
  // the warm-up serves Android's GPU texture cache (docs/mobile-tech.md); on iOS a late pager event left the app on
  // the last tab it passed
  const [warming, setWarming] = useState(!warmed && Platform.OS === 'android');
  const [newReading] = useState(createNewReadingHost);
  const navigation = useNavigation();
  return <TabBarSlot.Provider value={<TopBar />}><NewReadingSlot.Provider value={newReading}><View style={{ flex: 1 }}><SwipeLock mode="gate" style={{ flex: 1 }}><TopTabs tabBarPosition="bottom"
    screenLayout={({ children }) => <SwipeLock mode="page" style={{ flex: 1 }}>{children}</SwipeLock>}
    screenOptions={{ swipeEnabled: true, lazy: true, lazyPreloadDistance: 4, animationEnabled: !warming }}
    tabBar={({ state, navigateToTab, emitter, position }) => <>{warming && <Warmup keys={state.routes.map(r => r.name)}
      start={state.routes[state.index].name} go={name => navigation.dispatch({ ...TabActions.jumpTo(name), target: tabsKey(navigation) })}
      onDone={() => { warmed = true; setWarming(false); }} />}
      <AppTabBar active={state.routes[state.index]?.name ?? null} position={position}
      onSelect={(name: TabName) => {
        const route = state.routes.find(r => r.name === name);
        if (!route) return;
        // a second press on the open tab brings its screen to the top (components/tabTop.ts)
        if (state.routes[state.index]?.key === route.key) emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        else navigateToTab(route.key);
      }} /></>}>
    <TopTabs.Screen name="index" options={{ title: t('Сегодня', 'Today') }} />
    <TopTabs.Screen name="matrix" options={{ title: t('Матрица', 'Matrix') }} />
    <TopTabs.Screen name="compatibility" options={{ title: t('Пара', 'Pair') }} />
    <TopTabs.Screen name="encyclopedia" options={{ title: t('Знания', 'Library') }} />
    {/* «Для вас» — the individual readings, gold as on the site's bottom panel; the account moved to the top bar */}
    <TopTabs.Screen name="individual" options={{ title: t('Для вас', 'For you') }} />
  </TopTabs>
  {warming && <View style={[StyleSheet.absoluteFill, { justifyContent: 'center', alignItems: 'center', gap: 24, backgroundColor: design.background }]}>
    <BrandLogo /><ActivityIndicator color={design.accent} />
  </View>}
  </SwipeLock>{!warming && <NewReadingFab host={newReading} inTabs />}</View></NewReadingSlot.Provider></TabBarSlot.Provider>;
}
