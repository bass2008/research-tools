const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

// Xcode applies a StoreKit configuration file only to a run it starts itself: the local App Store build's scheme
// points at mobile/storekit and opens the app on the laptop's Metro (arcana-mobile-skill, references/ios-env.md)
function addStoreKit(scheme, file, args) {
  if (scheme.includes('<StoreKitConfigurationFileReference')) return scheme;
  if (!scheme.includes('   </LaunchAction>')) throw new Error('Cannot locate the LaunchAction of the Xcode scheme');
  const lines = args.map(arg => `         <CommandLineArgument argument = "${arg}" isEnabled = "YES"></CommandLineArgument>`);
  return scheme.replace('   </LaunchAction>', ['      <CommandLineArguments>', ...lines, '      </CommandLineArguments>',
    `      <StoreKitConfigurationFileReference identifier = "${file}"></StoreKitConfigurationFileReference>`,
    '   </LaunchAction>'].join('\n'));
}

module.exports = function withStoreKitTesting(config, { metroUrl }) {
  return withDangerousMod(config, ['ios', async mod => {
    const name = mod.modRequest.projectName;
    const file = path.join(mod.modRequest.platformProjectRoot, `${name}.xcodeproj`, 'xcshareddata', 'xcschemes', `${name}.xcscheme`);
    fs.writeFileSync(file, addStoreKit(fs.readFileSync(file, 'utf8'), '../../storekit/Arcana.storekit', ['--initialUrl', metroUrl,
      '-EXDevMenuIsOnboardingFinished YES', '-EXDevMenuShowsAtLaunch NO', '-EXDevMenuShowFloatingActionButton NO']));
    return mod;
  }]);
};
module.exports.addStoreKit = addStoreKit;
