import { build } from 'vite';
import { copyFileSync, existsSync, renameSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import adminConfig from '../vite.admin.config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const outDir = resolve(rootDir, 'dist-admin');

async function buildStandaloneAdmin() {
  await build({
    ...adminConfig,
    root: rootDir,
    configFile: false,
  });

  const builtAdminHtml = resolve(outDir, 'admin.html');
  const rootIndexHtml = resolve(outDir, 'index.html');
  if (existsSync(builtAdminHtml)) {
    renameSync(builtAdminHtml, rootIndexHtml);
  }

  for (const assetName of ['dclm logo.png', 'favicon.svg', 'icons.svg']) {
    const src = resolve(rootDir, 'public', assetName);
    if (existsSync(src)) {
      copyFileSync(src, resolve(outDir, assetName));
    }
  }

  const adminVercelConfig = {
    version: 2,
    cleanUrls: true,
    headers: [
      {
        source: '/',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
        ],
      },
      {
        source: '/index.html',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
        ],
      },
      {
        source: '/assets/(.*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ],
    rewrites: [
      {
        source: '/((?!assets/|.*\\..*).*)',
        destination: '/index.html',
      },
    ],
  };

  writeFileSync(
    resolve(outDir, 'vercel.json'),
    `${JSON.stringify(adminVercelConfig, null, 2)}\n`,
    'utf8'
  );

  console.log('[Admin Build] Standalone Admin Console ready in dist-admin/');
}

buildStandaloneAdmin().catch((err) => {
  console.error('[Admin Build] Failed:', err);
  process.exit(1);
});
