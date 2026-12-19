export type SearchCategory = 'all' | 'images' | 'videos' | 'news' | 'maps' | 'shopping' | 'web';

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
  boundingBox?: [number, number, number, number]; // [south, north, west, east]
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
  source: 'live' | 'wikipedia';
}

export interface SearchProviderAdapter {
  readonly id: string;
  readonly label: string;
  isAvailable(): boolean;
  search(query: string, category: SearchCategory): Promise<Partial<SearchResponse>>;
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
