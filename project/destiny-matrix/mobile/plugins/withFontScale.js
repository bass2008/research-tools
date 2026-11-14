const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

// A new system font size must not recreate the activity: after a recreation the router stayed
// unavailable, links on «Сегодня» did nothing and «Читать тему» closed the app.
module.exports = function withFontScale(config) {
  return withAndroidManifest(config, mod => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    const changes = (activity.$['android:configChanges'] ?? '').split('|').filter(Boolean);
    if (!changes.includes('fontScale')) activity.$['android:configChanges'] = [...changes, 'fontScale'].join('|');
    return mod;
  });
};
