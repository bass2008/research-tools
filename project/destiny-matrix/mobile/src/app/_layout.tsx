import { Stack, useGlobalSearchParams, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native';
import { AppProvider, useApp } from '../state/AppState';
import { AppVisit } from '../state/AppVisit';
import { PushRegistration } from '../state/Push';
import { UpdatesWatcher } from '../state/UpdatesWatcher';
import { VersionGate } from '../state/VersionGate';
import { BillingProvider } from '../state/Billing';
import { Action, Body, Card, Heading, colors, fonts } from '../components/ui';
import { BrandLogo } from '../components/BrandArt';
import { LanguageChoice } from '../components/LanguageChoice';
import { reportError } from '../native/errors';
import { useDesign } from '../state/Design';
import { MeProvider, useMe } from '../state/Me';
import { DailyProvider } from '../daily/DailyProvider';
import { arcanumTitle } from '../daily/arcanumTitles';
import { ReminderProvider } from '../state/Reminder';
import { PeopleSync } from '../state/PeopleSync';
import { Prefetch } from '../state/Prefetch';
import { useScheme } from '../theme/scheme';
import { applyScheme, onSchemeChange } from '../theme/schemeSwitch';
import { listenForPerfCommands } from '../perf/PerformanceLogger';
import { overTabs } from '../native/tabs';
import { screenName, startAnalytics, track } from '../native/analytics';

// A start by a link (a push, a letter, the widget) built only its screen: the logo then drew all five tabs in one
// 230 ms frame. With the tabs under every screen they are drawn and warmed behind it while the app starts.
export const unstable_settings = { initialRouteName: '(tabs)' };

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportError(error), [error]);
  return <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 28, backgroundColor: colors.bg }}>
    <View style={{ alignItems: 'center' }}><BrandLogo /></View><Card><Heading>Не удалось открыть экран</Heading><Body muted>Unable to open this screen</Body>
      <Action title="Повторить / Retry" onPress={retry} /></Card>
  </View>;
}

// The palette remounts every screen: the old background covers it and fades away over the new one
function SchemeVeil() {
  const { design } = useDesign();
  const [veil, setVeil] = useState<string | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => onSchemeChange(next => {
    setVeil(design.background);
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 140, useNativeDriver: true }).start(() => {
      applyScheme(next);
      setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 260, useNativeDriver: true }).start(() => setVeil(null)), 90);
    });
  }), [design.background, opacity]);
  if (!veil) return null;
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: veil, opacity }]} />;
}

// a link's ?lang= switches the language; read apart, since the params change on every navigation and the whole
// navigator re-rendered with them
function LangParam() {
  const { setLocale } = useApp();
  const { lang } = useGlobalSearchParams<{ lang?: string }>();
  useEffect(() => { if (lang === 'ru' || lang === 'en') setLocale(lang); }, [lang, setLocale]);
  return null;
}

// the tab pager mounts its screens one after another at launch and the path flickers through them: a screen counts
// once it stays
function ScreenEvents() {
  const path = usePathname();
  useEffect(() => {
    const timer = setTimeout(() => track('screen', { path: screenName(path) }), 800);
    return () => clearTimeout(timer);
  }, [path]);
  return null;
}

