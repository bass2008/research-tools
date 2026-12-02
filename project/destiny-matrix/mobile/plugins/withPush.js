const { withAndroidManifest, withEntitlementsPlist, withGradleProperties, withInfoPlist, withProjectBuildGradle } = require('expo/config-plugins');

const REPO = 'https://nexus-external.rustore.ru/repository/maven-rustore-exposed/';
const PROVIDERS = ['rustore', 'fcm', 'apns', 'none'];

function addRepository(gradle) {
  if (gradle.includes(REPO)) return gradle;
  const anchor = /allprojects\s*\{\s*repositories\s*\{/;
  if (!anchor.test(gradle)) throw new Error('Cannot locate allprojects.repositories for the RuStore Push repository');
  return gradle.replace(anchor, match => `${match}\n    maven { url = uri('${REPO}') }`);
}

// modules/arcana-push/android/build.gradle takes the SDK and the sources of this channel only
function setProvider(properties, provider) {
  const rest = properties.filter(item => !(item.type === 'property' && item.key === 'arcanaPushProvider'));
  return [...rest, { type: 'property', key: 'arcanaPushProvider', value: provider }];
}

// RuStore's SDK starts itself from project_id and draws the notification itself; FCM gets its token only after
// sign-in (src/state/Push.tsx), not at every launch of a guest
function setMeta(app, provider, project) {
  const rustore = provider === 'rustore';
  const keys = {
    'ru.rustore.sdk.pushclient.project_id': rustore ? { 'android:value': project } : null,
    'ru.rustore.sdk.pushclient.default_notification_icon': rustore ? { 'android:resource': '@drawable/ic_daily_notification' } : null,
    'ru.rustore.sdk.pushclient.default_notification_channel_id': rustore ? { 'android:value': 'account' } : null,
    firebase_messaging_auto_init_enabled: provider === 'fcm' ? { 'android:value': 'false' } : null,
  };
  app['meta-data'] = (app['meta-data'] ?? []).filter(item => !(item.$['android:name'] in keys));
  for (const [name, value] of Object.entries(keys)) if (value) app['meta-data'].push({ $: { 'android:name': name, ...value } });
  return app;
}

// modules/arcana-push/ios reads the APNs environment from Info.plist; the entitlement must match the signing profile
function setApns(plist, entitlements, environment) {
  if (environment) {
    plist.ArcanaPushEnvironment = environment;
    entitlements['aps-environment'] = environment === 'production' ? 'production' : 'development';
  } else {
    delete plist.ArcanaPushEnvironment;
    delete entitlements['aps-environment'];
  }
}

module.exports = function withPush(config, { provider = 'none', rustoreProject = '', apnsEnvironment = 'production' } = {}) {
  if (!PROVIDERS.includes(provider)) throw new Error(`Push provider is rustore, fcm, apns or none, not ${provider}`);
  if (!['sandbox', 'production'].includes(apnsEnvironment)) throw new Error('The APNs environment is sandbox or production');
  const apns = provider === 'apns' ? apnsEnvironment : null;
  config = withInfoPlist(config, mod => {
    setApns(mod.modResults, {}, apns);
    return mod;
  });
  config = withEntitlementsPlist(config, mod => {
    setApns({}, mod.modResults, apns);
    return mod;
  });
  // APNs is iOS only: an Android build of the same config has no channel
  if (provider === 'apns') provider = 'none';
  if (provider === 'rustore' && !/^[A-Za-z0-9_-]{8,64}$/.test(rustoreProject)) throw new Error('ARCANA_RUSTORE_PUSH_PROJECT must be a RuStore push project ID');
  config = withGradleProperties(config, mod => {
    mod.modResults = setProvider(mod.modResults, provider);
    return mod;
  });
  if (provider === 'rustore') config = withProjectBuildGradle(config, mod => {
    mod.modResults.contents = addRepository(mod.modResults.contents);
    return mod;
  });
  return withAndroidManifest(config, mod => {
    setMeta(mod.modResults.manifest.application[0], provider, rustoreProject);
    return mod;
  });
};
module.exports.addRepository = addRepository;
module.exports.setProvider = setProvider;
module.exports.setMeta = setMeta;
module.exports.setApns = setApns;
