import { useEffect, useMemo, useState } from 'react';
import { Check, Image as ImageIcon, Search, Upload, X } from 'lucide-react';
import twilightLakeImg from '../assets/images/raven_twilight_lake_1797070491748.jpg';
import {
  WALLPAPER_CATEGORY_LABELS,
  WALLPAPER_LIBRARY,
  type WallpaperCategory,
  type WallpaperItem,
} from '../data/wallpapers';

interface WallpaperLibraryModalProps {
  activeWallpaperId: string;
  customWallpaperUrl?: string;
  onSelectWallpaper: (id: string) => void;
  onSetCustomWallpaper: (url: string) => void;
  onClose: () => void;
}

export function WallpaperLibraryModal({
  activeWallpaperId,
  customWallpaperUrl,
  onSelectWallpaper,
  onSetCustomWallpaper,
  onClose,
}: WallpaperLibraryModalProps) {
  const [category, setCategory] = useState<WallpaperCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [customInput, setCustomInput] = useState(customWallpaperUrl || '');
  const [customError, setCustomError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return WALLPAPER_LIBRARY.filter((w) => {
      if (category !== 'all' && w.category !== category) return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.subtitle.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const handleApplyCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customInput.trim();
    if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('data:image/')) {
      setCustomError('Zadejte platnou HTTPS adresu obrázku nebo nahrajte soubor z počítače.');
      return;
    }
    setCustomError(null);
    onSetCustomWallpaper(trimmed);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setCustomError('Vyberte prosím obrázek (JPG, PNG, WebP).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setCustomError('Obrázek je příliš velký (maximum je 4 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomError(null);
        setCustomInput('');
        onSetCustomWallpaper(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const renderCardPreview = (item: WallpaperItem) => {
    if (item.kind === 'builtin-lake') {
      return (
        <img
          src={twilightLakeImg}
          alt={item.name}
          className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
        />
      );
    }
    if (item.kind === 'photo' && item.imageUrl) {
      return (
        <img
          src={item.imageUrl}
          alt={item.name}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
        />
      );
    }
    return null;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Knihovna tapet Plocha snů"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1040px] max-h-[88vh] flex flex-col rounded-3xl overflow-hidden bg-white/94 dark:bg-[#13172B]/96 backdrop-blur-2xl border border-white/70 dark:border-white/15 shadow-2xl text-[#1B1D30] dark:text-slate-100"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-indigo-500/15 text-[#4338CA] dark:text-indigo-300 inline-flex items-center justify-center shrink-0">
              <ImageIcon className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-semibold leading-tight">
                Plocha snů — Knihovna tapet
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Vyberte si ze {WALLPAPER_LIBRARY.length} pečlivě vybraných tapet, přechodů a barev nebo nahrajte vlastní
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Hledat tapetu…"
                aria-label="Hledat tapetu"
                className="h-9 w-[190px] sm:w-[230px] pl-9 pr-3 rounded-full bg-slate-100/90 dark:bg-white/10 border border-slate-200/80 dark:border-white/15 text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Zavřít knihovnu tapet"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="px-6 py-3 border-b border-slate-200/60 dark:border-white/10 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {WALLPAPER_CATEGORY_LABELS.map((cat) => {
            const count =
              cat.id === 'all'
                ? WALLPAPER_LIBRARY.length
                : WALLPAPER_LIBRARY.filter((w) => w.category === cat.id).length;
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active
                    ? 'bg-[#4338CA] text-white shadow-xs'
                    : 'bg-slate-100/90 dark:bg-white/8 text-slate-700 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-white/14'
                }`}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Wallpaper Grid */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Custom URL / Upload Strip */}
          <form
            onSubmit={handleApplyCustomUrl}
            className="mb-6 p-4 rounded-2xl bg-slate-100/80 dark:bg-white/6 border border-slate-200/70 dark:border-white/10 flex flex-wrap items-center gap-2.5"
          >
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-white/10 border border-slate-200/90 dark:border-white/15 hover:border-indigo-400 text-xs font-medium cursor-pointer transition shrink-0">
              <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-300" />
              <span>Nahrát vlastní obrázek</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="Nebo vložte HTTPS adresu vlastního obrázku…"
              className="flex-1 min-w-[200px] h-9 px-3.5 rounded-xl bg-white dark:bg-[#0D1122] border border-slate-200 dark:border-white/15 text-xs focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              className="h-9 px-4 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-xs font-medium transition cursor-pointer shrink-0"
            >
              Použít URL
            </button>
            {customError && (
              <p className="w-full text-xs text-red-600 dark:text-red-400 mt-0.5">{customError}</p>
            )}
          </form>

          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Žádná tapeta neodpovídá hledání „{search}“.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {filtered.map((item) => {
                const isSelected = activeWallpaperId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectWallpaper(item.id)}
                    className={`group relative text-left rounded-2xl overflow-hidden border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      isSelected
                        ? 'border-[#4338CA] ring-2 ring-[#4338CA]/40 shadow-md'
                        : 'border-slate-200/80 dark:border-white/12 hover:border-indigo-400/70'
                    }`}
                  >
                    <div
                      className="aspect-[16/10] w-full overflow-hidden relative"
                      style={{ background: item.cssBackground }}
                    >
                      {renderCardPreview(item)}
                      {isSelected && (
                        <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#4338CA] text-white inline-flex items-center justify-center shadow-md">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                    <div className="px-3 py-2 bg-white/90 dark:bg-[#191E36]">
                      <div className="text-xs font-semibold truncate">{item.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
