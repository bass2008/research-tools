const test = require('node:test');
const assert = require('node:assert/strict');
const withPush = require('../withPush');
const { addRepository, setProvider, setMeta } = withPush;

const gradle = `allprojects {
  repositories {
    google()
    mavenCentral()
  }
}`;
const meta = app => Object.fromEntries(app['meta-data'].map(m => [m.$['android:name'], m.$['android:value'] ?? m.$['android:resource']]));

test('the RuStore repository joins every project once per prebuild; a template without the block fails the build', () => {
  const once = addRepository(gradle);
  assert.equal(addRepository(once), once);
  assert.match(once, /repositories \{\n {4}maven \{ url = uri\('https:\/\/nexus-external\.rustore\.ru\/repository\/maven-rustore-exposed\/'\) \}/);
  assert.throws(() => addRepository('buildscript {}'), /Cannot locate/);
});

test('the module gets one channel per build, the last prebuild wins', () => {
  const once = setProvider([{ type: 'property', key: 'hermesEnabled', value: 'true' }], 'rustore');
  assert.deepEqual(setProvider(once, 'fcm'), [{ type: 'property', key: 'hermesEnabled', value: 'true' },
    { type: 'property', key: 'arcanaPushProvider', value: 'fcm' }]);
});

test('RuStore starts its SDK from the project; FCM waits for the sign-in; a build without pushes keeps no keys', () => {
  const app = setMeta({ 'meta-data': [{ $: { 'android:name': 'ru.rustore.sdk.pushclient.project_id', 'android:value': 'old' } }] },
    'rustore', 'Abc123_projectXYZ');
  assert.deepEqual(meta(app), {
    'ru.rustore.sdk.pushclient.project_id': 'Abc123_projectXYZ',
    'ru.rustore.sdk.pushclient.default_notification_icon': '@drawable/ic_daily_notification',
    'ru.rustore.sdk.pushclient.default_notification_channel_id': 'account',
  });
  assert.deepEqual(meta(setMeta(app, 'fcm', '')), { firebase_messaging_auto_init_enabled: 'false' });
  assert.deepEqual(meta(setMeta(app, 'none', '')), {});
});

test('an unknown channel or a RuStore build without its project stops the build', () => {
  assert.throws(() => withPush({}, { provider: 'huawei' }), /rustore, fcm, apns or none/);
  assert.throws(() => withPush({}, { provider: 'rustore', rustoreProject: '' }), /RuStore push project ID/);
});

test('APNs: the environment goes to Info.plist for the module and to the entitlement; other channels remove both', () => {
  const { setApns } = withPush;
  const plist = {}, entitlements = {};
  setApns(plist, entitlements, 'sandbox');
  assert.deepEqual([plist.ArcanaPushEnvironment, entitlements['aps-environment']], ['sandbox', 'development']);
  setApns(plist, entitlements, 'production');
  assert.deepEqual([plist.ArcanaPushEnvironment, entitlements['aps-environment']], ['production', 'production']);
  setApns(plist, entitlements, null);
  assert.deepEqual([plist, entitlements], [{}, {}]);
  assert.throws(() => withPush({}, { provider: 'apns', apnsEnvironment: 'staging' }), /sandbox or production/);
});
