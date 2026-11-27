import { useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { NavigationRouteContext } from 'expo-router/react-navigation';
import { useApp } from '../state/AppState';
import { useUnread } from '../state/unread';
import { BrandLogo, Icon } from './BrandArt';
import { PaletteSwitch } from './PaletteSwitch';
import { NyBuyBadge, NyGarland, NyHat } from './NewYear';
import { fonts } from './ui';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';
import { openTab } from '../native/tabs';
import { useWhyRender } from '../perf/PerformanceLogger';

// The site's phone header: the logo, the bell, «Кабинет» and «Купить» (docs/today-tab.md «Шапка»)
// The screen it stands on comes from its own route: the global address changes many times in every transition and
// re-rendered each copy of the bar (one per tab and the cabinet) 10–13 times per transition.
export function TopBar({ inAccount = false }: { inAccount?: boolean }) {
  useWhyRender('TopBar', { inAccount });
  const { t, session } = useApp();
  const unread = useUnread();
  const route = useContext(NavigationRouteContext);
  const go = (href: string) => router.push(href as Href);
  // «Купить» on the «Для вас» tab shows everything, the gold section too, as on the site's landing
  const buy = route?.name === 'individual' ? '/buy?for=all' : '/buy';
  return <View><View testID="top-bar" style={s.bar}>
    <Pressable testID="top-home" accessibilityRole="link" accessibilityLabel="Arcana Sense" onPress={() => openTab('/' as Href)} hitSlop={6}>
      <View><BrandLogo compact /><NyHat size={34} /></View>
    </Pressable>
    <View style={s.actions}>
      <PaletteSwitch />
      {!!session && <Pressable testID="top-bell" accessibilityRole="button" hitSlop={4}
        accessibilityLabel={t('Уведомления', 'Notifications') + (unread > 0 ? ` (${unread})` : '')}
        onPress={() => inAccount ? router.setParams({ tab: 'notifications' }) : go('/account?tab=notifications')} style={({ pressed }) => [s.bell, pressed && s.pressed]}>
        <Icon name="bell" color={lux.goldDark} size={22} />
        {unread > 0 && <View style={s.badge}><Text style={s.badgeText}>{unread > 9 ? '9+' : unread}</Text></View>}
      </Pressable>}
      {!session && <Pressable testID="top-login" accessibilityRole="link" onPress={() => go('/login')} hitSlop={4}
        style={({ pressed }) => [s.login, pressed && s.pressed]}><Text style={s.loginText}>{t('Войти', 'Sign in')}</Text></Pressable>}
      <Pressable testID="top-account" accessibilityRole="link" onPress={() => { if (!inAccount) go('/account'); }} style={({ pressed }) => [s.account, pressed && s.pressed]}>
        <Text style={s.accountText}>{t('Кабинет', 'Account')}</Text>
      </Pressable>
      <Pressable testID="top-buy" accessibilityRole="link" onPress={() => go(buy)} style={({ pressed }) => [s.buy, pressed && s.pressed]}>
        <Text style={s.buyText}>{t('Купить', 'Buy')}</Text>
        <NyBuyBadge />
      </Pressable>
    </View>
  </View><NyGarland /></View>;
}

const s = themed(() => StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 8 },
  actions: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  bell: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  login: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  loginText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: lux.teal },
  badge: { position: 'absolute', top: 6, right: 4, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: lux.teal, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 13, color: c('#ffffff') },
  account: { minHeight: 40, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: c('#c8ac70'),
    backgroundColor: c('#fffdf6'), alignItems: 'center', justifyContent: 'center' },
  accountText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: lux.ink },
  buy: { minHeight: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: lux.teal, alignItems: 'center', justifyContent: 'center' },
  buyText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: c('#ffffff') },
  pressed: { opacity: 0.7 },
}));
