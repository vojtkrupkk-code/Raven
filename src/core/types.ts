export type SearchCategory = 'all' | 'images' | 'videos' | 'news' | 'maps' | 'shopping' | 'web';

export type ThemeMode = 'light' | 'dark' | 'system';

export type WallpaperPreset = string;

export type AccentTheme = 'indigo' | 'ocean' | 'emerald' | 'rose' | 'amber' | 'slate';

export type FontScaleOption = 'small' | 'normal' | 'large';

export type StartupBehavior = 'home' | 'restore-last' | 'raven-ai';

export type SearchEngineOption = 'raven-hybrid' | 'raven-wikipedia' | 'google' | 'seznam' | 'duckduckgo';

export type SettingsSection =
  | 'account'
  | 'appearance'
  | 'search'
  | 'home'
  | 'bookmarks'
  | 'history'
  | 'privacy'
  | 'shortcuts'
  | 'downloads'
  | 'desktop';

export interface TabHistoryEntry {
  url: string;
  title: string;
}

export interface BrowserTab {
  id: string;
  entries: TabHistoryEntry[];
  currentIndex: number;
  isAnonymous: boolean;
  isLoading: boolean;
  reloadNonce: number;
  phishingBypassedUrls: string[];
  pinned?: boolean;
  muted?: boolean;
}

export interface ReadingListItem {
  id: string;
  title: string;
  url: string;
  addedAt: number;
  read?: boolean;
}

export interface FavoriteService {
  id: string;
  name: string;
  url: string;
  category: 'mail' | 'media' | 'maps' | 'custom';
  isDefault?: boolean;
}

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  folder: string;
  createdAt: number;
}

export interface HistoryRecord {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

export interface DownloadItem {
  id: string;
  filename: string;
  url: string;
  sizeBytes: number;
  status: 'completed' | 'in_progress' | 'cancelled';
  startedAt: number;
  mimeType: string;
  hasLocalFile?: boolean;
}

export type PermissionPolicy = 'ask' | 'block' | 'allow';

export interface SitePermissions {
  location: PermissionPolicy;
  camera: PermissionPolicy;
  microphone: PermissionPolicy;
  notifications: PermissionPolicy;
  popups: 'block' | 'allow';
}

export interface WeatherLocationPref {
  name: string;
  country?: string;
  lat: number;
  lon: number;
  isAutoDetected?: boolean;
}

export interface BrowserSettings {
  theme: ThemeMode;
  accent?: AccentTheme;
  fontScale?: FontScaleOption;
  wallpaper?: WallpaperPreset;
  customWallpaperUrl?: string;
  weatherCity?: string;
  weatherLocation?: WeatherLocationPref;
  showWeatherOnHome?: boolean;
  showAppLauncherOnHome?: boolean;
  showAiOverview?: boolean;
  safeSearch?: boolean;
  openSearchResultsInNewTab?: boolean;
  startupBehavior?: StartupBehavior;
  homeWidgets?: string[];
  zoomLevel?: number;
  showSidebar?: boolean;
  showBookmarksBar: boolean;
  compactChrome: boolean;
  searchEngine: SearchEngineOption;
  enableSuggestions: boolean;
  homeUrl: string;
  showFavoritesOnHome: boolean;
  showSloganOnHome: boolean;
  stripTrackingParams: boolean;
  blockTrackers: boolean;
  phishingProtection: boolean;
  blockPopups: boolean;
  clearHistoryOnExit: boolean;
  cookiesPolicy: 'block-third-party' | 'standard' | 'block-all';
  permissions: SitePermissions;
}

export interface PrivacyStats {
  trackingParamsStripped: number;
  trackersBlocked: number;
  phishingWarningsShown: number;
}

export interface BrowserState {
  tabs: BrowserTab[];
  activeTabId: string;
  favorites: FavoriteService[];
  bookmarks: Bookmark[];
  readingList?: ReadingListItem[];
  history: HistoryRecord[];
  downloads: DownloadItem[];
  settings: BrowserSettings;
  privacyStats: PrivacyStats;
}

export type SecurityLevel = 'internal' | 'secure' | 'insecure' | 'phishing' | 'invalid';

export interface SecurityAssessment {
  level: SecurityLevel;
  label: string;
  detail: string;
  reasons: string[];
  hostname: string;
}

export interface WebSearchResult {
  id: string;
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
  source: string;
  publishedAt?: string;
}

export interface ImageSearchResult {
  id: string;
  title: string;
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl: string;
  width?: number;
  height?: number;
  source: string;
}

export interface MapSearchResult {
  id: string;
  name: string;
  displayName: string;
  lat: number;
  lon: number;
  boundingBox?: [number, number, number, number];
  category?: string;
  osmUrl: string;
  googleMapsUrl: string;
}

export interface SummarySource {
  title: string;
  url: string;
  displayUrl: string;
}

export interface KnowledgePanelData {
  title: string;
  subtitle?: string;
  description: string;
  imageUrl?: string;
  wikiUrl?: string;
  facts: Array<{ label: string; value: string }>;
}

export interface NewsCardItem {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt?: string;
  thumbnailUrl?: string;
}

export interface ProductCardItem {
  id: string;
  title: string;
  url: string;
  shopName: string;
  displayUrl: string;
  priceText?: string;
  snippet?: string;
  thumbnailUrl?: string;
  isComparator?: boolean;
}

export type NeutralNewsCategory =
  | 'all'
  | 'svet'
  | 'veda'
  | 'doprava'
  | 'sport'
  | 'kultura'
  | 'priroda'
  | 'cestovani';

export interface NeutralNewsItem {
  id: string;
  title: string;
  url: string;
  source: string;
  category: Exclude<NeutralNewsCategory, 'all'>;
  publishedAt: string;
  publishedTimestamp: number;
  relativeTime: string;
  snippet?: string;
  thumbnailUrl?: string;
}

export interface NeutralNewsResponse {
  items: NeutralNewsItem[];
  category: NeutralNewsCategory;
  sources: string[];
  updatedAt: number;
  filteredOutCount: number;
}

export interface SearchResponse {
  query: string;
  category: SearchCategory;
  providerUsed: string;
  elapsedMs: number;
  summary?: string;
  summaryTitle?: string;
  summaryPoints?: string[];
  summarySources?: SummarySource[];
  knowledgePanel?: KnowledgePanelData;
  newsCards?: NewsCardItem[];
  productCards?: ProductCardItem[];
  previewImages?: ImageSearchResult[];
  relatedQueries?: string[];
  results: WebSearchResult[];
  images?: ImageSearchResult[];
  maps?: MapSearchResult[];
  page?: number;
  hasMore?: boolean;
  totalEstimate?: string;
  notice?: string;
}

export interface SuggestionItem {
  text: string;
  source: 'live' | 'wikipedia' | 'bookmark' | 'history';
  url?: string;
}

export interface UrlInspectionResult {
  url: string;
  finalUrl: string;
  protocol: string;
  title: string;
  description: string;
  embeddable: boolean;
  proxyable?: boolean;
  embedBlockedReason?: string;
  statusCode?: number;
  reachable: boolean;
}

export interface ReaderViewBlock {
  type: 'h2' | 'h3' | 'p' | 'li';
  text: string;
}

export interface ReaderViewLink {
  text: string;
  url: string;
}

export interface ReaderViewResponse {
  url: string;
  finalUrl: string;
  siteName: string;
  title: string;
  description: string;
  heroImage?: string;
  blocks: ReaderViewBlock[];
  links: ReaderViewLink[];
  wordCount: number;
  isAuthRestricted?: boolean;
  reason?: string;
}
