import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distAssetsDir = path.join(rootDir, 'dist', 'assets');
const outDir = path.join(rootDir, 'build', 'standalone-app');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// 1. Copy the compiled Tailwind v4 CSS from dist/assets/
if (!fs.existsSync(distAssetsDir)) {
  throw new Error('dist/assets not found. Run npm run build first.');
}
const cssFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.css'));
if (cssFiles.length === 0) {
  throw new Error('No compiled CSS file found in dist/assets.');
}
const cssContent = cssFiles
  .map((f) => fs.readFileSync(path.join(distAssetsDir, f), 'utf8'))
  .join('\n');
fs.writeFileSync(path.join(outDir, 'raven-app.css'), cssContent, 'utf8');

// 2. Bundle React app as a classic non-module IIFE script so it loads cleanly from file:/// with zero CORS errors
await build({
  entryPoints: [path.join(rootDir, 'src', 'main.tsx')],
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome110', 'edge110'],
  jsx: 'automatic',
  define: {
    'process.env.NODE_ENV': '"production"',
    'import.meta.env.MODE': '"production"',
    'import.meta.env.DEV': 'false',
    'import.meta.env.PROD': 'true',
  },
  loader: {
    '.css': 'empty',
    '.jpg': 'dataurl',
    '.jpeg': 'dataurl',
    '.png': 'dataurl',
    '.svg': 'dataurl',
  },
  outfile: path.join(outDir, 'raven-app.js'),
});

// 3. Copy perched bird icon assets into standalone bundle
fs.copyFileSync(path.join(rootDir, 'public', 'icon.svg'), path.join(outDir, 'icon.svg'));
fs.copyFileSync(path.join(rootDir, 'build', 'icon.ico'), path.join(outDir, 'favicon.ico'));

// 4. Write self-contained index.html loading local CSS & classic IIFE JS
const html = `<!doctype html>
<html lang="cs">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Raven — Internet. Bez zbytečností.</title>
    <link rel="icon" type="image/svg+xml" href="./icon.svg" />
    <link rel="icon" type="image/x-icon" href="./favicon.ico" />
    <link rel="stylesheet" href="./raven-app.css" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;1,9..40,400&family=IBM+Plex+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    />
  </head>
  <body class="bg-[#F8F9FB] text-[#0F172A] dark:bg-[#0B0F17] dark:text-[#F1F5F9] antialiased selection:bg-blue-600/20 selection:text-blue-900 dark:selection:bg-blue-400/25 dark:selection:text-blue-100">
    <div id="root"></div>
    <script src="./raven-app.js"></script>
  </body>
</html>
`;

fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
console.log('Standalone local Raven bundle built in build/standalone-app/');
