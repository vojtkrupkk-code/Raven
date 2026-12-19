import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  executeRavenSearch,
  fetchLiveSuggestions,
  generateSearchAiOverview,
  getConfiguredProviders,
} from './server/search/providers.ts';
import type { SearchCategory } from './server/search/types.ts';
import { fetchReaderView } from './server/search/readerView.ts';
import { inspectExternalUrl } from './server/search/urlSafety.ts';
import { buildProxyErrorHtml, fetchProxiedWebPage } from './server/search/webProxy.ts';
import {
  chatWithRavenAi,
  streamChatWithRavenAi,
  translateWithRaven,
  type RavenAiMode,
} from './server/ai/ravenAi.ts';
import { fetchNeutralNews, type NeutralNewsCategory } from './server/news/newsService.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const VALID_CATEGORIES = new Set<SearchCategory>([
  'all',
  'images',
  'videos',
  'news',
  'maps',
  'shopping',
  'web',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Enable CORS on /api/* so the installed Windows Raven app can reach the live Raven API seamlessly
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'raven-browser' });
  });

  // Health & configured real search providers status (no secrets exposed)
  app.get('/api/providers', (_req, res) => {
    res.json({
      providers: getConfiguredProviders(),
      mode: 'web-prototype',
      desktopTarget: 'Windows 10 / Windows 11 (Electron / Tauri + Chromium)',
    });
  });

  // Live search endpoint (with fast two-phase ai=0 mode & pagination)
  app.get('/api/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rawCat = typeof req.query.category === 'string' ? req.query.category : 'all';
    const rawEngine = typeof req.query.engine === 'string' ? req.query.engine : 'hybrid';
    const rawPage = Number(req.query.page) || 1;
    const page = Math.max(1, Math.min(10, Math.floor(rawPage)));
    const skipAi = req.query.ai === '0';

    if (!q || q.length > 300) {
      res.status(400).json({ error: 'Zadejte platný vyhledávací dotaz (1–300 znaků).' });
      return;
    }

    const category: SearchCategory = VALID_CATEGORIES.has(rawCat as SearchCategory)
      ? (rawCat as SearchCategory)
      : 'all';
    const engine = rawEngine === 'wikipedia' ? 'wikipedia' : 'hybrid';

    try {
      const data = await executeRavenSearch(q, category, engine, page, skipAi);
      res.json(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Chyba při komunikaci s vyhledávacím API.';
      res.status(502).json({
        error: 'Nepodařilo se načíst výsledky z vyhledávacího API.',
        detail: message,
      });
    }
  });

  // Fast Phase-2 Raven AI Overview synthesis over already-loaded live sources
  app.post('/api/search/ai-overview', async (req, res) => {
    const q = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const rawCat = typeof req.body?.category === 'string' ? req.body.category : 'all';
    const sources = Array.isArray(req.body?.sources) ? req.body.sources : [];

    if (!q || q.length > 300) {
      res.status(400).json({ error: 'Chybí platný dotaz.' });
      return;
    }

    const category: SearchCategory = VALID_CATEGORIES.has(rawCat as SearchCategory)
      ? (rawCat as SearchCategory)
      : 'all';

    try {
      const overview = await generateSearchAiOverview(q, category, sources);
      res.json(overview);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI přehled momentálně není dostupný.';
      res.status(502).json({ error: message });
    }
  });

  // Raven AI multi-turn chat endpoint (server-side only, strict Raven Team identity)
  app.post('/api/ai/chat', async (req, res) => {
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const mode: RavenAiMode = req.body?.mode === 'smart' ? 'smart' : 'fast';
    if (messages.length === 0) {
      res.status(400).json({ error: 'Chybí zpráva pro Raven AI.' });
      return;
    }

    try {
      const result = await chatWithRavenAi(messages, mode);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Raven AI momentálně neodpovídá.';
      res.status(502).json({ error: message });
    }
  });

  // Raven AI streaming SSE endpoint (first token in ~450 ms!)
  app.post('/api/ai/chat/stream', async (req, res) => {
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const mode: RavenAiMode = req.body?.mode === 'smart' ? 'smart' : 'fast';
    if (messages.length === 0) {
      res.status(400).json({ error: 'Chybí zpráva pro Raven AI.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: unknown) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      await streamChatWithRavenAi(messages, mode, {
        onDelta: (delta) => sendEvent({ type: 'delta', text: delta }),
        onDone: (fullReply, modeUsed) => sendEvent({ type: 'done', reply: fullReply, modeUsed }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Raven AI momentálně neodpovídá.';
      sendEvent({ type: 'error', error: message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Raven Translator endpoint (server-side AI + MyMemory fallback)
  app.post('/api/translate', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const sourceLang = typeof req.body?.sourceLang === 'string' ? req.body.sourceLang : 'auto';
    const targetLang = typeof req.body?.targetLang === 'string' ? req.body.targetLang : 'en';

    if (!text.trim() || text.length > 4000) {
      res.status(400).json({ error: 'Zadejte text k překladu (1–4000 znaků).' });
      return;
    }

    try {
      const result = await translateWithRaven(text, sourceLang, targetLang);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Překlad se nezdařil.';
      res.status(502).json({ error: message });
    }
  });

  // Neutral Czech & World news endpoint (strictly excludes political/war articles)
  const VALID_NEWS_CATS = new Set<NeutralNewsCategory>([
    'all',
    'svet',
    'veda',
    'doprava',
    'sport',
    'kultura',
    'priroda',
    'cestovani',
  ]);
  app.get('/api/news', async (req, res) => {
    const rawCat = typeof req.query.category === 'string' ? req.query.category : 'all';
    const category: NeutralNewsCategory = VALID_NEWS_CATS.has(rawCat as NeutralNewsCategory)
      ? (rawCat as NeutralNewsCategory)
      : 'all';
    const rawLimit = Number(req.query.limit) || 36;
    try {
      const payload = await fetchNeutralNews(category, rawLimit);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Nepodařilo se načíst aktuální zprávy.' });
    }
  });

  // Live autocomplete suggestions endpoint
  app.get('/api/suggest', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 150) {
      res.json({ query: q, suggestions: [] });
      return;
    }

    try {
      const suggestions = await fetchLiveSuggestions(q);
      res.json({ query: q, suggestions });
    } catch {
      res.json({ query: q, suggestions: [] });
    }
  });

  // Safe SSRF-protected URL metadata & frame-ability inspector
  app.get('/api/inspect-url', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({ error: 'Chybí platná URL adresa.' });
      return;
    }

    try {
      const inspection = await inspectExternalUrl(rawUrl);
      res.json(inspection);
    } catch {
      res.status(500).json({ error: 'Nepodařilo se ověřit cílovou adresu.' });
    }
  });

  // Safe SSRF-protected in-tab Reader View extractor (returns structured plain text only, zero raw HTML)
  app.get('/api/reader-view', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({ error: 'Chybí platná URL adresa.' });
      return;
    }

    try {
      const readerDoc = await fetchReaderView(rawUrl);
      res.json(readerDoc);
    } catch {
      res.status(500).json({ error: 'Nepodařilo se načíst obsah stránky pro čtečku Raven.' });
    }
  });

  // Safe SSRF-protected live visual web viewer for X-Frame-Options public websites
  app.get('/api/browse', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1500) {
      res.status(400).send('Chybí platná URL adresa.');
      return;
    }

    const result = await fetchProxiedWebPage(rawUrl);
    if (!result.ok) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(result.status).send(buildProxyErrorHtml(rawUrl, result.reason, result.code));
      return;
    }

    res.setHeader('Content-Type', result.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.send(result.html);
  });

  // Direct Windows 10/11 installer resolver (strictly confined to allowlisted binary/archive paths)
  const INSTALLER_FILENAME = 'Raven-Setup-Windows.exe';
  const PORTABLE_ZIP_FILENAME = 'Raven-Windows-Portable.zip';
  const resolveDownloadAsset = (
    allowedFilename: typeof INSTALLER_FILENAME | typeof PORTABLE_ZIP_FILENAME
  ): { filePath: string; sizeBytes: number } | null => {
    const candidateDirs = [
      path.resolve(__dirname, 'public', 'downloads'),
      path.resolve(__dirname, 'dist', 'downloads'),
    ];
    for (const dir of candidateDirs) {
      const target = path.resolve(dir, allowedFilename);
      if (!target.startsWith(dir + path.sep)) continue;
      try {
        const stat = fs.statSync(target);
        if (stat.isFile() && stat.size > 1024) {
          return { filePath: target, sizeBytes: stat.size };
        }
      } catch {
        // Try next candidate directory
      }
    }
    return null;
  };

  app.get('/api/windows-installer', (_req, res) => {
    const foundExe = resolveDownloadAsset(INSTALLER_FILENAME);
    const foundZip = resolveDownloadAsset(PORTABLE_ZIP_FILENAME);
    if (!foundExe && !foundZip) {
      res.json({ available: false });
      return;
    }
    res.json({
      available: Boolean(foundExe),
      filename: INSTALLER_FILENAME,
      version: '1.2.0',
      sizeBytes: foundExe?.sizeBytes ?? 0,
      downloadUrl: '/api/windows-installer/download',
      zipAvailable: Boolean(foundZip),
      zipFilename: PORTABLE_ZIP_FILENAME,
      zipSizeBytes: foundZip?.sizeBytes ?? 0,
      zipDownloadUrl: '/api/windows-installer/download-zip',
    });
  });

  // Iframe-safe authenticated fetch endpoint (prevents proxy 403 on direct <a download> navigations)
  app.get('/api/windows-installer/payload', (req, res) => {
    const type = req.query.type === 'zip' ? 'zip' : 'exe';
    const filename = type === 'zip' ? PORTABLE_ZIP_FILENAME : INSTALLER_FILENAME;
    const found = resolveDownloadAsset(filename);
    if (!found) {
      res.status(404).json({ error: 'Instalační soubor pro Windows není k dispozici.' });
      return;
    }
    try {
      const buf = fs.readFileSync(found.filePath);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        filename,
        sizeBytes: buf.byteLength,
        base64: buf.toString('base64'),
      });
    } catch {
      res.status(500).json({ error: 'Nepodařilo se načíst instalační balíček.' });
    }
  });

  app.get('/api/windows-installer/download', (_req, res) => {
    const found = resolveDownloadAsset(INSTALLER_FILENAME);
    if (!found) {
      res.status(404).json({ error: 'Instalační soubor pro Windows není k dispozici.' });
      return;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${INSTALLER_FILENAME}"`);
    res.setHeader('Content-Length', String(found.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    fs.createReadStream(found.filePath).pipe(res);
  });

  app.get('/api/windows-installer/download-zip', (_req, res) => {
    const found = resolveDownloadAsset(PORTABLE_ZIP_FILENAME);
    if (!found) {
      res.status(404).json({ error: 'Přenosný ZIP balíček není k dispozici.' });
      return;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${PORTABLE_ZIP_FILENAME}"`);
    res.setHeader('Content-Length', String(found.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    fs.createReadStream(found.filePath).pipe(res);
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Raven server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Raven server:', err);
  process.exit(1);
});
