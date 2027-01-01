// Builds a release APK for one processor type with live Gradle output and copies it to dist/.
// Pass --prebuild to regenerate android/ first, and --abi=armeabi-v7a for 32-bit phones.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const isWin = process.platform === 'win32';
const buildCache = 'E:\\Dev\\.nuvstream-build';
const useSharedCache = isWin && existsSync(buildCache);

const env = {
  ...process.env,
  NODE_ENV: 'production',
  ...(useSharedCache
    ? {
        GRADLE_USER_HOME: process.env.GRADLE_USER_HOME ?? join(buildCache, 'gradle'),
        TEMP: join(buildCache, 'tmp'),
        TMP: join(buildCache, 'tmp'),
        npm_config_cache: process.env.npm_config_cache ?? join(buildCache, 'npm'),
      }
    : {}),
  ...(isWin && !process.env.ANDROID_HOME && process.env.LOCALAPPDATA
    ? { ANDROID_HOME: join(process.env.LOCALAPPDATA, 'Android', 'Sdk') }
    : {}),
};

const abi = process.argv.find((arg) => arg.startsWith('--abi='))?.slice('--abi='.length) ?? 'arm64-v8a';
if (!['arm64-v8a', 'armeabi-v7a'].includes(abi)) throw new Error(`Unsupported processor type: ${abi}`);

const run = (cmd, args, cwd = root) => {
  const result = isWin
    ? spawnSync([cmd, ...args].join(' '), { cwd, env, stdio: 'inherit', shell: true })
    : spawnSync(cmd, args, { cwd, env, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (process.argv.includes('--prebuild') || !existsSync(join(root, 'android'))) {
  run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install']);
}

const gradlew = isWin ? '.\\gradlew.bat' : './gradlew';
const jvmArgs = process.env.GRADLE_JVMARGS || '-Xmx3g -XX:MaxMetaspaceSize=1g';
const maxWorkers = process.env.GRADLE_MAX_WORKERS || '8';
const consoleMode = process.env.GRADLE_CONSOLE || (process.env.CI ? 'plain' : 'rich');
const useBuildCache = process.env.GRADLE_BUILD_CACHE === 'true' || (Boolean(process.env.CI) && process.env.GRADLE_BUILD_CACHE !== 'false');
const gradleArgs = [
  ':app:assembleRelease',
  `-PreactNativeArchitectures=${abi}`,
  isWin ? `"-Dorg.gradle.jvmargs=${jvmArgs}"` : `-Dorg.gradle.jvmargs=${jvmArgs}`,
  `--max-workers=${maxWorkers}`,
  `--console=${consoleMode}`,
  ...(useBuildCache ? ['--build-cache'] : []),
  ...(process.env.CI ? ['--no-daemon', '-x', 'lintVitalRelease'] : []),
];

run(gradlew, gradleArgs, join(root, 'android'));

const appConfig = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'));
const version = process.env.NUVSTREAM_VERSION || `${appConfig.expo.version}-dev`;
const srcApk = join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const distDir = join(root, 'dist');
const outApk = join(distDir, `nuvstream-${version}-${abi}.apk`);

mkdirSync(distDir, { recursive: true });
copyFileSync(srcApk, outApk);

const sizeMb = (statSync(outApk).size / (1024 * 1024)).toFixed(1);
console.log(`\nAPK ready: ${outApk} (${sizeMb} MB)`);
