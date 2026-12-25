import { execSync } from 'child_process';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const outDir = resolve(rootDir, 'dist-admin');

execSync('node scripts/build-admin.mjs', { cwd: rootDir, stdio: 'inherit' });
execSync(
  'npx --yes vercel deploy --project dclmosun2-admin --prod --yes --scope dclmosuntech',
  { cwd: outDir, stdio: 'inherit' }
);
