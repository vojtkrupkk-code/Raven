import { useEffect, useId, useRef, useState } from 'react';
import { Bookmark, Clock, Globe, Search, X } from 'lucide-react';
import { fetchLiveSuggestionsClient } from '../core/desktopBridge';
import type { Bookmark as BookmarkType, HistoryRecord, SuggestionItem } from '../core/types';

interface SearchInputProps {
  initialValue?: string;
  placeholder?: string;
  size?: 'hero' | 'compact';
  variant?: 'default' | 'glass' | 'search-pill';
  shortcutHint?: string;
  enableSuggestions: boolean;
  bookmarks: BookmarkType[];
  history: HistoryRecord[];
  autoFocus?: boolean;
  inputRefExternal?: React.RefObject<HTMLInputElement | null>;
  ariaLabel?: string;
  onSubmit: (value: string) => void;
  onSelectUrl?: (url: string, title?: string) => void;
}

export function SearchInput({
  initialValue = '',
  placeholder = 'Hledat na webu...',
  size = 'hero',
  variant = 'default',
  shortcutHint,
  enableSuggestions,
  bookmarks,
  history,
  autoFocus = false,
  inputRefExternal,
  ariaLabel = 'Vyhledávání Raven',
  onSubmit,
  onSelectUrl,
}: SearchInputProps) {
  const [value, setValue] = useState(initialValue);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [isFetching, setIsFetching] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const localInputRef = useRef<HTMLInputElement>(null);
  const inputRef = inputRefExternal || localInputRef;
  const listboxId = useId();

  useEffect(() => {
    setValue(initialValue);
  }, [initialValue]);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus, inputRef]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setActiveIdx(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = value.trim();
    if (!enableSuggestions || trimmed.length < 2) {
      setSuggestions([]);
      setIsFetching(false);
      return;
    }

    const lower = trimmed.toLowerCase();
    const localMatches: SuggestionItem[] = [];
    const seen = new Set<string>();

    for (const bm of bookmarks) {
      if (bm.title.toLowerCase().includes(lower) || bm.url.toLowerCase().includes(lower)) {
        const key = bm.url.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          localMatches.push({ text: bm.title, source: 'bookmark', url: bm.url });
        }
      }
      if (localMatches.length >= 2) break;
    }

    for (const h of history) {
      if (h.title.toLowerCase().includes(lower) || h.url.toLowerCase().includes(lower)) {
        const key = h.url.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          localMatches.push({ text: h.title, source: 'history', url: h.url });
        }
      }
      if (localMatches.length >= 3) break;
    }

    setSuggestions(localMatches);

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsFetching(true);
      try {
        const fetched = await fetchLiveSuggestionsClient(trimmed, controller.signal);
        const remote = fetched.filter(
          (item) => !localMatches.some((lm) => lm.text.toLowerCase() === item.text.toLowerCase())
        );
        setSuggestions([...localMatches, ...remote].slice(0, 7));
      } catch {
        // Ignore aborted or transient suggestion failures
      } finally {
        setIsFetching(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value, enableSuggestions, bookmarks, history]);

  const handleSelectSuggestion = (item: SuggestionItem) => {
    setIsOpen(false);
    setActiveIdx(-1);
    if (item.url && onSelectUrl) {
      onSelectUrl(item.url, item.text);
      return;
    }
    setValue(item.text);
    onSubmit(item.text);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeIdx >= 0 && suggestions[activeIdx]) {
      handleSelectSuggestion(suggestions[activeIdx]);
      return;
    }
    const trimmed = value.trim();
    if (!trimmed) return;
    setIsOpen(false);
    setActiveIdx(-1);
    onSubmit(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setActiveIdx(-1);
    }
  };

  const isHero = size === 'hero';
  const showDropdown = isOpen && enableSuggestions && (suggestions.length > 0 || isFetching);

  const wrapperClass =
    variant === 'glass'
      ? 'h-[56px] px-5 rounded-full bg-white/72 dark:bg-[#171B30]/80 backdrop-blur-xl border border-white/65 dark:border-white/15 shadow-[0_12px_36px_rgba(24,20,66,0.18)] hover:bg-white/82 dark:hover:bg-[#1C213A]/85 focus-within:bg-white/92 dark:focus-within:bg-[#1D223D]/95 focus-within:ring-2 focus-within:ring-indigo-300/60'
      : variant === 'search-pill'
        ? 'h-[48px] px-5 rounded-full bg-white/82 dark:bg-[#181D33]/90 backdrop-blur-xl border border-white/75 dark:border-white/15 shadow-[0_4px_20px_rgba(30,27,75,0.08)] hover:bg-white/95 dark:hover:bg-[#1E2440] focus-within:bg-white dark:focus-within:bg-[#1E2440] focus-within:ring-2 focus-within:ring-indigo-400/50'
        : isHero
          ? 'h-[54px] px-4 rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/90 dark:border-slate-700/80 shadow-[0_2px_12px_rgba(15,23,42,0.04)] hover:border-slate-300 dark:hover:border-slate-600 focus-within:border-blue-600 dark:focus-within:border-blue-500'
          : 'h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200/90 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 focus-within:border-blue-600 dark:focus-within:border-blue-500';

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} role="search" className="relative">
        <div className={`flex items-center w-full transition-all duration-150 ${wrapperClass}`}>
          {variant !== 'search-pill' && (
            <Search
              className={`shrink-0 ${
                variant === 'glass'
                  ? 'w-5 h-5 mr-3.5 text-slate-600 dark:text-slate-300'
                  : isHero
                    ? 'w-[19px] h-[19px] mr-3 text-slate-400 dark:text-slate-500'
                    : 'w-4 h-4 mr-2.5 text-slate-400 dark:text-slate-500'
              }`}
              aria-hidden="true"
            />
          )}

          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setIsOpen(true);
              setActiveIdx(-1);
            }}
            onFocus={() => {
              if (value.trim().length >= 2) setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={ariaLabel}
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls={listboxId}
            aria-autocomplete="list"
            className={`w-full bg-transparent focus:outline-none ${
              variant === 'glass'
                ? 'text-[16px] text-[#1E1E32] dark:text-white placeholder:text-slate-600/80 dark:placeholder:text-slate-300/75'
                : variant === 'search-pill'
                  ? 'text-[15.5px] font-medium text-[#1E1E32] dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400'
                  : isHero
                    ? 'text-[16px] text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-slate-500'
                    : 'text-[14.5px] text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-slate-500'
            }`}
          />

          {value && (
            <button
              type="button"
              onClick={() => {
                setValue('');
                setSuggestions([]);
                inputRef.current?.focus();
              }}
              aria-label="Vymazat vyhledávací pole"
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-full transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {variant === 'glass' && !value && shortcutHint && (
            <span
              aria-hidden="true"
              className="ml-2 px-2.5 py-1 rounded-lg bg-slate-900/10 dark:bg-white/12 text-[12px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 select-none"
            >
              {shortcutHint}
            </span>
          )}

          {variant === 'search-pill' && (
            <button
              type="submit"
              aria-label="Vyhledat"
              className="ml-1.5 p-2 rounded-full text-[#4C51BF] dark:text-indigo-300 hover:bg-indigo-500/10 transition-colors cursor-pointer shrink-0"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
          )}

          {variant === 'glass' && value && (
            <button
              type="submit"
              aria-label="Vyhledat"
              className="ml-1.5 px-4 py-1.5 rounded-full text-xs font-medium text-white bg-[#4338CA] hover:bg-[#3730A3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Hledat
            </button>
          )}

          {variant === 'default' && (
            <button
              type="submit"
              aria-label="Vyhledat"
              className={`ml-1.5 shrink-0 font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors whitespace-nowrap cursor-pointer ${
                isHero ? 'px-4 py-2 text-sm rounded-xl' : 'px-3.5 py-1.5 text-xs rounded-lg'
              }`}
            >
              Hledat
            </button>
          )}
        </div>
      </form>

      {showDropdown && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Návrhy vyhledávání"
          className="absolute left-0 right-0 top-full mt-2 py-2 bg-white/95 dark:bg-[#15192E]/95 backdrop-blur-xl border border-white/70 dark:border-white/15 rounded-2xl shadow-[0_16px_40px_rgba(24,20,66,0.22)] z-50 overflow-hidden"
        >
          {suggestions.map((item, idx) => {
            const isActive = idx === activeIdx;
            return (
              <li key={`${item.source}-${item.text}-${idx}`} role="option" aria-selected={isActive}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectSuggestion(item);
                  }}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left text-[14px] transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-indigo-50/90 dark:bg-indigo-500/20 text-[#1E1E32] dark:text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    {item.source === 'bookmark' ? (
                      <Bookmark className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    ) : item.source === 'history' ? (
                      <Clock className="w-4 h-4 shrink-0 text-slate-400" />
                    ) : item.source === 'wikipedia' ? (
                      <Globe className="w-4 h-4 shrink-0 text-slate-400" />
                    ) : (
                      <Search className="w-4 h-4 shrink-0 text-slate-400" />
                    )}
                    <span className="truncate">{item.text}</span>
                  </span>
                  <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
                    {item.source === 'bookmark'
                      ? 'Záložka'
                      : item.source === 'history'
                        ? 'Historie'
                        : item.source === 'wikipedia'
                          ? 'Wikipedie'
                          : 'Návrh'}
                  </span>
                </button>
              </li>
            );
          })}
          {suggestions.length === 0 && isFetching && (
            <li className="px-4 py-2.5 text-xs text-slate-400 dark:text-slate-500">
              Načítám návrhy…
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
