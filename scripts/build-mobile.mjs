import { build } from 'vite';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import baseConfig from '../vite.config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const publicDir = resolve(rootDir, 'public');
const outDir = resolve(rootDir, 'dist-mobile');

function folderSizeBytes(dirPath) {
  let total = 0;
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = resolve(dirPath, entry.name);
    if (entry.isDirectory()) total += folderSizeBytes(full);
    else total += statSync(full).size;
  }
  return total;
}

async function buildMobileBundle() {
  await build({
    ...baseConfig,
    root: rootDir,
    configFile: false,
    publicDir: false,
    build: {
      ...(baseConfig.build || {}),
      outDir: 'dist-mobile',
      emptyOutDir: true,
    },
  });

  // Copy core public root files excluding .apk and monolithic kjv-bible.js/bible.js (now split per-book)
  const skipFiles = new Set(['kjv-bible.js', 'bible.js']);
  for (const entry of readdirSync(publicDir, { withFileTypes: true })) {
    if (entry.isFile() && !entry.name.toLowerCase().endsWith('.apk') && !skipFiles.has(entry.name)) {
      copyFileSync(resolve(publicDir, entry.name), resolve(outDir, entry.name));
    }
  }

  // Copy split offline Bible JSONs (~15KB-279KB per book) and vendored CSS/JS/fonts for instant offline boot
  for (const subDir of ['bible', 'vendor']) {
    const srcDir = resolve(publicDir, subDir);
    if (existsSync(srcDir)) {
      cpSync(srcDir, resolve(outDir, subDir), { recursive: true });
    }
  }

  // Copy only lightweight 24/7 radio tracks (~6.9 MB), omitting 686 MB of numbered hymn MP3s (streamed online)
  const audioOutDir = resolve(outDir, 'audio');
  mkdirSync(audioOutDir, { recursive: true });
  for (const radioTrack of ['radio_track_2.mp3', 'radio_track_3.mp3']) {
    const src = resolve(publicDir, 'audio', radioTrack);
    if (existsSync(src)) {
      copyFileSync(src, resolve(audioOutDir, radioTrack));
    }
  }

  const totalMB = (folderSizeBytes(outDir) / (1024 * 1024)).toFixed(2);
  console.log(`[Mobile Build] Lightweight APK bundle ready in dist-mobile/ (${totalMB} MB)`);
}

buildMobileBundle().catch((err) => {
  console.error('[Mobile Build] Failed:', err);
  process.exit(1);
});
