import {
  Bookmark,
  Clock,
  Download,
  Home,
  Mail,
  Newspaper,
  PanelLeft,
  Settings,
  Sun,
} from 'lucide-react';
import {
  RAVEN_BOOKMARKS_URL,
  RAVEN_DOWNLOADS_URL,
  RAVEN_HISTORY_URL,
  RAVEN_HOME_URL,
  RAVEN_MAIL_URL,
  RAVEN_NEWS_URL,
  RAVEN_SETTINGS_URL,
} from '../core/urlUtils';
import { RavenLogo } from './RavenLogo';

interface AppSidebarProps {
  currentUrl: string;
  isDark: boolean;
  sidePanelOpen: boolean;
  onNavigate: (url: string, title?: string) => void;
  onToggleTheme: () => void;
  onToggleSidePanel: () => void;
}

export function AppSidebar({
  currentUrl,
  isDark,
  sidePanelOpen,
  onNavigate,
  onToggleTheme,
  onToggleSidePanel,
}: AppSidebarProps) {
  const isHome = currentUrl === RAVEN_HOME_URL;
  const isNews = currentUrl.startsWith(RAVEN_NEWS_URL);
  const isMail = currentUrl.startsWith(RAVEN_MAIL_URL);
  const isHistory = currentUrl.includes('section=history');
  const isBookmarks = currentUrl.includes('section=bookmarks');
  const isDownloads = currentUrl.includes('section=downloads');
  const isSettings =
    currentUrl.startsWith(RAVEN_SETTINGS_URL) && !isHistory && !isBookmarks && !isDownloads;

  const items = [
    { id: 'home', label: 'Domů', icon: Home, active: isHome, onClick: () => onNavigate(RAVEN_HOME_URL) },
    { id: 'mail', label: 'Gmail', icon: Mail, active: isMail, onClick: () => onNavigate(RAVEN_MAIL_URL, 'Gmail') },
    { id: 'news', label: 'Zprávy', icon: Newspaper, active: isNews, onClick: () => onNavigate(RAVEN_NEWS_URL, 'Zprávy') },
    { id: 'history', label: 'Historie', icon: Clock, active: isHistory, onClick: () => onNavigate(RAVEN_HISTORY_URL) },
    { id: 'bookmarks', label: 'Záložky', icon: Bookmark, active: isBookmarks, onClick: () => onNavigate(RAVEN_BOOKMARKS_URL) },
    { id: 'downloads', label: 'Stahování', icon: Download, active: isDownloads, onClick: () => onNavigate(RAVEN_DOWNLOADS_URL) },
    { id: 'panel', label: 'Postranní panel', icon: PanelLeft, active: sidePanelOpen, onClick: onToggleSidePanel },
    { id: 'settings', label: 'Nastavení', icon: Settings, active: isSettings, onClick: () => onNavigate(RAVEN_SETTINGS_URL) },
  ];

  return (
    <aside
      aria-label="Hlavní navigace prohlížeče"
      className="hidden sm:flex w-[60px] shrink-0 flex-col items-center justify-between py-3.5 bg-white/80 dark:bg-[#131126] border-r border-slate-200/80 dark:border-white/8 select-none z-30"
    >
      {/* Top Raven Emblem */}
      <div className="flex flex-col items-center gap-6 w-full">
        <button
          type="button"
          onClick={() => onNavigate(RAVEN_HOME_URL)}
          aria-label="Raven — Domovská stránka"
          title="Raven — Domů"
          className="w-10 h-10 rounded-xl inline-flex items-center justify-center hover:bg-slate-900/5 dark:hover:bg-white/8 transition-colors cursor-pointer"
        >
          <RavenLogo className="w-7 h-7 text-[#2A2454] dark:text-[#E9E6FF]" />
        </button>

        {/* Vertical Icon Rail */}
        <nav className="flex flex-col items-center gap-2 w-full px-2">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-label={item.label}
                aria-current={item.active ? 'page' : undefined}
                title={item.label}
                className={`w-10 h-10 rounded-[12px] inline-flex items-center justify-center transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                  item.active
                    ? 'bg-[#5B4CE6] text-white shadow-[0_6px_18px_rgba(91,76,230,0.42)]'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-900/6 dark:text-[#9D98BD] dark:hover:text-white dark:hover:bg-white/8'
                }`}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={item.active ? 2.1 : 1.75} />
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Theme Toggle Switch (matching screenshot pill switch) */}
      <div className="flex flex-col items-center gap-2 pb-1">
        <button
          type="button"
          onClick={onToggleTheme}
          role="switch"
          aria-checked={isDark}
          aria-label={isDark ? 'Přepnout na světlý režim' : 'Přepnout na tmavý režim'}
          title={isDark ? 'Tmavý režim (kliknutím přepnete na světlý)' : 'Světlý režim (kliknutím přepnete na tmavý)'}
          className="flex flex-col items-center gap-1.5 group cursor-pointer focus-visible:outline-none"
        >
          <Sun className="w-3.5 h-3.5 text-slate-500 dark:text-[#9D98BD] group-hover:text-slate-900 dark:group-hover:text-white transition-colors" />
          <span
            className={`relative w-8 h-[18px] rounded-full transition-colors ${
              isDark ? 'bg-[#5B4CE6]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white shadow-xs transition-transform duration-150 ${
                isDark ? 'left-[16px]' : 'left-[2px]'
              }`}
            />
          </span>
        </button>
      </div>
    </aside>
  );
}
