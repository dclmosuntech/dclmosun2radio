import { execSync } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, statSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const androidDir = resolve(rootDir, 'android');
const isWin = process.platform === 'win32';

const env = { ...process.env };
if (isWin) {
  const studioJbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
  const defaultSdk = resolve(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
  if (!env.JAVA_HOME && existsSync(studioJbr)) {
    env.JAVA_HOME = studioJbr;
  }
  if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && existsSync(defaultSdk)) {
    env.ANDROID_HOME = defaultSdk;
    env.ANDROID_SDK_ROOT = defaultSdk;
  }
  if (env.JAVA_HOME) {
    env.PATH = `${resolve(env.JAVA_HOME, 'bin')};${env.PATH || ''}`;
  }
}

execSync('node scripts/build-mobile.mjs', { cwd: rootDir, env, stdio: 'inherit' });
execSync('npx cap sync android', { cwd: rootDir, env, stdio: 'inherit' });

const gradlew = isWin
  ? 'gradlew.bat :app:assembleDebug -x :capacitor-android:extractDebugAnnotations --console=plain -Dorg.gradle.internal.http.connectionTimeout=60000 -Dorg.gradle.internal.http.socketTimeout=60000'
  : './gradlew :app:assembleDebug -x :capacitor-android:extractDebugAnnotations --console=plain -Dorg.gradle.internal.http.connectionTimeout=60000 -Dorg.gradle.internal.http.socketTimeout=60000';
execSync(gradlew, { cwd: androidDir, env, stdio: 'inherit' });

const debugApk = resolve(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const outApk = resolve(rootDir, 'DCLM-OSUN-II.apk');
if (!existsSync(debugApk)) {
  throw new Error(`APK not found at ${debugApk}`);
}
copyFileSync(debugApk, outApk);
const downloadsDir = resolve(rootDir, 'public', 'downloads');
mkdirSync(downloadsDir, { recursive: true });
copyFileSync(debugApk, resolve(downloadsDir, 'DCLM-OSUN-II.apk'));
const sizeMB = (statSync(outApk).size / (1024 * 1024)).toFixed(2);
console.log(`[APK Build] Created ${outApk} (${sizeMB} MB) and synced public/downloads/DCLM-OSUN-II.apk`);
