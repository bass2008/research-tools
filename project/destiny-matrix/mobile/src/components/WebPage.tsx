import { useCallback, useContext, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { APP_PAYS_TBANK, PAYMENT_MESSAGE } from '@/lib/inApp';
import * as WebBrowser from 'expo-web-browser';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useApp } from '../state/AppState';
import { basicFor } from '../native/stands';
import { useNavigate } from './AppLink';
import { LEGAL } from '../native/navigation';
import { colors, RemoteStatus } from './ui';
import { offlineText } from '../native/http';
import { track } from '../native/analytics';
import { config } from '../native/config';

// Contract with the site (web/lib/inApp.ts): the marker hides the site's bars, the scheme brings the
// buyer back from the bank.
// a RuStore build pays by T-Bank: the site's payment form reads it from here (docs/mobile-builds.md, «оплата»)
const appUa = () => `ArcanaSenseApp/1${config.store === 'rustore' ? ` ${APP_PAYS_TBANK}` : ''}`;
const RETURN = 'arcanasense://pay';

// The pages the app shows as the site draws them; every other link of the site opens its own screen.
export function inWindow(path: string) {
  return LEGAL.includes(path) || /^\/individual(\/|$)/.test(path) || /^\/matrix\/individual(-example)?\//.test(path)
    || /^\/pay(\/|$)/.test(path) && !/^\/pay\/(done|fail)/.test(path);
}

const sitePage = (url: URL) => url.pathname.replace(/^\/(ru|en)(?=\/|$)/, '') || '/';

export function paymentRoute(back: string): string {
  const url = new URL(back);
  const order = url.searchParams.get('order');
  const outcome = url.pathname.replace(/^\/+/, '') === 'fail' ? 'fail' : 'done';
  return order ? `/payment?order=${encodeURIComponent(order)}&outcome=${outcome}` : '/payment?latest=1';
}

// a stack screen keeps the page above the system navigation, as Page does; in a tab the tab bar owns that edge
export function WebPage({ path, bottomInset = true }: { path: string; bottomInset?: boolean }) {
  const { base, locale, session } = useApp();
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const navigate = useNavigate();
  const web = useRef<WebView<object>>(null);
  const back = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const origin = new URL(base).origin;
  const basic = basicFor(base);
  const credential = basic ? atob(basic).split(':') : null;

  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!back.current) return false;
      web.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, []));

  const pay = useCallback(async (url: string) => {
    track('bank_opened');
    const result = await WebBrowser.openAuthSessionAsync(url, RETURN);
    // the deep link of a successful return is routed by the app itself (+native-intent)
    if (result.type !== 'success') { track('bank_closed'); router.push('/payment?latest=1' as Href); }
    web.current?.reload();
  }, []);

  const leave = useCallback((url: URL, page: string) => {
    if (/^\/pay\/(done|fail)$/.test(page)) router.push(paymentRoute(`arcanasense://pay/${page.slice(5)}${url.search}`) as Href);
    // the app's router knows the site by its public address, whatever server this build talks to
    else void navigate(`https://arcana-sense.com${url.pathname}${url.search}${url.hash}`).catch(() => WebBrowser.openBrowserAsync(url.href));
  }, [navigate]);

  const decide = useCallback((req: WebViewNavigation & { isTopFrame?: boolean }) => {
    let url: URL;
    try { url = new URL(req.url); } catch { return false; }
    if (req.isTopFrame === false || ['about:', 'data:', 'blob:'].includes(url.protocol)) return true;
    if (url.origin === origin) {
      if (url.pathname === '/api/mobile/web-session') return true;
      const page = sitePage(url);
      if (inWindow(page) && !url.pathname.startsWith('/api/')) return true;
      leave(url, page);
      return false;
    }
    if (['mailto:', 'tel:'].includes(url.protocol)) void Linking.openURL(url.href);
    else if (['http:', 'https:'].includes(url.protocol)) void WebBrowser.openBrowserAsync(url.href);
    return false;
  }, [origin, leave]);

  // the site hands over its payment link (web/lib/inApp.ts goToPayment): the bank opens as a payment whatever its domain
  const message = useCallback((event: WebViewMessageEvent) => {
    let data: unknown;
    try { data = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (!data || typeof data !== 'object' || (data as { type?: unknown }).type !== PAYMENT_MESSAGE) return;
    let sender: URL, bank: URL;
    try { sender = new URL(event.nativeEvent.url); bank = new URL(String((data as { url?: unknown }).url)); } catch { return; }
    // a bank is https; a local build also takes the stand's fake bank on the home network (compose/scripts/fake-tbank.py)
    if (sender.origin !== origin || !(bank.protocol === 'https:' || config.local && bank.protocol === 'http:')) return;
    void pay(bank.href);
  }, [origin, pay]);

  // A link of the site that moves without a load (Next.js history.pushState) never reaches `decide` on Android: the
  // site's own reading page opened inside «Купить». The window steps back and the app opens its screen instead.
  const left = useRef('');
  const moved = useCallback((state: WebViewNavigation) => {
    back.current = state.canGoBack;
    let url: URL;
    try { url = new URL(state.url); } catch { return; }
    const page = sitePage(url);
    if (url.origin !== origin || url.pathname.startsWith('/api/') || inWindow(page)) { left.current = ''; return; }
    if (left.current === state.url) return;
    left.current = state.url;
    if (state.canGoBack) web.current?.goBack();
    leave(url, page);
  }, [origin, leave]);

  const entry = `${base}/api/mobile/web-session?next=${encodeURIComponent(`/${locale}${path}`)}`;
  return <View style={[s.fill, bottomInset && { paddingBottom: bottom }]}>
    <WebView<object> key={`${session?.token ?? 'guest'}:${locale}:${path}`} ref={web} style={s.fill}
      source={{ uri: entry, headers: session?.token ? { 'X-Arcana-Session': session.token } : {} }}
      applicationNameForUserAgent={appUa()} originWhitelist={['*']} setSupportMultipleWindows={false}
      thirdPartyCookiesEnabled sharedCookiesEnabled domStorageEnabled javaScriptEnabled
      basicAuthCredential={credential ? { username: credential[0], password: credential.slice(1).join(':') } : undefined}
      onShouldStartLoadWithRequest={decide}
      onNavigationStateChange={moved}
      onMessage={message}
      onLoadEnd={() => setLoaded(true)}
      renderError={() => <View style={s.error}><RemoteStatus loading={false} error={offlineText(locale)} reload={() => web.current?.reload()} /></View>} />
    {!loaded && <View style={s.cover}><ActivityIndicator color={colors.teal} size="large" /></View>}
  </View>;
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#eef2f4' },
  cover: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#eef2f4' },
  error: { ...StyleSheet.absoluteFill, justifyContent: 'center', padding: 16, backgroundColor: '#eef2f4' },
});
