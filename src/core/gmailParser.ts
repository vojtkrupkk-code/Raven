export interface GmailHeader {
  name?: string;
  value?: string;
}

export interface GmailBodyPart {
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: {
    size?: number;
    data?: string;
  };
  parts?: GmailBodyPart[];
}

export interface GmailRawMessage {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailBodyPart;
}

export interface ParsedGmailMessage {
  id: string;
  threadId: string;
  subject: string;
  senderName: string;
  senderEmail: string;
  to: string;
  dateMs: number;
  dateLabel: string;
  snippet: string;
  bodyText: string;
  isUnread: boolean;
  isStarred: boolean;
  hasAttachments: boolean;
  labelIds: string[];
}

export function decodeBase64UrlUtf8(input: string | undefined): string {
  if (!input) return '';
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);

    let binary = '';
    if (typeof atob === 'function') {
      binary = atob(padded);
    } else if (typeof Buffer !== 'undefined') {
      return Buffer.from(padded, 'base64').toString('utf8');
    }

    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    });
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  const withoutBlocks = html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');

  return decodeHtmlEntities(withoutBlocks)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function getHeaderValue(headers: GmailHeader[] | undefined, name: string): string {
  if (!Array.isArray(headers)) return '';
  const target = name.toLowerCase();
  const match = headers.find((h) => (h.name || '').toLowerCase() === target);
  return (match?.value || '').trim();
}

export function parseSender(rawFrom: string): { name: string; email: string } {
  const cleaned = rawFrom.trim();
  if (!cleaned) return { name: 'Neznámý odesílatel', email: '' };

  const angleMatch = cleaned.match(/^(?:"?([^"]*)"?\s*)?<([^>]+)>$/);
  if (angleMatch) {
    const email = angleMatch[2].trim();
    const rawName = (angleMatch[1] || '').replace(/^"|"$/g, '').trim();
    return {
      name: rawName || email.split('@')[0] || email,
      email,
    };
  }

  return {
    name: cleaned.includes('@') ? cleaned.split('@')[0] : cleaned,
    email: cleaned.includes('@') ? cleaned : '',
  };
}

function collectParts(part: GmailBodyPart | undefined, plain: string[], html: string[]): boolean {
  if (!part) return false;
  let hasAttachment = Boolean(part.filename && part.filename.trim().length > 0);
  const mime = (part.mimeType || '').toLowerCase();

  if (part.body?.data && !part.filename) {
    const decoded = decodeBase64UrlUtf8(part.body.data);
    if (decoded.trim()) {
      if (mime === 'text/plain') {
        plain.push(decoded);
      } else if (mime === 'text/html') {
        html.push(decoded);
      }
    }
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      if (collectParts(child, plain, html)) {
        hasAttachment = true;
      }
    }
  }

  return hasAttachment;
}

export function formatCzechMailDate(dateMs: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(dateMs) || dateMs <= 0) return '';
  const date = new Date(dateMs);
  const now = new Date(nowMs);
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return new Intl.DateTimeFormat('cs-CZ', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  const sameYear = date.getFullYear() === now.getFullYear();
  if (sameYear) {
    return new Intl.DateTimeFormat('cs-CZ', {
      day: 'numeric',
      month: 'short',
    }).format(date);
  }

  return new Intl.DateTimeFormat('cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function parseGmailMessage(
  raw: GmailRawMessage,
  nowMs: number = Date.now()
): ParsedGmailMessage {
  const headers = raw.payload?.headers;
  const subject = getHeaderValue(headers, 'Subject') || '(Bez předmětu)';
  const { name: senderName, email: senderEmail } = parseSender(getHeaderValue(headers, 'From'));
  const to = getHeaderValue(headers, 'To');
  const labelIds = Array.isArray(raw.labelIds) ? raw.labelIds : [];

  const parsedInternal = raw.internalDate ? Number(raw.internalDate) : NaN;
  const dateHeader = getHeaderValue(headers, 'Date');
  const parsedHeader = dateHeader ? Date.parse(dateHeader) : NaN;
  const dateMs = Number.isFinite(parsedInternal)
    ? parsedInternal
    : Number.isFinite(parsedHeader)
      ? parsedHeader
      : 0;

  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  const hasAttachments = collectParts(raw.payload, plainParts, htmlParts);

  const snippet = decodeHtmlEntities(raw.snippet || '').trim();
  const bodyText =
    plainParts.join('\n\n').trim() ||
    (htmlParts.length > 0 ? htmlToPlainText(htmlParts.join('\n')) : '') ||
    snippet;

  return {
    id: raw.id,
    threadId: raw.threadId || raw.id,
    subject,
    senderName,
    senderEmail,
    to,
    dateMs,
    dateLabel: formatCzechMailDate(dateMs, nowMs),
    snippet,
    bodyText,
    isUnread: labelIds.includes('UNREAD'),
    isStarred: labelIds.includes('STARRED'),
    hasAttachments,
    labelIds,
  };
}
