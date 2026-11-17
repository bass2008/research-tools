import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, StyleSheet, View } from 'react-native';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import * as WebBrowser from 'expo-web-browser';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useApp } from '../state/AppState';
import { config } from '../native/config';
import { useNavigate } from './AppLink';
import { LEGAL } from '../native/navigation';
import { colors } from './ui';

// Contract with the site (web/lib/inApp.ts): the marker hides the site's bars, the scheme brings the
// buyer back from the bank.
const APP_UA = 'ArcanaSenseApp/1';
const RETURN = 'arcanasense://pay';
const BANK = /(^|\.)(tinkoff\.ru|tbank\.ru|nspk\.ru)$/;

// The pages the app shows as the site draws them; every other link of the site opens its own screen.
export function inWindow(path: string) {
  return LEGAL.includes(path) || /^\/individual(\/|$)/.test(path) || /^\/matrix\/individual(-example)?\//.test(path)
    || /^\/pay(\/|$)/.test(path) && !/^\/pay\/(done|fail)/.test(path);
}

export function paymentRoute(back: string): string {
  const url = new URL(back);
  const order = url.searchParams.get('order');
  const outcome = url.pathname.replace(/^\/+/, '') === 'fail' ? 'fail' : 'done';
  return order ? `/payment?order=${encodeURIComponent(order)}&outcome=${outcome}` : '/payment?latest=1';
}

export function WebPage({ path }: { path: string }) {
  const { base, locale, session } = useApp();
  const navigate = useNavigate();
  const web = useRef<WebView<object>>(null);
  const back = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const origin = new URL(base).origin;
  const credential = base === config.apiBase && config.basic ? atob(config.basic).split(':') : null;

  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!back.current) return false;
      web.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, []));

  const pay = useCallback(async (url: string) => {
    const result = await WebBrowser.openAuthSessionAsync(url, RETURN);
    // the deep link of a successful return is routed by the app itself (+native-intent)
    if (result.type !== 'success') router.push('/payment?latest=1' as Href);
    web.current?.reload();
  }, []);

  const decide = useCallback((req: WebViewNavigation & { isTopFrame?: boolean }) => {
    let url: URL;
    try { url = new URL(req.url); } catch { return false; }
    if (req.isTopFrame === false || ['about:', 'data:', 'blob:'].includes(url.protocol)) return true;
    if (url.origin === origin) {
      if (url.pathname === '/api/mobile/web-session') return true;
      const page = url.pathname.replace(/^\/(ru|en)(?=\/|$)/, '') || '/';
      if (/^\/pay\/(done|fail)$/.test(page)) {
        router.push(paymentRoute(`arcanasense://pay/${page.slice(5)}${url.search}`) as Href);
        return false;
      }
      if (inWindow(page) && !url.pathname.startsWith('/api/')) return true;
      // the app's router knows the site by its public address, whatever server this build talks to
      void navigate(`https://arcana-sense.com${url.pathname}${url.search}${url.hash}`).catch(() => WebBrowser.openBrowserAsync(url.href));
      return false;
    }
    if (url.protocol === 'https:' && BANK.test(url.hostname)) { void pay(url.href); return false; }
    if (['mailto:', 'tel:'].includes(url.protocol)) void Linking.openURL(url.href);
    else if (['http:', 'https:'].includes(url.protocol)) void WebBrowser.openBrowserAsync(url.href);
    return false;
  }, [origin, navigate, pay]);

  const entry = `${base}/api/mobile/web-session?next=${encodeURIComponent(`/${locale}${path}`)}`;
  return <View style={s.fill}>
    <WebView<object> key={`${session?.token ?? 'guest'}:${locale}:${path}`} ref={web} style={s.fill}
      source={{ uri: entry, headers: session?.token ? { 'X-Arcana-Session': session.token } : {} }}
      applicationNameForUserAgent={APP_UA} originWhitelist={['*']} setSupportMultipleWindows={false}
      thirdPartyCookiesEnabled sharedCookiesEnabled domStorageEnabled javaScriptEnabled
      basicAuthCredential={credential ? { username: credential[0], password: credential.slice(1).join(':') } : undefined}
      onShouldStartLoadWithRequest={decide}
      onNavigationStateChange={(state: WebViewNavigation) => { back.current = state.canGoBack; }}
      onLoadEnd={() => setLoaded(true)} />
    {!loaded && <View style={s.cover}><ActivityIndicator color={colors.teal} size="large" /></View>}
  </View>;
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#eef2f4' },
  cover: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#eef2f4' },
});
