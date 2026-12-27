// Builds an arm64 release APK with live Gradle output and copies it to dist/.
// Pass --prebuild to regenerate android/ before building.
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
const gradleArgs = [
  ':app:assembleRelease',
  '-PreactNativeArchitectures=arm64-v8a',
  isWin ? '"-Dorg.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=1g"' : '-Dorg.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=1g',
  '--max-workers=8',
  '--console=rich',
];

run(gradlew, gradleArgs, join(root, 'android'));

const appConfig = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'));
const version = appConfig.expo.version;
const srcApk = join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const distDir = join(root, 'dist');
const outApk = join(distDir, `nuvstream-${version}-arm64.apk`);

mkdirSync(distDir, { recursive: true });
copyFileSync(srcApk, outApk);

const sizeMb = (statSync(outApk).size / (1024 * 1024)).toFixed(1);
console.log(`\nAPK ready: ${outApk} (${sizeMb} MB)`);
