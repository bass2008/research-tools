const { withDangerousMod, withInfoPlist, withXcodeProject, IOSConfig } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

const FONTS = [
  ['manrope-400.ttf', 'Manrope-Regular.ttf'],
  ['manrope-700.ttf', 'Manrope-Bold.ttf'],
  ['cormorant-garamond-600.ttf', 'CormorantGaramond-SemiBold.ttf'],
];
const source = projectRoot => path.resolve(projectRoot, '../web/public/fonts/og');

// Reuse the website's licensed font files. Android's ReactFontManager resolves these
// asset names directly; no runtime download or additional font library is required.
const withAndroidFonts = config => withDangerousMod(config, ['android', async mod => {
  const from = source(mod.modRequest.projectRoot);
  const target = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/assets/fonts');
  await fs.mkdir(target, { recursive: true });
  for (const [input, output] of FONTS) await fs.copyFile(path.join(from, input), path.join(target, output));
  await fs.copyFile(path.join(from, '../OFL.txt'), path.join(target, 'OFL.txt'));
  return mod;
}]);

// iOS finds a font by its PostScript name, which in these files equals the Android asset name
// (Manrope-Regular, …); the files are referenced in place, as expo-font does.
const withIosFonts = config => withInfoPlist(withXcodeProject(config, mod => {
  const project = mod.modResults;
  IOSConfig.XcodeUtils.ensureGroupRecursively(project, 'Resources');
  for (const [input] of FONTS) {
    const filepath = path.relative(mod.modRequest.platformProjectRoot, path.join(source(mod.modRequest.projectRoot), input));
    if (!project.hasFile(filepath)) {
      IOSConfig.XcodeUtils.addResourceFileToGroup({ filepath, groupName: 'Resources', project, isBuildFile: true, verbose: false });
    }
  }
  return mod;
}), mod => {
  const fonts = Array.isArray(mod.modResults.UIAppFonts) ? mod.modResults.UIAppFonts : [];
  mod.modResults.UIAppFonts = [...new Set([...fonts, ...FONTS.map(([input]) => input)])];
  return mod;
});

module.exports = config => withIosFonts(withAndroidFonts(config));
