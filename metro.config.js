const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);

// Must match the themes in src/shared/theme/t3-themes.css and src/shared/theme/index.tsx.
const extraThemes = ['t3-chat', 'grove', 'ocean', 'ember', 'iris'].flatMap((id) => [`${id}-light`, `${id}-dark`]);

module.exports = withUniwindConfig(config, {
  cssEntryFile: './global.css',
  dtsFile: './uniwind-types.d.ts',
  extraThemes,
  // T3 Code sizes its spacing on a 14dp rem.
  polyfills: { rem: 14 },
});
