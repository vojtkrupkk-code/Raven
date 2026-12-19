import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Clock,
  Copy,
  Languages,
  Loader2,
  Sparkles,
  Star,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { callRavenTranslate } from '../../core/desktopBridge';

interface LanguageOption {
  code: string;
  name: string;
  speechLang: string;
}

const LANGUAGES: LanguageOption[] = [
  { code: 'cs', name: 'Čeština', speechLang: 'cs-CZ' },
  { code: 'en', name: 'Angličtina', speechLang: 'en-US' },
  { code: 'de', name: 'Němčina', speechLang: 'de-DE' },
  { code: 'sk', name: 'Slovenština', speechLang: 'sk-SK' },
  { code: 'es', name: 'Španělština', speechLang: 'es-ES' },
  { code: 'fr', name: 'Francouzština', speechLang: 'fr-FR' },
  { code: 'pl', name: 'Polština', speechLang: 'pl-PL' },
  { code: 'it', name: 'Italština', speechLang: 'it-IT' },
  { code: 'uk', name: 'Ukrajinština', speechLang: 'uk-UA' },
  { code: 'pt', name: 'Portugalština', speechLang: 'pt-PT' },
  { code: 'nl', name: 'Nizozemština', speechLang: 'nl-NL' },
  { code: 'sv', name: 'Švédština', speechLang: 'sv-SE' },
  { code: 'ja', name: 'Japonština', speechLang: 'ja-JP' },
  { code: 'ko', name: 'Korejština', speechLang: 'ko-KR' },
  { code: 'zh', name: 'Čínština', speechLang: 'zh-CN' },
  { code: 'ar', name: 'Arabština', speechLang: 'ar-SA' },
  { code: 'hr', name: 'Chorvatština', speechLang: 'hr-HR' },
  { code: 'hu', name: 'Maďarština', speechLang: 'hu-HU' },
  { code: 'el', name: 'Řečtina', speechLang: 'el-GR' },
  { code: 'tr', name: 'Turečtina', speechLang: 'tr-TR' },
  { code: 'ru', name: 'Ruština', speechLang: 'ru-RU' },
  { code: 'vi', name: 'Vietnamština', speechLang: 'vi-VN' },
];

const QUICK_LANGS = ['cs', 'en', 'de', 'es'];

interface TranslationResponse {
  translatedText: string;
  detectedLanguageCode: string;
  detectedLanguageName: string;
  alternatives: string[];
  pronunciation?: string;
  usageNote?: string;
}

interface SavedTranslation {
  id: string;
  sourceLang: string;
  targetLang: string;
  sourceText: string;
  translatedText: string;
  starred: boolean;
  createdAt: number;
}

const HISTORY_STORAGE_KEY = 'raven.translate.history.v1';

function loadSavedTranslations(): SavedTranslation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

function saveTranslationsList(list: SavedTranslation[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list.slice(0, 40)));
  } catch {
    // ignore quota errors
  }
}

function getLangName(code: string): string {
  if (code === 'auto') return 'Rozpoznat jazyk';
  return LANGUAGES.find((l) => l.code === code)?.name ?? code.toUpperCase();
}

function getSpeechLocale(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.speechLang ?? 'en-US';
}

