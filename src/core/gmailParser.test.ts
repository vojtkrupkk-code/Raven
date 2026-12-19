import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeBase64UrlUtf8,
  formatCzechMailDate,
  htmlToPlainText,
  parseGmailMessage,
  parseSender,
} from './gmailParser';

function toBase64Url(text: string): string {
  return Buffer.from(text, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

test('decodeBase64UrlUtf8 decodes Czech diacritics cleanly', () => {
  const sample = 'Příliš žluťoučký kůň úpěl ďábelské ódy — Raven!';
  assert.equal(decodeBase64UrlUtf8(toBase64Url(sample)), sample);
  assert.equal(decodeBase64UrlUtf8(''), '');
});

test('parseSender extracts display name and email', () => {
  assert.deepEqual(parseSender('"Jan Novák" <jan@seznam.cz>'), {
    name: 'Jan Novák',
    email: 'jan@seznam.cz',
  });
  assert.deepEqual(parseSender('podpora@raven.cz'), {
    name: 'podpora',
    email: 'podpora@raven.cz',
  });
  assert.deepEqual(parseSender(''), {
    name: 'Neznámý odesílatel',
    email: '',
  });
});

test('htmlToPlainText strips scripts, styles, and tags safely', () => {
  const html =
    '<style>body{color:red}</style><script>alert(1)</script><p>Ahoj&nbsp;světe</p><ul><li>Bod 1</li><li>Bod 2</li></ul>';
  const text = htmlToPlainText(html);
  assert.equal(text.includes('alert'), false);
  assert.equal(text.includes('color:red'), false);
  assert.equal(text.includes('Ahoj světe'), true);
  assert.equal(text.includes('• Bod 1'), true);
});

test('parseGmailMessage extracts nested plain text, flags, and attachments', () => {
  const now = new Date('2026-12-19T12:00:00Z').getTime();
  const parsed = parseGmailMessage(
    {
      id: 'msg-1',
      threadId: 'th-1',
      labelIds: ['INBOX', 'UNREAD', 'STARRED'],
      snippet: 'Dobrý den &amp; vítejte',
      internalDate: String(now - 60_000),
      payload: {
        mimeType: 'multipart/mixed',
        headers: [
          { name: 'From', value: 'Anna Dvořáková <anna@example.cz>' },
          { name: 'To', value: 'vojta@gmail.com' },
          { name: 'Subject', value: 'Pozvánka na schůzku' },
        ],
        parts: [
          {
            mimeType: 'multipart/alternative',
            parts: [
              {
                mimeType: 'text/plain',
                body: { data: toBase64Url('Ahoj Vojto, potkáme se zítra.') },
              },
              {
                mimeType: 'text/html',
                body: { data: toBase64Url('<p>HTML verze</p>') },
              },
            ],
          },
          {
            mimeType: 'application/pdf',
            filename: 'pozvanka.pdf',
            body: { size: 1024 },
          },
        ],
      },
    },
    now
  );

  assert.equal(parsed.subject, 'Pozvánka na schůzku');
  assert.equal(parsed.senderName, 'Anna Dvořáková');
  assert.equal(parsed.senderEmail, 'anna@example.cz');
  assert.equal(parsed.bodyText, 'Ahoj Vojto, potkáme se zítra.');
  assert.equal(parsed.snippet, 'Dobrý den & vítejte');
  assert.equal(parsed.isUnread, true);
  assert.equal(parsed.isStarred, true);
  assert.equal(parsed.hasAttachments, true);
});

test('formatCzechMailDate formats same day as time and older years with year', () => {
  const now = new Date('2026-12-19T14:30:00Z').getTime();
  const sameDay = formatCzechMailDate(new Date('2026-12-19T09:05:00Z').getTime(), now);
  assert.match(sameDay, /\d{1,2}:\d{2}/);

  const oldYear = formatCzechMailDate(new Date('2024-05-10T10:00:00Z').getTime(), now);
  assert.match(oldYear, /2024/);
});
