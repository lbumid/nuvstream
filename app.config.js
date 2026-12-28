const { parse, versionCode } = require('./scripts/version.cjs');

// The release workflow sets NUVSTREAM_VERSION. Every other build is a development build, which
// installs beside the real app and does not update itself.
module.exports = ({ config }) => {
  const version = process.env.NUVSTREAM_VERSION;
  if (!version) {
    return {
      ...config,
      name: `${config.name} Dev`,
      version: `${config.version}-dev`,
      android: { ...config.android, package: `${config.android.package}.dev` },
    };
  }
  return {
    ...config,
    version,
    android: { ...config.android, versionCode: versionCode(version) },
    extra: { ...config.extra, releaseChannel: parse(version).beta === null ? 'stable' : 'beta' },
  };
};