export const RavenTranslateApp: React.FC = () => {
  const [sourceLang, setSourceLang] = useState<string>('auto');
  const [targetLang, setTargetLang] = useState<string>('en');
  const [sourceText, setSourceText] = useState<string>('');
  const [result, setResult] = useState<TranslationResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [historyTab, setHistoryTab] = useState<'recent' | 'starred'>('recent');
  const [savedList, setSavedList] = useState<SavedTranslation[]>(() => loadSavedTranslations());

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    saveTranslationsList(savedList);
  }, [savedList]);

  const executeTranslate = async (
    textToTranslate: string,
    src: string,
    tgt: string,
    recordHistory = true
  ) => {
    const trimmed = textToTranslate.trim();
    if (!trimmed) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const data = await callRavenTranslate(trimmed, src, tgt, controller.signal);
      if (data.detectedLanguageCode) {
        data.detectedLanguageName = getLangName(data.detectedLanguageCode);
      }

      setResult(data);

      if (recordHistory && trimmed.length >= 2) {
        const effectiveSrc = src === 'auto' ? data.detectedLanguageCode || 'auto' : src;
        setSavedList((prev) => {
          const existing = prev.find(
            (item) =>
              item.sourceText === trimmed &&
              item.targetLang === tgt &&
              item.sourceLang === effectiveSrc
          );
          if (existing) {
            return [
              { ...existing, translatedText: data.translatedText, createdAt: Date.now() },
              ...prev.filter((i) => i.id !== existing.id),
            ];
          }
          const entry: SavedTranslation = {
            id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sourceLang: effectiveSrc,
            targetLang: tgt,
            sourceText: trimmed,
            translatedText: data.translatedText,
            starred: false,
            createdAt: Date.now(),
          };
          return [entry, ...prev].slice(0, 40);
        });
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Chyba při překladu.');
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  };

  // Auto-translate after 550ms debounce while typing
  useEffect(() => {
    const trimmed = sourceText.trim();
    if (!trimmed) {
      setResult(null);
      setError(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void executeTranslate(trimmed, sourceLang, targetLang, true);
    }, 550);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceText, sourceLang, targetLang]);

  const handleSwapLanguages = () => {
    const resolvedSource =
      sourceLang === 'auto' ? result?.detectedLanguageCode || 'cs' : sourceLang;
    const nextSource = targetLang;
    const nextTarget = resolvedSource === nextSource ? (nextSource === 'cs' ? 'en' : 'cs') : resolvedSource;
    setSourceLang(nextSource);
    setTargetLang(nextTarget);
    if (result?.translatedText) {
      setSourceText(result.translatedText);
    }
  };

  const handleCopy = async () => {
    if (!result?.translatedText) return;
    try {
      await navigator.clipboard.writeText(result.translatedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSpeak = (text: string, langCode: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = getSpeechLocale(langCode);
    window.speechSynthesis.speak(utter);
  };

  const currentSavedItem = savedList.find(
    (item) => item.sourceText === sourceText.trim() && item.targetLang === targetLang
  );

  const toggleStarCurrent = () => {
    if (!result || !sourceText.trim()) return;
    if (currentSavedItem) {
      setSavedList((prev) =>
        prev.map((i) => (i.id === currentSavedItem.id ? { ...i, starred: !i.starred } : i))
      );
    } else {
      const entry: SavedTranslation = {
        id: `tr-${Date.now()}`,
        sourceLang: sourceLang === 'auto' ? result.detectedLanguageCode || 'auto' : sourceLang,
        targetLang,
        sourceText: sourceText.trim(),
        translatedText: result.translatedText,
        starred: true,
        createdAt: Date.now(),
      };
      setSavedList((prev) => [entry, ...prev].slice(0, 40));
    }
  };

  const displayedHistory =
    historyTab === 'starred' ? savedList.filter((i) => i.starred) : savedList;

  return (
    <div className="min-h-full bg-gradient-to-br from-[#DCE0FC] via-[#F2F0FA] to-[#FDEEE6] dark:from-[#0E1226] dark:via-[#141830] dark:to-[#1E1A2E] text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#5B5FD6] to-[#3B3E9C] text-white flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Languages className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Raven Překladač
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Rychlé a přirozené překlady ve více než 22 jazycích s alternativami a výslovností
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void executeTranslate(sourceText, sourceLang, targetLang, true)}
              disabled={!sourceText.trim() || loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4E51C7] hover:bg-[#4144B3] disabled:opacity-50 text-white text-sm font-medium shadow-md shadow-indigo-500/20 transition-colors cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Přeložit
            </button>
          </div>
        </header>

        {/* Main Translator Card */}
        <section className="rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-xl shadow-indigo-950/5 overflow-hidden">
          {/* Language Bar */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 sm:px-6 py-3.5 border-b border-slate-200/70 dark:border-white/10 bg-white/50 dark:bg-white/[0.03]">
            {/* Source Languages */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setSourceLang('auto')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  sourceLang === 'auto'
                    ? 'bg-[#4E51C7] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10'
                }`}
              >
                Rozpoznat jazyk
                {sourceLang === 'auto' && result?.detectedLanguageName
                  ? ` (${result.detectedLanguageName})`
                  : ''}
              </button>
              {QUICK_LANGS.slice(0, 3).map((code) => (
                <button
                  key={`src-${code}`}
                  type="button"
                  onClick={() => setSourceLang(code)}
                  className={`hidden sm:inline-flex px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    sourceLang === code
                      ? 'bg-[#4E51C7]/15 text-[#3739A3] dark:bg-[#6E72F5]/30 dark:text-white font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10'
                  }`}
                >
                  {getLangName(code)}
                </button>
              ))}
              <select
                aria-label="Zdrojový jazyk"
                value={sourceLang}
                onChange={(e) => setSourceLang(e.target.value)}
                className="ml-auto px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-[#23294A] border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-100 focus:outline-none cursor-pointer"
              >
                <option value="auto">Automaticky</option>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Swap Button */}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleSwapLanguages}
                aria-label="Prohodit jazyky"
                title="Prohodit jazyky"
                className="p-2 rounded-full bg-white dark:bg-white/10 hover:bg-indigo-50 dark:hover:bg-white/20 border border-slate-200/80 dark:border-white/15 text-slate-700 dark:text-slate-200 transition-transform active:scale-95 cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            {/* Target Languages */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {QUICK_LANGS.map((code) => (
                <button
                  key={`tgt-${code}`}
                  type="button"
                  onClick={() => setTargetLang(code)}
                  className={`hidden sm:inline-flex px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    targetLang === code
                      ? 'bg-[#4E51C7] text-white font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10'
                  }`}
                >
                  {getLangName(code)}
                </button>
              ))}
              <select
                aria-label="Cílový jazyk"
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="ml-auto px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-[#23294A] border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-100 focus:outline-none cursor-pointer"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dual Panes */}
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200/70 dark:divide-white/10">
            {/* Source Pane */}
            <div className="p-5 sm:p-6 flex flex-col min-h-[260px]">
              <div className="relative flex-1 flex flex-col">
                <textarea
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value.slice(0, 4000))}
                  placeholder="Zadejte nebo vložte text k překladu..."
                  aria-label="Text k překladu"
                  className="w-full flex-1 min-h-[170px] bg-transparent text-base sm:text-lg leading-relaxed text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none resize-none pr-7"
                />
                {sourceText && (
                  <button
                    type="button"
                    onClick={() => {
                      setSourceText('');
                      setResult(null);
                      setError(null);
                    }}
                    aria-label="Vymazat text"
                    className="absolute top-0 right-0 p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={() =>
                    handleSpeak(
                      sourceText,
                      sourceLang === 'auto' ? result?.detectedLanguageCode || 'cs' : sourceLang
                    )
                  }
                  disabled={!sourceText.trim()}
                  title="Poslechnout"
                  className="p-2 rounded-xl text-slate-500 hover:text-[#4E51C7] hover:bg-indigo-50/70 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <span className="text-xs text-slate-400">{sourceText.length} / 4000</span>
              </div>
            </div>

            {/* Target Pane */}
            <div className="p-5 sm:p-6 flex flex-col min-h-[260px] bg-slate-50/60 dark:bg-white/[0.02]">
              <div className="flex-1">
                {loading && !result ? (
                  <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 pt-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#4E51C7]" />
                    Překládám text...
                  </div>
                ) : error ? (
                  <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
                ) : result ? (
                  <div>
                    <p
                      data-testid="raven-translation-output"
                      className="text-base sm:text-lg leading-relaxed text-slate-900 dark:text-white whitespace-pre-wrap"
                    >
                      {result.translatedText}
                    </p>
                    {result.pronunciation && (
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 italic">
                        Výslovnost: {result.pronunciation}
                      </p>
                    )}
                    {result.alternatives && result.alternatives.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-white/10">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                          Další varianty překladu
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {result.alternatives.map((alt, i) => (
                            <span
                              key={`${alt}-${i}`}
                              className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-white/10 border border-slate-200/80 dark:border-white/10 text-xs text-slate-700 dark:text-slate-200"
                            >
                              {alt}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {result.usageNote && (
                      <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 bg-indigo-50/70 dark:bg-indigo-500/15 rounded-xl px-3 py-2">
                        {result.usageNote}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-base text-slate-400 dark:text-slate-500">
                    Zde se automaticky zobrazí překlad…
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-200/60 dark:border-white/10">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleSpeak(result?.translatedText || '', targetLang)}
                    disabled={!result?.translatedText}
                    title="Poslechnout překlad"
                    className="p-2 rounded-xl text-slate-500 hover:text-[#4E51C7] hover:bg-indigo-50/70 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleStarCurrent}
                    disabled={!result?.translatedText}
                    title="Uložit do slovníčku"
                    className={`p-2 rounded-xl hover:bg-indigo-50/70 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer ${
                      currentSavedItem?.starred ? 'text-amber-500' : 'text-slate-500'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${currentSavedItem?.starred ? 'fill-current' : ''}`} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  disabled={!result?.translatedText}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-white/10 hover:bg-indigo-50 dark:hover:bg-white/20 border border-slate-200/80 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      Zkopírováno
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Kopírovat
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Example Chips */}
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <span className="text-xs text-slate-500 dark:text-slate-400">Vyzkoušejte:</span>
          {[
            'Dobrý den, jak se dnes máte?',
            'Prohlížeč Raven je rychlý a bez reklam.',
            'Where is the nearest train station?',
          ].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => setSourceText(sample)}
              className="px-3 py-1 rounded-full bg-white/75 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 border border-white/80 dark:border-white/10 text-xs text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              {sample}
            </button>
          ))}
        </div>

        {/* Saved Phrasebook & History */}
        <section className="mt-6 rounded-3xl bg-white/75 dark:bg-[#191E38]/75 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-xl shadow-indigo-950/5 p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHistoryTab('recent')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  historyTab === 'recent'
                    ? 'bg-[#4E51C7] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Nedávné ({savedList.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('starred')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  historyTab === 'starred'
                    ? 'bg-[#4E51C7] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10'
                }`}
              >
                <Star className="w-3.5 h-3.5" />
                Uložené fráze ({savedList.filter((i) => i.starred).length})
              </button>
            </div>
            {savedList.length > 0 && (
              <button
                type="button"
                onClick={() => setSavedList([])}
                className="text-xs text-slate-500 hover:text-rose-500 cursor-pointer"
              >
                Vymazat historii
              </button>
            )}
          </div>

          {displayedHistory.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              {historyTab === 'starred'
                ? 'Zatím jste neuložili žádné oblíbené fráze.'
                : 'Vaše nedávné překlady se automaticky zobrazí zde.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {displayedHistory.slice(0, 10).map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white/85 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 p-3.5 flex items-start justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSourceLang(item.sourceLang === 'auto' ? 'auto' : item.sourceLang);
                      setTargetLang(item.targetLang);
                      setSourceText(item.sourceText);
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-[11px] font-semibold text-[#4E51C7] dark:text-[#A9ADFF] mb-1">
                      {getLangName(item.sourceLang)} → {getLangName(item.targetLang)}
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white line-clamp-1">
                      {item.sourceText}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-1 mt-0.5">
                      {item.translatedText}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setSavedList((prev) =>
                          prev.map((x) => (x.id === item.id ? { ...x, starred: !x.starred } : x))
                        )
                      }
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        item.starred ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${item.starred ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSavedList((prev) => prev.filter((x) => x.id !== item.id))}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
