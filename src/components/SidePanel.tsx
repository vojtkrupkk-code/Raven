import { useEffect, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Calculator,
  Clock,
  Languages,
  NotebookPen,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { callRavenTranslate } from '../core/desktopBridge';
import { evaluateSafeMath, formatCzechNumber } from '../core/instantAnswers';
import type { Bookmark as BookmarkType, HistoryRecord, ReadingListItem } from '../core/types';
import { formatDomain, RAVEN_AI_URL } from '../core/urlUtils';

export type SidePanelTab = 'bookmarks' | 'reading' | 'history' | 'notes' | 'translate' | 'calc';

interface SidePanelProps {
  open: boolean;
  activeTab: SidePanelTab;
  bookmarks: BookmarkType[];
  readingList: ReadingListItem[];
  history: HistoryRecord[];
  currentUrl: string;
  currentTitle: string;
  onChangeTab: (tab: SidePanelTab) => void;
  onClose: () => void;
  onNavigate: (url: string, title?: string) => void;
  onToggleReadingList: (url: string, title: string) => void;
  onDeleteBookmark: (id: string) => void;
}

const TABS: Array<{ id: SidePanelTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'bookmarks', label: 'Záložky', icon: Bookmark },
  { id: 'reading', label: 'Ke čtení', icon: BookOpen },
  { id: 'history', label: 'Historie', icon: Clock },
  { id: 'notes', label: 'Poznámky', icon: NotebookPen },
  { id: 'translate', label: 'Překlad', icon: Languages },
  { id: 'calc', label: 'Kalkulačka', icon: Calculator },
];

