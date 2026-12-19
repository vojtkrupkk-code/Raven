import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { streamRavenAiChat, type RavenAiChatMode } from '../../core/desktopBridge';
import { RavenLogo } from '../RavenLogo';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
}

interface ChatSession {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

interface RavenAiAppProps {
  initialQuery?: string;
  onGoHome: () => void;
}

const STORAGE_KEY = 'raven_ai_sessions_v1';

const STARTER_PROMPTS = [
  {
    title: 'Napiš profesionální e-mail',
    prompt: 'Pomoz mi napsat stručný a zdvořilý e-mail se žádostí o schůzku příští týden.',
  },
  {
    title: 'Vysvětli složité téma jednoduše',
    prompt: 'Vysvětli jednoduše a lidsky, jak funguje kvantový počítač a k čemu je dobrý.',
  },
  {
    title: 'Naplánuj víkendový výlet',
    prompt: 'Navrhni konkrétní dvoudenní itinerář na víkend v Českém Švýcarsku včetně praktických tipů.',
  },
  {
    title: 'Kdo tě vytvořil?',
    prompt: 'Kdo tě vytvořil a co všechno v prohlížeči Raven umíš?',
  },
];

function createEmptySession(): ChatSession {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'Nová konverzace',
    updatedAt: Date.now(),
    messages: [],
  };
}

/**
 * Safe structured renderer for AI responses (code fences, bullet lists, headings, bold spans) — zero dangerouslySetInnerHTML.
 */
