import { Tabs } from 'expo-router';
import { useApp } from '../../state/AppState';
import { colors, fonts } from '../../components/ui';
import { Icon, type IconName } from '../../components/BrandArt';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDesign } from '../../state/Design';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import { lux } from '../../components/lux/palette';
import * as Haptics from 'expo-haptics';
import { c } from '../../theme/scheme';
import { refreshUnread } from '../../state/unread';
import { TabBarSlot } from '../../components/tabBarSlot';
import { TopBar } from '../../components/TopBar';

// the site's bottom panel keeps «Для вас» gold in every state (.bottomnav a.bn-ind); raw colours stay gold in the light scheme too
const SITE_GOLD = '#94721c', SITE_GOLD_ON = '#7d5e12';

export default function TabLayout() {
  const { t } = useApp();
  const { design } = useDesign();
  const insets = useSafeAreaInsets();
  const icons: Record<string, IconName> = { index: 'year', matrix: 'matrix', compatibility: 'pair', encyclopedia: 'book', individual: 'star' };
  return <TabBarSlot.Provider value={<TopBar />}><Tabs screenListeners={{ tabPress: () => { refreshUnread(); void Promise.resolve().then(() => Haptics.selectionAsync()).catch(() => {}); } }}
    screenOptions={({ route }) => ({
    headerShown: false, tabBarHideOnKeyboard: true,
    tabBarActiveTintColor: lux.goldDark, tabBarInactiveTintColor: colors.muted,
    tabBarIcon: ({ color: tint, focused }) => { const color = route.name === 'individual' ? focused ? SITE_GOLD_ON : SITE_GOLD : tint; return <View style={{ width: 48, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      {focused && <LinearGradient colors={[c('#ead6a770'), c('#fffaf000')]}
        style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />}
      <Icon name={icons[route.name] ?? 'matrix'} color={color} size={22} />
      {focused && <View style={{ position: 'absolute', bottom: -4, height: 3, width: 14, borderRadius: 2, backgroundColor: route.name === 'individual' ? SITE_GOLD : lux.gold }} />}
    </View>; },
    // the bar applies the focused screen's tint to every button, so the gold of one tab is drawn here, per button
    tabBarLabel: ({ color, focused, children }) => <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 10, marginTop: 5,
      color: route.name === 'individual' ? focused ? SITE_GOLD_ON : SITE_GOLD : color }}>{children}</Text>,
    tabBarBackground: () => <LinearGradient colors={[c('#fffdf6'), c('#f1e5cc')]} style={StyleSheet.absoluteFill}>
      <LinearGradient colors={[c('#ac812920'), c('#b18c42'), c('#f3e1ac'), c('#b18c42'), c('#ac812920')]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 1 }} />
    </LinearGradient>,
    tabBarStyle: { backgroundColor: design.chrome, borderTopWidth: 0, height: 66 + insets.bottom,
      paddingTop: 8, paddingBottom: Math.max(7, insets.bottom), elevation: 0,
      boxShadow: c('0 -4px 18px #674b1714') },
  })}>
    <Tabs.Screen name="index" options={{ title: t('Сегодня', 'Today'), tabBarButtonTestID: 'tab-today' }} />
    <Tabs.Screen name="matrix" options={{ title: t('Матрица', 'Matrix'), tabBarButtonTestID: 'tab-matrix', lazy: false }} />
    <Tabs.Screen name="compatibility" options={{ title: t('Пара', 'Pair'), tabBarButtonTestID: 'tab-pair' }} />
    <Tabs.Screen name="encyclopedia" options={{ title: t('Знания', 'Library'), tabBarButtonTestID: 'tab-library' }} />
    {/* «Для вас» — the individual readings, gold as on the site's bottom panel; the account moved to the top bar */}
    <Tabs.Screen name="individual" options={{ title: t('Для вас', 'For you'), tabBarButtonTestID: 'tab-individual' }} />
  </Tabs></TabBarSlot.Provider>;
}
