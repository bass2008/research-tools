const { withMainActivity } = require('expo/config-plugins');

const START = '// @generated begin arcana-launch-link';
const END = '// @generated end arcana-launch-link';

// The bank returns to the app (arcanasense://pay/done) while Android brings back a killed app: the link comes in
// onNewIntent before React is up and its event is lost. Made the activity's intent, React reads it as the launch link.
function patchMainActivity(source, language) {
  if (language !== 'kt') throw new Error('The launch link needs a Kotlin MainActivity');
  const clean = source.replace(/\n[ \t]*\/\/ @generated begin arcana-launch-link[\s\S]*?\/\/ @generated end arcana-launch-link/g, '');
  if (/override fun onNewIntent\(/.test(clean)) throw new Error('MainActivity already handles onNewIntent: merge the launch link by hand');
  const anchor = /^class MainActivity : ReactActivity\(\) \{[ \t]*$/m;
  if (!anchor.test(clean)) throw new Error('Cannot safely locate MainActivity for the launch link');
  const withImport = /^import android\.content\.Intent$/m.test(clean) ? clean
    : clean.replace(/^(package [^\n]+\n)/, '$1import android.content.Intent\n');
  return withImport.replace(anchor, line => `${line}\n  ${START}\n  override fun onNewIntent(intent: Intent) {\n    setIntent(intent)\n    super.onNewIntent(intent)\n  }\n  ${END}`);
}

const withLaunchLink = config => withMainActivity(config, mod => {
  mod.modResults.contents = patchMainActivity(mod.modResults.contents, mod.modResults.language);
  return mod;
});

module.exports = withLaunchLink;
module.exports.patchMainActivity = patchMainActivity;
