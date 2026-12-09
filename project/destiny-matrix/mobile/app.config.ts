import type { ConfigContext, ExpoConfig } from 'expo/config';

const APP_PAGES = ['/account', '/account/confirm', '/account/delete', '/login', '/register', '/forgot', '/reset', '/today',
  '/matrix', '/matrix/example', '/report', '/compatibility', '/individual', '/encyclopedia'];
const APP_SECTIONS = ['/matrices/', '/readings/', '/matrix/individual/', '/encyclopedia/'];

export default ({ config }: ConfigContext): ExpoConfig => {
  const base = process.env.EXPO_PUBLIC_API_BASE ?? 'https://arcana-sense.com';
  const errorsDsn = process.env.EXPO_PUBLIC_ERRORS_DSN ?? '';
  const basic = process.env.EXPO_PUBLIC_API_BASIC ?? '';
  const localBase = process.env.ARCANA_MOBILE_LOCAL_BASE ?? 'http://192.168.0.95:3000';
  const testBasic = process.env.EXPO_PUBLIC_TEST_BASIC ?? '';
  const local = process.env.ARCANA_MOBILE_LOCAL === '1';
  // the RuStore pre-release (scripts/store-build.sh --prerelease): a store build that talks to the local stand by default
  const prerelease = process.env.ARCANA_MOBILE_PRERELEASE === '1';
  const channel = process.env.ARCANA_MOBILE_CHANNEL ?? (local ? 'test' : 'production');
  if (channel !== 'test' && channel !== 'production') throw new Error('ARCANA_MOBILE_CHANNEL is test or production');
  // AppMetrica counts people only: local and test builds send nothing
  const appmetricaKey = !local && !prerelease && channel === 'production' ? process.env.EXPO_PUBLIC_APPMETRICA_KEY ?? '' : '';
  if (appmetricaKey && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(appmetricaKey)) throw new Error('EXPO_PUBLIC_APPMETRICA_KEY must be the AppMetrica API key');
  // docs/mobile-requirements.md «Версии и обновления»: X.Y.Z is the native part and the updates' runtime,
  // the code only grows across both stores; JS updates add +N on top without a store
  const version = process.env.ARCANA_MOBILE_VERSION ?? '0.1.0';
  if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version)) throw new Error('ARCANA_MOBILE_VERSION must be X.Y.Z');
  const versionCode = Number(process.env.ARCANA_MOBILE_VERSION_CODE ?? '1');
  if (!Number.isInteger(versionCode) || versionCode < 1) throw new Error('ARCANA_MOBILE_VERSION_CODE must be a positive integer');
  const store = process.env.ARCANA_MOBILE_STORE ?? 'google';
  if (!['google', 'rustore', 'apple'].includes(store)) throw new Error('ARCANA_MOBILE_STORE is google, rustore or apple');
  const release = process.env.ARCANA_MOBILE_RELEASE ?? `mobile@${version}`;
  // VK ID Android application: VK returns the code to vk<id>://vk.ru/blank.html (api/app/vk_id.py)
  // docs/mobile-builds.md «Пуши»: one channel per build — RuStore's RuStore Push, the rest FCM; without the channel's
  // config (a RuStore project per signing key, Firebase's google-services.json) the build has no pushes
  // the App Store build: APNs, its sandbox for builds from Xcode and for local ones, production for TestFlight and the store
  const pushWanted = process.env.ARCANA_PUSH_PROVIDER ?? (store === 'rustore' ? 'rustore' : store === 'apple' ? 'apns' : 'fcm');
  if (!['rustore', 'fcm', 'apns', 'none'].includes(pushWanted)) throw new Error('ARCANA_PUSH_PROVIDER is rustore, fcm, apns or none');
  const rustoreProject = process.env.ARCANA_RUSTORE_PUSH_PROJECT ?? '';
  const fcmConfig = process.env.ARCANA_FCM_CONFIG ?? '';
  const push = (pushWanted === 'rustore' && rustoreProject) || (pushWanted === 'fcm' && fcmConfig) || (pushWanted === 'apns' && store === 'apple')
    ? pushWanted : 'none';
  const vkApp = process.env.ARCANA_VK_ID_ANDROID ?? '54915115';
  if (!/^[1-9]\d{0,19}$/.test(vkApp)) throw new Error('ARCANA_VK_ID_ANDROID must be a VK ID application id');
  if (!local && !prerelease && !base.startsWith('https://')) throw new Error('Release API requires HTTPS');
  const cleartext = local || (prerelease && base.startsWith('http://'));
  return {
    ...config,
    name: 'Arcana Sense', slug: 'arcana-sense', scheme: 'arcanasense',
    // RuStore wants the store title to match the label under the icon (docs/mobile-rustore.md «Карточка приложения»)
    locales: { ru: { android: { app_name: 'Arcana Sense: матрица судьбы' } }, en: { android: { app_name: 'Arcana Sense: Destiny Matrix' } } },
    version, runtimeVersion: version,
    updates: { url: `${base.replace(/\/+$/, '')}/api/mobile/updates/manifest`, enabled: true, checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0, codeSigningCertificate: './certs/certificate.pem',
      codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' },
      // a password-protected server answers 401 to the update check too. arcana-store: each store's build gets its own
      // updates (api/app/app_updates.py STORES); written into the build, it rides already on the first check after an install
      requestHeaders: { 'expo-channel-name': channel, 'arcana-store': store, ...(basic ? { Authorization: `Basic ${basic}` } : {}) } },
    ios: {
      ...config.ios, bundleIdentifier: 'com.arcanasense.app', supportsTablet: false, buildNumber: String(versionCode),
      infoPlist: { ...config.ios?.infoPlist, ITSAppUsesNonExemptEncryption: false,
        ...(cleartext ? { NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } } : {}) },
    },
    android: {
      ...config.android, allowBackup: false, versionCode, ...(push === 'fcm' ? { googleServicesFile: fcmConfig } : {}),
      // docs/mobile-rustore.md «Разрешения»: Expo's template and AppMetrica add these, the app needs none of them
      // (no advertising id); RuStore's build has no Google Play: neither its billing nor its install referrer
      blockedPermissions: ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE', 'com.google.android.gms.permission.AD_ID',
        ...(store === 'rustore' ? ['com.android.vending.BILLING', 'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE'] : [])],
      // App Links only for the site pages the app opens with its own screens (src/native/navigation.ts internalTarget);
      // the rest of the site stays in the browser. Android crosses every host with every path of one filter.
      intentFilters: [{ action: 'VIEW', autoVerify: true, category: ['BROWSABLE', 'DEFAULT'],
        data: [...['arcana-sense.com', 'arcana-sense.ru', 'test.arcana-sense.com'].map(host => ({ scheme: 'https', host })),
          ...['ru', 'en'].flatMap(locale => [
            ...APP_PAGES.map(page => ({ path: `/${locale}${page}` })),
            ...APP_SECTIONS.map(section => ({ pathPrefix: `/${locale}${section}` }))])],
      }, { action: 'VIEW', category: ['BROWSABLE', 'DEFAULT'], data: [{ scheme: `vk${vkApp}`, host: 'vk.ru' }] }],
    },
    // Android Google Credential Manager autolinks from the native dependency and
    // receives an explicit client ID from our API. The library's config plugin
    // configures Firebase files/iOS URL schemes, which this Android build does not use.
    plugins: [...(config.plugins ?? []).map(plugin => plugin === 'expo-build-properties'
      // GoogleSignIn's Swift pod AppCheckCore imports these two; as static libraries they need module maps
      ? ['expo-build-properties', { android: { usesCleartextTraffic: cleartext }, ios: { ccacheEnabled: local,
        extraPods: ['GoogleUtilities', 'RecaptchaInterop'].map(name => ({ name, modular_headers: true })) } }]
      : plugin), 'expo-web-browser', ...(store === 'rustore' ? [] : ['expo-iap']), ['@sentry/react-native', { disableAutoUpload: true }],
      ['./plugins/withNativeErrors', { dsn: errorsDsn, release, local }], './plugins/withBrandFonts',
      '@react-native-community/datetimepicker', './plugins/withDailyScheduler', './plugins/withFontScale', './plugins/withLaunchLink',
      ['./plugins/withPush', { provider: push, rustoreProject, apnsEnvironment: local || prerelease ? 'sandbox' : 'production' }],
      ...(store === 'apple' && local ? [['./plugins/withStoreKitTesting', { metroUrl: `http://10.0.2.2:${process.env.IOS_METRO_PORT ?? '8082'}` }]] : []),
      ['react-native-android-widget', { widgets: [{
        name: 'DailyTheme', label: 'Arcana Sense', description: 'Мой день · My day',
        minWidth: '250dp', minHeight: '140dp', targetCellWidth: 4, targetCellHeight: 2,
        resizeMode: 'horizontal|vertical', updatePeriodMillis: 1800000,
      }] }]] as ExpoConfig['plugins'],
    extra: { ...config.extra, apiBase: base.replace(/\/+$/, ''), local, prerelease,
      errorsDsn, release, basic, localBase, testBasic, store, channel, appmetricaKey,
    },
  };
};
