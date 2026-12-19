import { parseGmailMessage, type GmailRawMessage, type ParsedGmailMessage } from './gmailParser';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailAuthError extends Error {
  public readonly status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'GmailAuthError';
    this.status = status;
  }
}

export interface GmailMailboxResult {
  messages: ParsedGmailMessage[];
  unreadCount: number;
  nextPageToken?: string;
}

async function fetchGmailJson<T>(url: string, accessToken: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal,
  });

  if (res.status === 401 || res.status === 403) {
    throw new GmailAuthError(
      'Platnost připojení ke Gmailu vypršela nebo chybí oprávnění ke čtení pošty.',
      res.status
    );
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Chyba při načítání Gmailu (${res.status}).`);
  }

  return (await res.json()) as T;
}

export async function fetchGmailMessages(
  accessToken: string,
  options: {
    labelId?: string;
    query?: string;
    maxResults?: number;
    pageToken?: string;
    signal?: AbortSignal;
  } = {}
): Promise<GmailMailboxResult> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options.maxResults ?? 20));
  if (options.labelId && options.labelId !== 'ALL') {
    params.set('labelIds', options.labelId);
  }
  if (options.query?.trim()) {
    params.set('q', options.query.trim());
  }
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const list = await fetchGmailJson<{
    messages?: Array<{ id: string; threadId?: string }>;
    nextPageToken?: string;
  }>(`${GMAIL_API_BASE}/messages?${params.toString()}`, accessToken, options.signal);

  const refs = Array.isArray(list.messages) ? list.messages : [];
  if (refs.length === 0) {
    return { messages: [], unreadCount: 0, nextPageToken: list.nextPageToken };
  }

  const now = Date.now();
  const detailResults = await Promise.allSettled(
    refs.map((ref) =>
      fetchGmailJson<GmailRawMessage>(
        `${GMAIL_API_BASE}/messages/${encodeURIComponent(ref.id)}?format=full`,
        accessToken,
        options.signal
      )
    )
  );

  const messages: ParsedGmailMessage[] = [];
  for (const res of detailResults) {
    if (res.status === 'fulfilled') {
      messages.push(parseGmailMessage(res.value, now));
    } else if (res.reason instanceof GmailAuthError) {
      throw res.reason;
    }
  }

  messages.sort((a, b) => b.dateMs - a.dateMs);
  const unreadCount = messages.filter((m) => m.isUnread).length;

  return {
    messages,
    unreadCount,
    nextPageToken: list.nextPageToken,
  };
}

export async function fetchGmailUnreadCount(
  accessToken: string,
  signal?: AbortSignal
): Promise<number> {
  const data = await fetchGmailJson<{ messagesUnread?: number }>(
    `${GMAIL_API_BASE}/labels/INBOX`,
    accessToken,
    signal
  );
  return typeof data.messagesUnread === 'number' ? data.messagesUnread : 0;
}