export function SidePanel({
  open,
  activeTab,
  bookmarks,
  readingList,
  history,
  currentUrl,
  currentTitle,
  onChangeTab,
  onClose,
  onNavigate,
  onToggleReadingList,
  onDeleteBookmark,
}: SidePanelProps) {
  const [note, setNote] = useState(() => {
    try {
      return localStorage.getItem('raven_quick_note') || '';
    } catch {
      return '';
    }
  });
  const [translateIn, setTranslateIn] = useState('');
  const [translateOut, setTranslateOut] = useState('');
  const [translating, setTranslating] = useState(false);
  const [calcExpr, setCalcExpr] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem('raven_quick_note', note);
    } catch {
      // ignore
    }
  }, [note]);

  if (!open) return null;

  const isInReadingList = readingList.some((r) => r.url === currentUrl);
  const canSaveReading = !currentUrl.startsWith('raven://') || currentUrl.startsWith('raven://search');
  const calcResult = calcExpr.trim() ? evaluateSafeMath(calcExpr) : null;

  const runTranslate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!translateIn.trim() || translating) return;
    setTranslating(true);
    try {
      const res = await callRavenTranslate(translateIn.trim(), 'auto', 'cs');
      setTranslateOut(res.translatedText);
    } catch {
      setTranslateOut('Překlad se nepodařilo načíst.');
    } finally {
      setTranslating(false);
    }
  };

  return (
    <aside
      aria-label="Postranní panel Raven"
      className="w-[300px] max-w-[85vw] shrink-0 flex flex-col bg-white/95 dark:bg-[#161329] border-l border-slate-200 dark:border-white/10 text-slate-900 dark:text-white z-30"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-white/10">
        <span className="text-sm font-semibold">
          {TABS.find((t) => t.id === activeTab)?.label || 'Panel'}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Zavřít postranní panel"
          className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tab Icon Strip */}
      <div className="grid grid-cols-6 gap-1 px-2 py-2 border-b border-slate-200 dark:border-white/8">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              title={tab.label}
              aria-label={tab.label}
              className={`h-8 rounded-lg inline-flex items-center justify-center transition cursor-pointer ${
                active
                  ? 'bg-[#5B4CE6] text-white'
                  : 'text-slate-500 dark:text-[#A4A0C3] hover:bg-slate-100 dark:hover:bg-white/8'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
        {activeTab === 'bookmarks' && (
          bookmarks.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#9D98BD] py-4 text-center">
              Zatím žádné záložky.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {bookmarks.map((bm) => (
                <li key={bm.id} className="flex items-center gap-2 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/6">
                  <button
                    type="button"
                    onClick={() => onNavigate(bm.url, bm.title)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-medium truncate">{bm.title}</div>
                    <div className="text-[11px] text-slate-400 font-mono-tabular truncate">
                      {formatDomain(bm.url)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBookmark(bm.id)}
                    aria-label={`Smazat ${bm.title}`}
                    className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )
        )}

        {activeTab === 'reading' && (
          <div className="space-y-3">
            {canSaveReading && (
              <button
                type="button"
                onClick={() => onToggleReadingList(currentUrl, currentTitle)}
                className="w-full py-2 px-3 rounded-xl bg-[#5B4CE6] hover:bg-[#4E3FD9] text-white text-xs font-medium cursor-pointer"
              >
                {isInReadingList ? 'Odebrat aktuální stránku' : 'Uložit aktuální stránku ke čtení'}
              </button>
            )}
            {readingList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#9D98BD] py-4 text-center">
                Seznam ke čtení je prázdný.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {readingList.map((item) => (
                  <li key={item.id} className="flex items-center gap-2 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/6">
                    <button
                      type="button"
                      onClick={() => onNavigate(item.url, item.title)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="text-xs font-medium truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-400 font-mono-tabular truncate">
                        {formatDomain(item.url)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleReadingList(item.url, item.title)}
                      aria-label={`Odebrat ${item.title}`}
                      className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          history.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#9D98BD] py-4 text-center">
              Historie je prázdná.
            </p>
          ) : (
            <ul className="space-y-1">
              {history.slice(0, 40).map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(h.url, h.title)}
                    className="w-full p-2 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-white/6 cursor-pointer"
                  >
                    <div className="text-xs font-medium truncate">{h.title}</div>
                    <div className="text-[11px] text-slate-400 font-mono-tabular truncate">
                      {formatDomain(h.url)}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}

        {activeTab === 'notes' && (
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Vaše poznámky se ukládají automaticky…"
            className="w-full h-[360px] p-3 rounded-xl bg-slate-100 dark:bg-white/6 border border-slate-200 dark:border-white/10 text-xs leading-relaxed resize-none focus:outline-none focus:border-[#5B4CE6]"
          />
        )}

        {activeTab === 'translate' && (
          <form onSubmit={runTranslate} className="space-y-2.5">
            <textarea
              value={translateIn}
              onChange={(e) => setTranslateIn(e.target.value)}
              placeholder="Vložte text k překladu do češtiny…"
              rows={4}
              className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-white/6 border border-slate-200 dark:border-white/10 text-xs resize-none focus:outline-none focus:border-[#5B4CE6]"
            />
            <button
              type="submit"
              disabled={translating}
              className="w-full py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4E3FD9] text-white text-xs font-medium cursor-pointer"
            >
              {translating ? 'Překládám…' : 'Přeložit'}
            </button>
            {translateOut && (
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-white/6 text-xs leading-relaxed">
                {translateOut}
              </div>
            )}
          </form>
        )}

        {activeTab === 'calc' && (
          <div className="space-y-3">
            <input
              type="text"
              value={calcExpr}
              onChange={(e) => setCalcExpr(e.target.value)}
              placeholder="Např. sqrt(144) + 12*3"
              className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-white/6 border border-slate-200 dark:border-white/10 text-sm font-mono-tabular focus:outline-none focus:border-[#5B4CE6]"
            />
            <div className="p-3 rounded-xl bg-[#5B4CE6]/10 dark:bg-[#5B4CE6]/20 flex items-center justify-between">
              <span className="text-xs text-slate-600 dark:text-[#C5C0DE]">Výsledek</span>
              <span className="text-xl font-semibold font-mono-tabular text-[#5B4CE6] dark:text-[#D9D4FF]">
                {calcResult !== null ? formatCzechNumber(calcResult) : '—'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '(', ')', '^', '+', 'C'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCalcExpr((prev) => (k === 'C' ? '' : prev + k))}
                  className={`h-9 rounded-lg text-xs font-medium font-mono-tabular cursor-pointer ${
                    k === 'C'
                      ? 'col-span-2 bg-red-500/15 text-red-600 dark:text-red-300'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer shortcut to Raven AI */}
      <div className="p-3 border-t border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => onNavigate(RAVEN_AI_URL, 'Raven AI')}
          className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/6 dark:hover:bg-white/12 text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#5B4CE6] dark:text-[#B4ABFF]" />
          Otevřít Raven AI
        </button>
      </div>
    </aside>
  );
}
