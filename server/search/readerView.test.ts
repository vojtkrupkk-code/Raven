import assert from 'node:assert/strict';
import test from 'node:test';
import { extractReaderDocument, isAuthRestrictedHost } from './readerView.ts';

test('extractReaderDocument strips scripts/styles and extracts structured article blocks safely', () => {
  const sampleHtml = `
    <!doctype html>
    <html>
      <head>
        <title>Praha dnes &amp; zítra</title>
        <meta property="og:site_name" content="Český magazín" />
        <meta property="og:description" content="Přehled architektury a kultury v hlavním městě." />
        <meta property="og:image" content="/img/praha.jpg" />
        <style>body { color: red; }</style>
      </head>
      <body>
        <nav><a href="/home">Domů</a></nav>
        <article>
          <h2>Historické centrum Prahy</h2>
          <script>alert('xss')</script>
          <p>Praha patří mezi nejnavštěvovanější historická města v Evropě díky zachovalé gotické a barokní architektuře.</p>
          <p>Karlův most spojuje Staré Město s Malou Stranou už od čtrnáctého století a představuje symbol české metropole.</p>
          <ul>
            <li>Pražský hrad je největším starobylým hradním komplexem na světě.</li>
          </ul>
          <a href="/wiki/Karluv_most">Karlův most – podrobnosti</a>
          <a href="javascript:alert(1)">Nebezpečný odkaz</a>
        </article>
      </body>
    </html>
  `;

  const doc = extractReaderDocument(sampleHtml, 'https://example.cz/clanky/praha');

  assert.equal(doc.title, 'Praha dnes & zítra');
  assert.equal(doc.siteName, 'Český magazín');
  assert.equal(doc.heroImage, 'https://example.cz/img/praha.jpg');
  assert.equal(doc.blocks.length, 4);
  assert.equal(doc.blocks[0].type, 'h2');
  assert.equal(doc.blocks[0].text, 'Historické centrum Prahy');
  assert.ok(!doc.blocks.some((b) => b.text.includes('alert')));
  assert.equal(doc.links.length, 1);
  assert.equal(doc.links[0].url, 'https://example.cz/wiki/Karluv_most');
});

test('isAuthRestrictedHost protects webmail and login domains from server scraping', () => {
  assert.equal(isAuthRestrictedHost('mail.google.com'), true);
  assert.equal(isAuthRestrictedHost('email.seznam.cz'), true);
  assert.equal(isAuthRestrictedHost('outlook.live.com'), true);
  assert.equal(isAuthRestrictedHost('cs.wikipedia.org'), false);
  assert.equal(isAuthRestrictedHost('ct24.ceskatelevize.cz'), false);
});
