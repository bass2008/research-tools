const test = require('node:test');
const assert = require('node:assert/strict');
const appConfig = require('../../app.config.ts').default;

const KEY = 'ac144f95-6b5c-45f8-8fff-b5e46375664f';
const BUILD_ENV = ['ARCANA_MOBILE_LOCAL', 'ARCANA_MOBILE_CHANNEL', 'ARCANA_MOBILE_STORE', 'EXPO_PUBLIC_API_BASE', 'ARCANA_MOBILE_PRERELEASE'];

function appmetricaKey(env) {
  const saved = { ...process.env };
  for (const name of BUILD_ENV) delete process.env[name];
  Object.assign(process.env, { EXPO_PUBLIC_APPMETRICA_KEY: KEY }, env);
  try { return appConfig({ config: {} }).extra.appmetricaKey; } finally { process.env = saved; }
}

for (const [name, env] of [
  ['a local build', { ARCANA_MOBILE_LOCAL: '1', EXPO_PUBLIC_API_BASE: 'http://192.168.0.95:3000' }],
  ['a local build on the production channel', { ARCANA_MOBILE_LOCAL: '1', ARCANA_MOBILE_CHANNEL: 'production', EXPO_PUBLIC_API_BASE: 'http://192.168.0.95:3000' }],
  ['a test build', { ARCANA_MOBILE_CHANNEL: 'test', EXPO_PUBLIC_API_BASE: 'https://test.arcana-sense.com' }],
  ['the RuStore pre-release, even given the key', { ARCANA_MOBILE_STORE: 'rustore', ARCANA_MOBILE_PRERELEASE: '1', EXPO_PUBLIC_API_BASE: 'http://192.168.0.95:3000' }],
]) {
  test(`${name} sends nothing to AppMetrica`, () => assert.equal(appmetricaKey(env), ''));
}

test('a store build sends to the production AppMetrica', () => {
  assert.equal(appmetricaKey({ ARCANA_MOBILE_STORE: 'rustore' }), KEY);
  assert.equal(appmetricaKey({}), KEY);
});

function build(env) {
  const saved = { ...process.env };
  for (const name of BUILD_ENV) delete process.env[name];
  Object.assign(process.env, env);
  try { return appConfig({ config: { plugins: [] } }); } finally { process.env = saved; }
}
const plugins = config => config.plugins.map(plugin => Array.isArray(plugin) ? plugin[0] : plugin);
const TEMPLATE = ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE',
  'com.google.android.gms.permission.AD_ID'];

test('the RuStore build has no Google Play: no billing plugin, its permissions blocked', () => {
  const rustore = build({ ARCANA_MOBILE_STORE: 'rustore' });
  assert.ok(!plugins(rustore).includes('expo-iap'));
  assert.deepEqual(rustore.android.blockedPermissions,
    [...TEMPLATE, 'com.android.vending.BILLING', 'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE']);
  assert.equal(rustore.extra.store, 'rustore');
});

test('the Google Play build keeps billing and blocks the template permissions and the advertising id', () => {
  const google = build({});
  assert.ok(plugins(google).includes('expo-iap'));
  assert.deepEqual(google.android.blockedPermissions, TEMPLATE);
});

const cleartext = config => config.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === 'expo-build-properties')[1].android.usesCleartextTraffic;

test('the RuStore pre-release talks to the local stand over plain HTTP; the release only over HTTPS', () => {
  const env = { ARCANA_MOBILE_STORE: 'rustore', EXPO_PUBLIC_API_BASE: 'http://192.168.0.95:3000' };
  const withProps = e => { const saved = { ...process.env }; for (const name of BUILD_ENV) delete process.env[name];
    Object.assign(process.env, e); try { return appConfig({ config: { plugins: ['expo-build-properties'] } }); } finally { process.env = saved; } };
  const pre = withProps({ ...env, ARCANA_MOBILE_PRERELEASE: '1' });
  assert.equal(pre.extra.apiBase, 'http://192.168.0.95:3000');
  assert.equal(pre.extra.local, false);
  assert.equal(cleartext(pre), true);
  assert.equal(cleartext(withProps({ ARCANA_MOBILE_STORE: 'rustore', ARCANA_MOBILE_PRERELEASE: '1', EXPO_PUBLIC_API_BASE: 'https://arcana-sense.com' })), false);
  assert.throws(() => withProps(env), /HTTPS/);
});