function Navigation() {
  const { ready, storageError, t, locale, localeChosen } = useApp();
  const { design } = useDesign();
  const { ready: meReady } = useMe();
  // A new scheme remounts every screen: their style sheets are rebuilt from the other palette.
  const scheme = useScheme();
  if (!ready || !meReady) return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 24, backgroundColor: design.background }}><BrandLogo /><ActivityIndicator color={design.accent} /></View>;
  if (storageError) return <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 24, backgroundColor: colors.bg }}><BrandLogo /><Card><Text accessibilityRole="alert" style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 24, color: colors.error }}>{storageError}</Text></Card></View>;
  const titles: Record<string, string> = {
    settings: t('Настройки', 'Settings'), 'my-date': t('Моя дата', 'My birth date'), 'my-days': t('Мои дни', 'My days'),
    calculate: t('Новая матрица', 'New chart'), year: t('Год', 'Year'),
    report: t('Матрица', 'Matrix'), 'reading/[id]': t('Разбор', 'Reading'), 'individual-reading/[id]': t('Индивидуальный разбор', 'Individual reading'), 'pair-chapter': t('Разбор пары', 'Couple reading'),
    login: t('Вход', 'Sign in'), register: t('Регистрация', 'Create account'),
    forgot: t('Восстановление пароля', 'Reset password'), reset: t('Новый пароль', 'New password'),
    'account/confirm': t('Подтверждение', 'Confirmation'), 'mail-login': t('Вход', 'Sign in'), purchase: t('Полный разбор', 'Full reading'),
    buy: t('Купить', 'Buy'), payment: t('Оплата', 'Payment'),
    'encyclopedia/today': t('Тема дня', 'Today’s theme'),
    'encyclopedia/demo': t('Пример разбора', 'Sample reading'),
    'encyclopedia/reading': t('Мой разбор', 'My reading'),
    'encyclopedia/year': t('Аркан года', 'Year arcanum'),
    'encyclopedia/[...path]': t('Знания', 'Library'), article: t('Знания', 'Library'),
    external: t('Ссылка', 'Link'), '+not-found': t('Экран не найден', 'Screen not found'),
  };
  const articleTitle = (path?: string | string[], group?: string) => {
    const parts = Array.isArray(path) ? path : path?.split('/').filter(Boolean) ?? [];
    const category = parts[0] === 'encyclopedia' ? parts.slice(1) : parts;
    if (category[0] === 'arcanum' && /^([1-9]|1[0-9]|2[0-2])$/.test(category[1] ?? '')) {
      return `${category[1]} · ${arcanumTitle(locale, Number(category[1]))}`;
    }
    // the two «Знания» tiles open one route by group: the screen is titled like its tile
    if (category[0] === 'position' && group === 'razdely') return t('Разделы отчёта', 'Sections of the reading');
    if (category[0] === 'position' && group === 'tochki') return t('Позиции карты', 'Positions of the chart');
    const names: Record<string, string> = {
      arcanum: t('Арканы', 'Arcana'), position: t('Позиции карты', 'Positions of the chart'),
      chakra: t('Чакры', 'Chakras'),
      'karmic-tail': t('Кармический хвост', 'Karmic tail'), compatibility: t('Совместимость', 'Compatibility'),
      year: t('Аркан года', 'Year arcanum'), support: t('Поддержка', 'Support'),
      contacts: t('Контакты', 'Contact'), privacy: t('Конфиденциальность', 'Privacy'),
      terms: t('Условия', 'Terms'), refund: t('Возврат', 'Refunds'),
    };
    return names[category[0]] ?? t('Статья', 'Article');
  };
  return <><StatusBar style="dark" /><LangParam /><ScreenEvents />
    <Stack key={scheme} screenOptions={({ route }) => ({ title: ['article', 'encyclopedia/[...path]'].includes(route.name)
      ? articleTitle((route.params as { path?: string | string[] } | undefined)?.path, (route.params as { group?: string } | undefined)?.group)
      : titles[route.name] ?? '', headerTintColor: design.chromeInk,
      headerTitleStyle: { fontFamily: fonts.display, fontSize: 20 }, headerBackButtonDisplayMode: 'minimal',
      animation: 'ios_from_right', presentation: 'card',
      headerStyle: { backgroundColor: design.chrome }, headerShadowVisible: false,
      statusBarStyle: 'dark',
      contentStyle: { backgroundColor: design.background },
    })}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      {/* the cabinet carries the tabs' top bar: the palette and «Купить» stay at hand */}
      <Stack.Screen name="account/index" options={args => ({ headerShown: false, ...overTabs(args) })} />
      <Stack.Screen name="encyclopedia/[...path]" options={overTabs} />
      <Stack.Screen name="article" options={overTabs} />
    </Stack>
    {/* over the navigator, not instead of it: a first launch from a link keeps its screen, and its ?lang= is the choice */}
    {!localeChosen && <View style={StyleSheet.absoluteFill}><LanguageChoice /></View>}
    <SchemeVeil />
  </>;

}
export default function Layout() {
  useEffect(() => { startAnalytics(); return listenForPerfCommands(); }, []);
  return <SafeAreaProvider><AppProvider><PeopleSync /><AppVisit /><PushRegistration /><Prefetch /><MeProvider><DailyProvider><ReminderProvider>
    <BillingProvider><Navigation /><VersionGate /><UpdatesWatcher /></BillingProvider>
  </ReminderProvider></DailyProvider></MeProvider></AppProvider></SafeAreaProvider>;
}
