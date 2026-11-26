const test = require('node:test');
const assert = require('node:assert/strict');
const appConfig = require('../../app.config.ts').default;

const KEY = 'ac144f95-6b5c-45f8-8fff-b5e46375664f';
const BUILD_ENV = ['ARCANA_MOBILE_LOCAL', 'ARCANA_MOBILE_CHANNEL', 'ARCANA_MOBILE_STORE', 'EXPO_PUBLIC_API_BASE'];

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
