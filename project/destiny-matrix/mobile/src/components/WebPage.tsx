import { useCallback, useContext, useRef, useState } from 'react';
import { report } from '../native/report';
import { ActivityIndicator, Alert, BackHandler, Linking, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { APP_PAYS_APPLE, APP_PAYS_GOOGLE, APP_PAYS_TBANK, PAYMENT_MESSAGE, STORE_ORDER_MESSAGE, type StoreOrder } from '@/lib/inApp';
import { STORE_PRICES_EVENT, STORE_PRICES_REQUEST } from '@/lib/storePrices';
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
import { useBilling } from '../state/Billing';

// Contract with the site (web/lib/inApp.ts): the marker hides the site's bars, the scheme brings the
// buyer back from the bank.
// a RuStore build pays by T-Bank: the site's payment form reads it from here (docs/mobile-builds.md, «оплата»); a Google
// build outside Russia pays through Google Play and the App Store build through the App Store only (3.1.1): the site's
// individual order comes back to the app (payInStore)
const appUa = (google: boolean) => `ArcanaSenseApp/1${config.store === 'rustore' ? ` ${APP_PAYS_TBANK}`
  : config.store === 'apple' ? ` ${APP_PAYS_APPLE}` : google ? ` ${APP_PAYS_GOOGLE}` : ''}`;
const isStoreOrder = (v: unknown): v is StoreOrder => !!v && typeof v === 'object' && ['order_id', 'product_id', 'obfuscated_account_id', 'obfuscated_profile_id']
  .every(key => typeof (v as Record<string, unknown>)[key] === 'string') && /^individual_[1-9][0-9]{0,5}$/.test((v as StoreOrder).product_id);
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
  const { base, locale, session, t } = useApp();
  // the Google build's window is Google Play's unless Google Play's Russian profile pays through T-Bank: a failed or
  // pending store never turns it into the bank's
  const billing = useBilling(), google = config.store === 'google' ? billing.channel !== 'tbank' : billing.channel === 'google';
  const { purchaseOrder, storePrices } = billing;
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
    if (!data || typeof data !== 'object') return;
    const type = (data as { type?: unknown }).type;
    if (type === STORE_PRICES_REQUEST) {
      const skus = (data as { skus?: unknown }).skus;
      let sender: URL;
      try { sender = new URL(event.nativeEvent.url); } catch { return; }
      if (sender.origin !== origin || !Array.isArray(skus) || skus.length > 100 || !skus.every(s => typeof s === 'string')) return;
      // the landing shows the store's prices of its order totals: they go into the page, which redraws on the event
      void storePrices(skus as string[]).then(prices => web.current?.injectJavaScript(`window.__arcanaStorePrices=Object.assign(`
        + `window.__arcanaStorePrices||{},${JSON.stringify(prices)});window.dispatchEvent(new Event('${STORE_PRICES_EVENT}'));true;`))
        // without them the Google build's individual order page shows no store prices
        .catch(() => report('StorePricesFailed', 'individual', 'store_prices'));
      return;
    }
    if (type === STORE_ORDER_MESSAGE) {
      const order = (data as { order?: unknown }).order;
      let sender: URL;
      try { sender = new URL(event.nativeEvent.url); } catch { return; }
      if (sender.origin !== origin || !isStoreOrder(order)) return;
      purchaseOrder(order).catch(e => Alert.alert(t('Оплата не прошла', 'Payment failed'), e instanceof Error ? e.message : String(e)));
      return;
    }
    if (type !== PAYMENT_MESSAGE) return;
    let sender: URL, bank: URL;
    try { sender = new URL(event.nativeEvent.url); bank = new URL(String((data as { url?: unknown }).url)); } catch { return; }
    // a bank is https; a local build also takes the stand's fake bank on the home network (compose/scripts/fake-tbank.py)
    if (sender.origin !== origin || !(bank.protocol === 'https:' || config.local && bank.protocol === 'http:')) return;
    void pay(bank.href);
  }, [origin, pay, purchaseOrder, storePrices, t]);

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
    <WebView<object> key={`${session?.token ?? 'guest'}:${locale}:${path}:${google}`} ref={web} style={s.fill}
      source={{ uri: entry, headers: session?.token ? { 'X-Arcana-Session': session.token } : {} }}
      applicationNameForUserAgent={appUa(google)} originWhitelist={['*']} setSupportMultipleWindows={false}
      thirdPartyCookiesEnabled sharedCookiesEnabled domStorageEnabled javaScriptEnabled
      basicAuthCredential={credential ? { username: credential[0], password: credential.slice(1).join(':') } : undefined}
      onShouldStartLoadWithRequest={decide}
      onNavigationStateChange={moved}
      onMessage={message}
      onLoadEnd={() => setLoaded(true)}
      onError={event => reportPage('Failed', String(event.nativeEvent.code))}
      onHttpError={event => { if (event.nativeEvent.statusCode >= 500) reportPage('Http', String(event.nativeEvent.statusCode)); }}
      renderError={() => <View style={s.error}><RemoteStatus loading={false} error={offlineText(locale)} reload={() => web.current?.reload()} /></View>} />
    {!loaded && <View style={s.cover}><ActivityIndicator color={colors.teal} size="large" /></View>}
  </View>;
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#eef2f4' },
  cover: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#eef2f4' },
  error: { ...StyleSheet.absoluteFill, justifyContent: 'center', padding: 16, backgroundColor: '#eef2f4' },
});

// the page did not load, so the site's own Hawk never started: the app tells it (payments in RuStore go through here)
function reportPage(kind: 'Failed' | 'Http', code: string) {
  try {
    (require('../native/errors') as typeof import('../native/errors')).reportError(
      new Error(`ArcanaWebPage${kind} ${code.replace(/[^0-9a-z_-]/gi, '_').toLowerCase().slice(0, 20)}`), 'web_page');
  } catch { /* quiet: the screen still offers a reload */ }
}
