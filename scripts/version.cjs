// Version rules shared by app.config.js and the release workflow.
const PATTERN = /^v?(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/;

function parse(version) {
  const match = PATTERN.exec(version);
  if (!match) return null;
  const [major, minor, patch] = match.slice(1, 4).map(Number);
  return { major, minor, patch, beta: match[4] === undefined ? null : Number(match[4]) };
}

/** Android's version number. A stable release ranks above its own betas. */
function versionCode(version) {
  const v = parse(version);
  if (!v) throw new Error(`Not a release version: ${version}`);
  if (v.minor > 99 || v.patch > 99 || (v.beta !== null && (v.beta < 1 || v.beta > 98))) {
    throw new Error(`${version} is out of range. Raise the version in app.json.`);
  }
  return v.major * 1_000_000 + v.minor * 10_000 + v.patch * 100 + (v.beta ?? 99);
}

const compare = (a, b) => a.major - b.major || a.minor - b.minor || a.patch - b.patch;
const core = (v) => `${v.major}.${v.minor}.${v.patch}`;

/**
 * The version to release next. app.json holds the lowest it may be; once that version is out as
 * stable, the patch number goes up by itself.
 */
function nextVersion(base, tags, channel) {
  let target = parse(base);
  if (!target || target.beta !== null) throw new Error(`app.json needs a plain version such as 1.2.0, not ${base}`);
  const released = tags.map(parse).filter(Boolean);
  const latest = released.filter((v) => v.beta === null).sort(compare).at(-1);
  if (latest && compare(target, latest) <= 0) target = { ...latest, patch: latest.patch + 1 };
  const betas = released.filter((v) => v.beta !== null && compare(v, target) === 0).map((v) => v.beta);
  const version = channel === 'stable' ? core(target) : `${core(target)}-beta.${Math.max(0, ...betas) + 1}`;
  versionCode(version);
  return version;
}

module.exports = { parse, versionCode, nextVersion };

// Prints the next version: git tag --list | node scripts/version.cjs <stable|beta>
if (require.main === module) {
  const channel = process.argv[2];
  if (channel !== 'stable' && channel !== 'beta') throw new Error('Usage: version.cjs <stable|beta>');
  const tags = require('node:fs').readFileSync(0, 'utf8').split(/\s+/);
  console.log(nextVersion(require('../app.json').expo.version, tags, channel));
}
