import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useApp } from '../state/AppState';
import { useDesign } from '../state/Design';
import { refreshUnread } from '../state/unread';
import { Icon, type IconName } from './BrandArt';
import { colors, fonts } from './ui';
import { lux } from './lux/palette';
import { c } from '../theme/scheme';
import { TAB_BAR_HEIGHT } from './tabBarHeight';

export const TABS = ['index', 'matrix', 'compatibility', 'encyclopedia', 'individual'] as const;
export type TabName = typeof TABS[number];
export const tabHref = (name: TabName) => (name === 'index' ? '/' : `/${name}`);
const ICONS: Record<TabName, IconName> = { index: 'year', matrix: 'matrix', compatibility: 'pair', encyclopedia: 'book', individual: 'star' };
const IDS: Record<TabName, string> = { index: 'tab-today', matrix: 'tab-matrix', compatibility: 'tab-pair', encyclopedia: 'tab-library', individual: 'tab-individual' };
// the site's bottom panel keeps «Для вас» gold in every state (.bottomnav a.bn-ind); raw colours stay gold in the light scheme too
const SITE_GOLD = '#94721c', SITE_GOLD_ON = '#7d5e12';

// The five buttons of the app, on the tabs and on screens above them (the account)
export function AppTabBar({ active, onSelect, position }: {
  active: string | null; onSelect: (name: TabName) => void; position?: Animated.AnimatedInterpolation<number>;
}) {
  const { t } = useApp();
  const { design } = useDesign();
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const [keyboard, setKeyboard] = useState(false);
  const [passing, follow] = usePassing(active, position);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (keyboard) return null;
  const lit = passing ?? active;
  const titles: Record<TabName, string> = { index: t('Сегодня', 'Today'), matrix: t('Матрица', 'Matrix'), compatibility: t('Пара', 'Pair'),
    encyclopedia: t('Знания', 'Library'), individual: t('Для вас', 'For you') };
  return <View testID="app-tab-bar" style={[s.bar, { backgroundColor: design.chrome, height: TAB_BAR_HEIGHT + bottom, paddingBottom: Math.max(7, bottom) }]}>
    {follow}
    <LinearGradient colors={[c('#fffdf6'), c('#f1e5cc')]} style={StyleSheet.absoluteFill}>
      <LinearGradient colors={[c('#ac812920'), c('#b18c42'), c('#f3e1ac'), c('#b18c42'), c('#ac812920')]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 1 }} />
    </LinearGradient>
    {TABS.map(name => {
      const focused = lit === name, gold = name === 'individual';
      const color = gold ? (focused ? SITE_GOLD_ON : SITE_GOLD) : focused ? lux.goldDark : colors.muted;
      return <Pressable key={name} testID={IDS[name]} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={titles[name]}
        style={s.button} onPress={() => {
          refreshUnread();
          void Promise.resolve().then(() => Haptics.selectionAsync()).catch(() => {});
          onSelect(name);
        }}>
        <View style={s.icon}>
          {focused && <LinearGradient colors={[c('#ead6a770'), c('#fffaf000')]} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />}
          <Icon name={ICONS[name]} color={color} size={22} />
          {focused && <View style={[s.mark, { backgroundColor: gold ? SITE_GOLD : lux.gold }]} />}
        </View>
        <Text numberOfLines={1} style={[s.label, { color }]}>{titles[name]}</Text>
      </Pressable>;
    })}
  </View>;
}

// The navigator changes its tab only when a swipe has settled, so the panel lit the new tab at the very end. While
// a swipe goes, the tab under more than half of the screen is lit; a press lights its tab at once, and the pages it
// flies past on the way are not.
function usePassing(active: string | null, position?: Animated.AnimatedInterpolation<number>) {
  const start = TABS.indexOf(active as TabName);
  const [passing, setPassing] = useState<{ tab: TabName; from: string | null } | null>(null);
  const now = useRef({ active, at: start, last: start, jumping: false });
  useEffect(() => {
    const at = TABS.indexOf(active as TabName);
    now.current = { ...now.current, active, at, jumping: Math.abs(now.current.last - at) > 0.01 };
  }, [active]);
  useEffect(() => {
    if (!position) return;
    const id = position.addListener(({ value }) => {
      const state = now.current;
      state.last = value;
      if (state.jumping) { if (Math.abs(value - state.at) < 0.01) state.jumping = false; return; }
      const near = Math.round(value);
      if (near < 0 || near >= TABS.length) return;
      setPassing(near === state.at ? null : { tab: TABS[near], from: state.active });
    });
    return () => position.removeListener(id);
  }, [position]);
  // the pager drives its position natively; JS hears it only while the value is bound to something on screen
  const bound = useMemo(() => position?.interpolate({ inputRange: [0, 1], outputRange: [0, 0] }), [position]);
  const follow = bound ? <Animated.View pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1, opacity: bound }} /> : null;
  return [passing && passing.from === active ? passing.tab : null, follow] as const;
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', paddingTop: 8, boxShadow: '0 -4px 18px #674b1714' },
  button: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  icon: { width: 48, height: 30, alignItems: 'center', justifyContent: 'center' },
  mark: { position: 'absolute', bottom: -4, height: 3, width: 14, borderRadius: 2 },
  label: { fontFamily: fonts.bold, fontSize: 10, marginTop: 5 },
});
