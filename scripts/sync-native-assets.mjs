import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const publicDir = resolve(rootDir, 'public');
const assetsDir = resolve(rootDir, 'android', 'app', 'src', 'main', 'assets');

function stripHtmlParagraphs(html) {
  if (!html) return [];
  const clean = String(html)
    .replace(/<\/p>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
  return clean
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

mkdirSync(assetsDir, { recursive: true });

// Remove legacy Capacitor WebView bundle if present
const legacyPublic = resolve(assetsDir, 'public');
if (existsSync(legacyPublic)) {
  rmSync(legacyPublic, { recursive: true, force: true });
}
const legacyCapCfg = resolve(assetsDir, 'capacitor.config.json');
if (existsSync(legacyCapCfg)) {
  rmSync(legacyCapCfg, { force: true });
}

// 1. Copy 66 split per-book KJV Bible JSONs
const srcBibleDir = resolve(publicDir, 'bible');
const dstBibleDir = resolve(assetsDir, 'bible');
if (existsSync(srcBibleDir)) {
  rmSync(dstBibleDir, { recursive: true, force: true });
  cpSync(srcBibleDir, dstBibleDir, { recursive: true });
}

// 2. Convert GHS 260 Hymns JS module into compact JSON
const hymnsJs = readFileSync(resolve(publicDir, 'ghs-hymns.js'), 'utf8');
const hCtx = { window: {} };
vm.runInNewContext(hymnsJs, hCtx);
const hymnsObj = hCtx.window?.GHS_HYMNS?.hymns || {};
const hymnsList = Object.values(hymnsObj).sort((a, b) => Number(a.number) - Number(b.number));
writeFileSync(resolve(assetsDir, 'ghs-hymns.json'), JSON.stringify(hymnsList));

// 3. Convert 22 Doctrines JS database into clean structured JSON
const docJs = readFileSync(resolve(publicDir, 'doctrines.js'), 'utf8');
const dCtx = { window: {}, document: { addEventListener: () => {} } };
vm.runInNewContext(docJs.replace(/\bconst\s+DOCTRINES_DATABASE\s*=/, 'this.DOCTRINES_DATABASE ='), dCtx);
const doctrinesList = (dCtx.DOCTRINES_DATABASE || []).map((d) => ({
  id: d.id,
  title: d.title,
  summary: d.summary,
  focalScripture: d.focalScripture,
  focalText: d.focalText,
  introduction: d.introduction,
  point1Title: d.point1Title,
  point1Paragraphs: stripHtmlParagraphs(d.point1Content),
  point2Title: d.point2Title,
  point2Paragraphs: stripHtmlParagraphs(d.point2Content),
  point3Title: d.point3Title,
  point3Paragraphs: stripHtmlParagraphs(d.point3Content),
  applicationParagraphs: stripHtmlParagraphs(d.applicationContent),
  refs: d.refs || [],
}));
writeFileSync(resolve(assetsDir, 'doctrines.json'), JSON.stringify(doctrinesList));

// 4. Copy core bundled offline audio tracks & logo
const dstAudioDir = resolve(assetsDir, 'audio');
mkdirSync(dstAudioDir, { recursive: true });
for (const fileName of ['radio_track_2.mp3', 'radio_track_3.mp3']) {
  const srcAudio = resolve(publicDir, 'audio', fileName);
  if (existsSync(srcAudio)) {
    copyFileSync(srcAudio, resolve(dstAudioDir, fileName));
  }
}
const logoSrc = resolve(publicDir, 'dclm logo.png');
if (existsSync(logoSrc)) {
  copyFileSync(logoSrc, resolve(assetsDir, 'dclm_logo.png'));
}

console.log(`[Native Assets] Synced ${hymnsList.length} hymns, ${doctrinesList.length} doctrines, Bible JSONs, audio tracks & logo to android/app/src/main/assets.`);
