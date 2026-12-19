import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ExternalLink,
  Inbox,
  LogOut,
  Mail,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { fetchGmailMessages, GmailAuthError } from '../../core/gmailClient';
import type { ParsedGmailMessage } from '../../core/gmailParser';
import { clearCachedGmailToken, getCachedGmailToken } from '../../core/googleAuth';
import { GoogleSignInButton } from '../GoogleSignInButton';

type MailFolder = 'INBOX' | 'STARRED' | 'SENT' | 'ALL';

const FOLDERS: Array<{ id: MailFolder; label: string; icon: typeof Inbox }> = [
  { id: 'INBOX', label: 'Doručená pošta', icon: Inbox },
  { id: 'STARRED', label: 'S hvězdičkou', icon: Star },
  { id: 'SENT', label: 'Odeslané', icon: Send },
  { id: 'ALL', label: 'Všechny zprávy', icon: Mail },
];

interface RavenMailAppProps {
  authChecking: boolean;
  user: User | null;
  hasGmailToken: boolean;
  isSigningIn: boolean;
  authError: string | null;
  onSignIn: () => Promise<string | null>;
  onSignOut: () => Promise<void>;
}

export function RavenMailApp({
  authChecking,
  user,
  hasGmailToken,
  isSigningIn,
  authError,
  onSignIn,
  onSignOut,
}: RavenMailAppProps) {
  const [folder, setFolder] = useState<MailFolder>('INBOX');
  const [searchDraft, setSearchDraft] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [messages, setMessages] = useState<ParsedGmailMessage[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);

  const loadInbox = useCallback(
    async (explicitToken?: string | null) => {
      const token = explicitToken ?? getCachedGmailToken();
      if (!token) {
        setNeedsReauth(true);
        setMessages([]);
        setSelectedId(null);
        return;
      }

      setLoading(true);
      setLoadError(null);
      setNeedsReauth(false);
      try {
        const result = await fetchGmailMessages(token, {
          labelId: folder,
          query: activeQuery,
          maxResults: 25,
        });
        setMessages(result.messages);
        setSelectedId((prev) =>
          prev && result.messages.some((m) => m.id === prev)
            ? prev
            : result.messages[0]?.id ?? null
        );
      } catch (err) {
        if (err instanceof GmailAuthError) {
          clearCachedGmailToken();
          setNeedsReauth(true);
          setMessages([]);
          setSelectedId(null);
          setLoadError(err.message);
        } else {
          setLoadError(err instanceof Error ? err.message : 'Nepodařilo se načíst zprávy.');
        }
      } finally {
        setLoading(false);
      }
    },
    [folder, activeQuery]
  );

  useEffect(() => {
    if (authChecking) return;
    if (!user) {
      setMessages([]);
      setSelectedId(null);
      setNeedsReauth(false);
      return;
    }
    if (!hasGmailToken) {
      setNeedsReauth(true);
      return;
    }
    loadInbox();
  }, [authChecking, user, hasGmailToken, loadInbox]);

  const handleConnect = async () => {
    setLoadError(null);
    const token = await onSignIn();
    if (token) {
      await loadInbox(token);
    }
  };

  const selectedMessage = messages.find((m) => m.id === selectedId) ?? null;

  if (authChecking) {
    return (
      <main className="flex-1 flex items-center justify-center bg-[#F4F5FA] dark:bg-[#121024] text-slate-600 dark:text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <div className="w-6 h-6 rounded-full border-2 border-indigo-300 dark:border-white/20 border-t-[#5B4CE6] animate-spin" />
          <p className="text-sm font-medium">Kontroluji přihlášení k účtu Raven…</p>
        </div>
      </main>
    );
  }

  // Signed-out OR needs token refresh state (never display fake emails)
  if (!user || needsReauth || !hasGmailToken) {
    return (
      <main className="flex-1 flex items-center justify-center p-6 bg-gradient-to-br from-[#C4CBFB] via-[#ECEAF7] to-[#FDE7DC] dark:from-[#121528] dark:via-[#171A30] dark:to-[#221B32] text-[#1B1D30] dark:text-slate-100 overflow-y-auto">
        <div className="w-full max-w-[520px] p-8 rounded-3xl bg-white/86 dark:bg-[#19162E]/92 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-2xl">
          <div className="flex items-center gap-3.5 mb-5">
            <div className="w-12 h-12 rounded-2xl bg-[#5B4CE6]/15 text-[#5B4CE6] dark:text-indigo-300 inline-flex items-center justify-center shrink-0">
              <Mail className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold leading-tight">Gmail v Ravenu</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {user
                  ? `Přihlášen účet ${user.email}`
                  : 'Připojte svůj účet Google a čtěte poštu přímo zde'}
              </p>
            </div>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {user
              ? 'Váš účet Raven zůstává přihlášen. Pro bezpečné načtení aktuální pošty ze služby Gmail (pouze ke čtení) prosím jedním kliknutím obnovte přístup.'
              : 'Po přihlášení přes účet Google se v Ravenu vytvoří váš profil a budete moci rovnou číst doručenou poštu ze služby Gmail bez nutnosti se znovu přihlašovat.'}
          </p>

          <ul className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <li className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              Přístup je pouze ke čtení — Raven nikdy nemění ani nemaže vaše e-maily
            </li>
            <li className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              Ve verzi pro Windows zůstává přihlášení do Gmailu i ostatních služeb Google uloženo trvale
            </li>
          </ul>

          {(authError || loadError) && (
            <div
              role="alert"
              className="mt-4 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
            >
              {authError || loadError}
            </div>
          )}

          <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <GoogleSignInButton
              onClick={handleConnect}
              disabled={isSigningIn}
              label={
                isSigningIn
                  ? 'Přihlašuji…'
                  : user
                    ? 'Obnovit přístup ke Gmailu'
                    : 'Přihlásit se přes Google'
              }
              className="flex-1"
            />
            <a
              href="https://mail.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-4 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/16 text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              Otevřít Gmail
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {user && (
            <div className="mt-5 pt-4 border-t border-slate-200/70 dark:border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => onSignOut()}
                className="text-xs text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Odhlásit účet
              </button>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 min-h-0 flex bg-[#F4F5FA] dark:bg-[#121024] text-[#1B1D30] dark:text-slate-100 overflow-hidden">
      {/* Left Folders Rail */}
      <aside className="hidden md:flex w-[224px] shrink-0 flex-col p-4 bg-white/80 dark:bg-[#18152C] border-r border-slate-200/80 dark:border-white/10">
        <div className="flex items-center gap-2.5 px-2 pb-4 mb-2 border-b border-slate-200/70 dark:border-white/10">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt=""
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover shrink-0"
            />
          ) : (
            <span className="w-8 h-8 rounded-full bg-[#5B4CE6] text-white text-xs font-semibold inline-flex items-center justify-center shrink-0">
              {(user.displayName || user.email || 'U')[0].toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">
              {user.displayName || 'Účet Google'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {user.email}
            </div>
          </div>
        </div>

        <nav aria-label="Složky Gmail" className="space-y-1 flex-1">
          {FOLDERS.map((item) => {
            const Icon = item.icon;
            const active = folder === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFolder(item.id)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#5B4CE6]/15 text-[#4338CA] dark:text-indigo-200'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-1.5">
          <a
            href="https://mail.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8 flex items-center justify-between"
          >
            <span>Otevřít mail.google.com</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </a>
          <button
            type="button"
            onClick={() => onSignOut()}
            className="w-full px-3 py-2 rounded-xl text-xs text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50/70 dark:hover:bg-red-950/30 flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Odhlásit se
          </button>
        </div>
      </aside>

      {/* Center Message List */}
      <section className="w-full md:w-[360px] lg:w-[390px] shrink-0 flex flex-col bg-white dark:bg-[#151229] border-r border-slate-200/80 dark:border-white/10 min-h-0">
        <div className="p-3 border-b border-slate-200/70 dark:border-white/10 flex items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActiveQuery(searchDraft.trim());
            }}
            className="flex-1 flex items-center gap-2 h-9 px-3 rounded-full bg-slate-100 dark:bg-white/8 border border-transparent focus-within:border-[#5B4CE6]"
          >
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Hledat v e-mailech…"
              aria-label="Hledat v e-mailech"
              className="flex-1 min-w-0 bg-transparent text-xs focus:outline-none"
            />
          </form>
          <button
            type="button"
            onClick={() => loadInbox()}
            disabled={loading}
            aria-label="Obnovit poštu"
            title="Obnovit poštu"
            className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Mobile folder pills */}
        <div className="flex md:hidden items-center gap-1.5 px-3 py-2 border-b border-slate-200/70 dark:border-white/10 overflow-x-auto no-scrollbar">
          {FOLDERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFolder(item.id)}
              className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                folder === item.id
                  ? 'bg-[#5B4CE6] text-white'
                  : 'bg-slate-100 dark:bg-white/8 text-slate-600 dark:text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/8">
          {loadError && (
            <div className="p-4 text-xs text-red-600 dark:text-red-300 bg-red-50/70 dark:bg-red-950/30">
              {loadError}
            </div>
          )}

          {loading ? (
            <div className="p-4 space-y-3" aria-label="Načítám zprávy">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="space-y-2 animate-pulse">
                  <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-white/10" />
                  <div className="h-3 w-full rounded bg-slate-100 dark:bg-white/6" />
                  <div className="h-3 w-4/5 rounded bg-slate-100 dark:bg-white/6" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="p-10 text-center text-slate-500 dark:text-slate-400">
              <Inbox className="w-8 h-8 mx-auto mb-2.5 opacity-45" />
              <p className="text-sm font-medium">Žádné zprávy</p>
              <p className="text-xs mt-1">
                {activeQuery
                  ? 'Vyhledávání neodpovídá žádný e-mail.'
                  : 'V této složce momentálně nejsou žádné zprávy.'}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const selected = msg.id === selectedId;
              return (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => setSelectedId(msg.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#5B4CE6]/10 dark:bg-[#5B4CE6]/18'
                      : 'hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs truncate flex items-center gap-1.5 ${
                        msg.isUnread
                          ? 'font-bold text-slate-950 dark:text-white'
                          : 'font-medium text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {msg.isUnread && (
                        <span className="w-2 h-2 rounded-full bg-[#5B4CE6] shrink-0" />
                      )}
                      {msg.senderName}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono-tabular shrink-0">
                      {msg.dateLabel}
                    </span>
                  </div>
                  <div
                    className={`mt-1 text-xs truncate ${
                      msg.isUnread
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {msg.subject}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                    {msg.snippet}
                  </div>
                  {(msg.hasAttachments || msg.isStarred) && (
                    <div className="mt-1.5 flex items-center gap-2 text-[10.5px] text-slate-400">
                      {msg.isStarred && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                      {msg.hasAttachments && (
                        <span className="inline-flex items-center gap-1">
                          <Paperclip className="w-3 h-3" />
                          Příloha
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Right Reading Pane */}
      <article className="hidden md:flex flex-1 min-w-0 flex-col bg-slate-50/70 dark:bg-[#100E20] overflow-y-auto">
        {selectedMessage ? (
          <div className="max-w-[760px] w-full mx-auto p-7">
            <div className="p-7 rounded-3xl bg-white dark:bg-[#18152C] border border-slate-200/80 dark:border-white/10 shadow-xs">
              <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200/70 dark:border-white/10">
                <div className="min-w-0">
                  <h1 className="text-xl font-semibold leading-snug">
                    {selectedMessage.subject}
                  </h1>
                  <div className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {selectedMessage.senderName}
                    </span>
                    {selectedMessage.senderEmail && (
                      <span className="text-slate-400 ml-1.5">
                        &lt;{selectedMessage.senderEmail}&gt;
                      </span>
                    )}
                  </div>
                  {selectedMessage.to && (
                    <div className="mt-0.5 text-[11.5px] text-slate-400 truncate">
                      Komu: {selectedMessage.to}
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <span className="text-xs text-slate-400 font-mono-tabular">
                    {selectedMessage.dateLabel}
                  </span>
                  <a
                    href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(selectedMessage.threadId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/16 text-[11px] font-medium inline-flex items-center gap-1.5"
                  >
                    Odpovědět v Gmailu
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <div className="mt-6 text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                {selectedMessage.bodyText}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-slate-400">
            <Mail className="w-10 h-10 mb-3 opacity-35" />
            <p className="text-sm font-medium">Vyberte e-mail ze seznamu</p>
          </div>
        )}
      </article>
    </main>
  );
}