test('the App Store build: iPhone only, the same id as Android, pushes through APNs, StoreKit through expo-iap', () => {
  const apple = build({ ARCANA_MOBILE_STORE: 'apple' });
  assert.equal(apple.extra.store, 'apple');
  assert.equal(apple.ios.bundleIdentifier, 'com.arcanasense.app');
  assert.equal(apple.ios.supportsTablet, false);
  assert.equal(apple.ios.infoPlist.ITSAppUsesNonExemptEncryption, false);
  assert.ok(plugins(apple).includes('expo-iap'));
  const push = env => build({ ARCANA_MOBILE_STORE: 'apple', ...env }).plugins.find(plugin => Array.isArray(plugin) && plugin[0] === './plugins/withPush')[1];
  assert.deepEqual([push({}).provider, push({}).apnsEnvironment], ['apns', 'production']);
  assert.equal(push({ ARCANA_MOBILE_LOCAL: '1' }).apnsEnvironment, 'sandbox');
  assert.equal(push({ ARCANA_PUSH_PROVIDER: 'none' }).provider, 'none');
});

test('plain HTTP on iOS only where Android allows it: a local or HTTP pre-release build', () => {
  const ats = env => build({ ARCANA_MOBILE_STORE: 'apple', ...env }).ios.infoPlist.NSAppTransportSecurity;
  assert.deepEqual(ats({ ARCANA_MOBILE_LOCAL: '1', EXPO_PUBLIC_API_BASE: 'http://192.168.0.95:3000' }), { NSAllowsArbitraryLoads: true });
  assert.deepEqual(ats({ ARCANA_MOBILE_PRERELEASE: '1', EXPO_PUBLIC_API_BASE: 'http://192.168.0.95:3000' }), { NSAllowsArbitraryLoads: true });
  assert.equal(ats({}), undefined);
});

test('an unknown store stops the build', () => {
  assert.throws(() => build({ ARCANA_MOBILE_STORE: 'appstore' }), /google, rustore or apple/);
});

test('the StoreKit file is only for a local App Store build, run from Xcode on the laptop\'s Metro', () => {
  const storekit = env => build({ ARCANA_MOBILE_STORE: 'apple', ...env }).plugins.find(plugin => Array.isArray(plugin) && plugin[0] === './plugins/withStoreKitTesting');
  assert.equal(storekit({}), undefined);
  assert.deepEqual(storekit({ ARCANA_MOBILE_LOCAL: '1' })[1], { metroUrl: 'http://10.0.2.2:8082' });
  assert.equal(plugins(build({ ARCANA_MOBILE_LOCAL: '1' })).includes('./plugins/withStoreKitTesting'), false);
  const { addStoreKit } = require('../withStoreKitTesting');
  const scheme = '<Scheme>\n   <LaunchAction>\n   </LaunchAction>\n</Scheme>';
  const once = addStoreKit(scheme, '../../storekit/Arcana.storekit', ['--initialUrl', 'http://10.0.2.2:8082']);
  assert.match(once, /<StoreKitConfigurationFileReference identifier = "..\/..\/storekit\/Arcana.storekit">/);
  assert.match(once, /argument = "--initialUrl" isEnabled = "YES"/);
  assert.equal(addStoreKit(once, 'other', []), once);
});

test('every store build names its store in its update checks, so it gets only its own JS updates', () => {
  for (const store of ['rustore', 'google', 'apple']) {
    const config = build({ ARCANA_MOBILE_STORE: store });
    assert.equal(config.updates.requestHeaders['arcana-store'], store);
    assert.equal(config.updates.requestHeaders['expo-channel-name'], 'production');
  }
});