function FormattedAiText({ text }: { text: string }) {
  const [copiedBlock, setCopiedBlock] = useState<number | null>(null);

  const segments = text.split(/(```[\s\S]*?```)/g);

  const renderInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold text-slate-950 dark:text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={idx}
            className="px-1.5 py-0.5 rounded bg-indigo-500/12 dark:bg-white/12 text-[12.5px] font-mono-tabular"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  return (
    <div className="space-y-2.5 text-[14.5px] leading-[1.68]">
      {segments.map((seg, segIdx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3).trim();
          const firstNl = inner.indexOf('\n');
          const lang = firstNl > 0 && firstNl < 20 ? inner.slice(0, firstNl).trim() : '';
          const code = lang ? inner.slice(firstNl + 1) : inner;

          return (
            <div
              key={segIdx}
              className="rounded-2xl overflow-hidden bg-[#111528] text-slate-100 border border-white/10 my-2"
            >
              <div className="px-3.5 py-1.5 bg-white/5 border-b border-white/10 flex items-center justify-between text-[11px] text-slate-300">
                <span className="font-mono-tabular">{lang || 'kód'}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(code).catch(() => {});
                    setCopiedBlock(segIdx);
                    setTimeout(() => setCopiedBlock(null), 1600);
                  }}
                  className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                >
                  {copiedBlock === segIdx ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      Zkopírováno
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Kopírovat
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3.5 overflow-x-auto text-xs font-mono-tabular leading-relaxed">
                <code>{code}</code>
              </pre>
            </div>
          );
        }

        const lines = seg.split('\n');
        return (
          <div key={segIdx} className="space-y-1.5">
            {lines.map((rawLine, lineIdx) => {
              const line = rawLine.trim();
              if (!line) return <div key={lineIdx} className="h-1" />;

              if (/^#{1,3}\s+/.test(line)) {
                return (
                  <h3 key={lineIdx} className="text-[15.5px] font-semibold pt-1.5">
                    {renderInline(line.replace(/^#{1,3}\s+/, ''))}
                  </h3>
                );
              }
              if (/^[-*•]\s+/.test(line)) {
                return (
                  <div key={lineIdx} className="flex items-start gap-2.5 pl-1">
                    <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-[#4338CA] dark:bg-indigo-400 shrink-0" />
                    <span>{renderInline(line.replace(/^[-*•]\s+/, ''))}</span>
                  </div>
                );
              }
              if (/^\d+[.)]\s+/.test(line)) {
                const num = line.match(/^(\d+[.)])\s+/)?.[1] || '1.';
                return (
                  <div key={lineIdx} className="flex items-start gap-2 pl-1">
                    <span className="font-semibold text-[#4338CA] dark:text-indigo-300 shrink-0 font-mono-tabular">
                      {num}
                    </span>
                    <span>{renderInline(line.replace(/^\d+[.)]\s+/, ''))}</span>
                  </div>
                );
              }
              return <p key={lineIdx}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

export function RavenAiApp({ initialQuery, onGoHome }: RavenAiAppProps) {
  const consumedInitialRef = useRef<string>('');
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatSession[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [createEmptySession()];
  });
  const [activeId, setActiveId] = useState<string>(() => sessions[0]?.id || '');
  const [aiMode, setAiMode] = useState<RavenAiChatMode>('fast');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  const activeSession = sessions.find((s) => s.id === activeId) || sessions[0];

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 30)));
    } catch {
      // ignore
    }
  }, [sessions]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, sending]);

  const handleNewChat = () => {
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setError(null);
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== id);
      if (filtered.length === 0) {
        const fresh = createEmptySession();
        setActiveId(fresh.id);
        return [fresh];
      }
      if (id === activeId) {
        setActiveId(filtered[0].id);
      }
      return filtered;
    });
  };

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending || !activeSession) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      createdAt: Date.now(),
    };

    const nextMessages = [...activeSession.messages, userMsg];
    const nextTitle =
      activeSession.messages.length === 0
        ? trimmed.length > 42
          ? `${trimmed.slice(0, 42)}…`
          : trimmed
        : activeSession.title;

    const aiMsgId = `a-${Date.now()}`;
    const placeholderMsg: ChatMessage = {
      id: aiMsgId,
      role: 'assistant',
      text: '',
      createdAt: Date.now(),
    };

    const controller = new AbortController();
    streamAbortRef.current?.abort();
    streamAbortRef.current = controller;

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, title: nextTitle, updatedAt: Date.now(), messages: [...nextMessages, placeholderMsg] }
          : s
      )
    );
    setInput('');
    setError(null);
    setSending(true);

    try {
      const finalReply = await streamRavenAiChat(
        nextMessages.map((m) => ({ role: m.role, text: m.text })),
        aiMode,
        (chunk) => {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === activeSession.id
                ? {
                    ...s,
                    updatedAt: Date.now(),
                    messages: s.messages.map((m) =>
                      m.id === aiMsgId ? { ...m, text: m.text + chunk } : m
                    ),
                  }
                : s
            )
          );
        },
        controller.signal
      );

      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                updatedAt: Date.now(),
                messages: s.messages.map((m) =>
                  m.id === aiMsgId ? { ...m, text: finalReply } : m
                ),
              }
            : s
        )
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? { ...s, messages: s.messages.filter((m) => m.id !== aiMsgId || m.text.trim().length > 0) }
            : s
        )
      );
      setError(err instanceof Error ? err.message : 'Raven AI momentálně neodpovídá.');
    } finally {
      if (streamAbortRef.current === controller) streamAbortRef.current = null;
      setSending(false);
    }
  };

  useEffect(() => {
    const q = (initialQuery || '').trim();
    if (!q || consumedInitialRef.current === q) return;
    consumedInitialRef.current = q;
    void sendMessage(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className="flex-1 flex min-h-0 bg-gradient-to-br from-[#C4CBFB] via-[#ECEAF7] to-[#FDE7DC] dark:from-[#0F1327] dark:via-[#151933] dark:to-[#1F1A33] text-[#1B1D30] dark:text-slate-100 overflow-hidden">
      {/* Sidebar: Saved Conversations */}
      <aside className="hidden md:flex w-[264px] shrink-0 flex-col bg-white/50 dark:bg-[#111528]/80 backdrop-blur-xl border-r border-white/60 dark:border-white/10 p-3.5">
        <div className="flex items-center justify-between gap-2 px-1.5 pb-3 mb-2 border-b border-slate-300/35 dark:border-white/10">
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#7C3AED] text-white inline-flex items-center justify-center shadow-xs">
              <RavenLogo className="w-5 h-5 text-white" />
            </span>
            <span className="font-semibold text-sm">Raven AI</span>
          </button>
          <button
            type="button"
            onClick={handleNewChat}
            title="Nová konverzace"
            className="p-1.5 rounded-xl bg-white/75 hover:bg-white dark:bg-white/10 dark:hover:bg-white/18 text-[#4338CA] dark:text-indigo-300 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleNewChat}
          className="mb-3 w-full h-9 px-3 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Nový chat
        </button>

        {/* Speed vs Depth mode toggle */}
        <div
          role="group"
          aria-label="Režim Raven AI"
          className="mb-3 grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/55 dark:bg-white/6 border border-white/60 dark:border-white/10 text-[11px] font-medium"
        >
          <button
            type="button"
            onClick={() => setAiMode('fast')}
            className={`py-1.5 rounded-lg transition cursor-pointer ${
              aiMode === 'fast'
                ? 'bg-[#4338CA] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
            }`}
          >
            Rychlý
          </button>
          <button
            type="button"
            onClick={() => setAiMode('smart')}
            className={`py-1.5 rounded-lg transition cursor-pointer ${
              aiMode === 'smart'
                ? 'bg-[#4338CA] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
            }`}
          >
            Hloubkový
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1">
          {sessions.map((s) => {
            const active = s.id === activeSession?.id;
            return (
              <div
                key={s.id}
                className={`group flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs transition ${
                  active
                    ? 'bg-white/85 dark:bg-white/12 font-semibold text-[#1B1D30] dark:text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/45 dark:hover:bg-white/6'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveId(s.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span className="truncate">{s.title}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSession(s.id)}
                  aria-label={`Smazat chat ${s.title}`}
                  className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-500 rounded cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="pt-3 mt-2 border-t border-slate-300/35 dark:border-white/10 px-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          Vyvinuto Týmem ze společnosti Raven
        </div>
      </aside>

      {/* Main Chat Area */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Mobile Header */}
        <div className="md:hidden px-4 py-3 bg-white/55 dark:bg-[#13172C]/85 backdrop-blur-xl border-b border-white/60 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#4338CA] dark:text-indigo-300" />
            <span className="font-semibold text-sm">Raven AI</span>
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            className="px-3 py-1 rounded-full bg-[#4338CA] text-white text-xs font-medium cursor-pointer"
          >
            Nový chat
          </button>
        </div>

        {/* Messages Scroll Container */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          <div className="max-w-[780px] mx-auto">
            {activeSession.messages.length === 0 ? (
              <div className="py-10 sm:py-16 flex flex-col items-center text-center">
                <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#4F46E5] to-[#7C3AED] text-white inline-flex items-center justify-center shadow-lg mb-5">
                  <RavenLogo className="w-9 h-9 text-white" />
                </div>
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em]">
                  Ahoj, jsem Raven AI
                </h1>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-md leading-relaxed">
                  Tvůj inteligentní asistent vyvinutý Týmem ze společnosti Raven. Zeptej se na cokoliv — od psaní textů a kódu až po plánování či vysvětlení témat.
                </p>

                <div className="mt-8 w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      className="p-4 rounded-2xl bg-white/68 hover:bg-white/92 dark:bg-white/7 dark:hover:bg-white/12 backdrop-blur-xl border border-white/80 dark:border-white/15 transition text-left cursor-pointer shadow-xs"
                    >
                      <div className="text-xs font-semibold text-[#4338CA] dark:text-indigo-300">
                        {item.title}
                      </div>
                      <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {item.prompt}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-5 pb-4">
                {activeSession.messages
                  .filter((msg) => msg.role === 'user' || msg.text.length > 0)
                  .map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                    {msg.role === 'user' ? (
                      <div className="max-w-[82%] px-4 py-3 rounded-3xl rounded-br-md bg-[#4338CA] text-white text-[14.5px] leading-relaxed shadow-sm whitespace-pre-wrap">
                        {msg.text}
                      </div>
                    ) : (
                      <div className="max-w-[92%] p-4 sm:p-5 rounded-3xl rounded-bl-md bg-white/78 dark:bg-white/8 backdrop-blur-xl border border-white/80 dark:border-white/15 shadow-xs">
                        <div className="flex items-center justify-between gap-3 mb-2">
                          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#4338CA] dark:text-indigo-300">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Raven AI</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(msg.text).catch(() => {});
                              setCopiedId(msg.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-500" />
                                Zkopírováno
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Kopírovat
                              </>
                            )}
                          </button>
                        </div>
                        <FormattedAiText text={msg.text} />
                      </div>
                    )}
                  </div>
                ))}

                {sending &&
                  !activeSession.messages[activeSession.messages.length - 1]?.text && (
                    <div className="flex justify-start">
                      <div className="px-5 py-4 rounded-3xl bg-white/70 dark:bg-white/8 backdrop-blur-xl border border-white/75 dark:border-white/15 inline-flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-[#4338CA] animate-bounce" />
                        <span className="w-2 h-2 rounded-full bg-[#6366F1] animate-bounce [animation-delay:120ms]" />
                        <span className="w-2 h-2 rounded-full bg-[#818CF8] animate-bounce [animation-delay:240ms]" />
                        <span className="ml-1">Raven AI připravuje odpověď…</span>
                      </div>
                    </div>
                  )}

                {error && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-2xl bg-red-50/90 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-3"
                  >
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const lastUser = [...activeSession.messages]
                          .reverse()
                          .find((m) => m.role === 'user');
                        if (lastUser) void sendMessage(lastUser.text);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-medium shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Zkusit znovu
                    </button>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            )}
          </div>
        </div>

        {/* Composer */}
        <div className="px-4 sm:px-8 pb-5 pt-2">
          <form
            onSubmit={handleSubmit}
            className="max-w-[780px] mx-auto flex items-end gap-2 p-2 pl-4 rounded-3xl bg-white/85 dark:bg-[#171B32]/92 backdrop-blur-xl border border-white/85 dark:border-white/15 shadow-[0_12px_32px_rgba(30,27,75,0.1)] focus-within:ring-2 focus-within:ring-indigo-400/60"
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              placeholder="Napište zprávu pro Raven AI…"
              aria-label="Zpráva pro Raven AI"
              className="flex-1 max-h-[140px] py-2 bg-transparent text-sm resize-none focus:outline-none text-[#1B1D30] dark:text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label="Odeslat zprávu"
              className="w-10 h-10 rounded-2xl bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-45 text-white inline-flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
