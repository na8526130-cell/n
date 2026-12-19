import {
  Copy,
  LayoutGrid,
  List,
  Play,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  formatCompactNumber,
  formatDurationRange,
  formatRemainingMinutes,
  getSlotProgress,
} from '../shared/abemaParser';
import type {
  AbemaSlot,
  ChannelCategory,
  VodSearchItem,
} from '../shared/types';
import { ThumbnailImage } from './ThumbnailImage';

type SortOption = 'views' | 'comments' | 'ending' | 'channel';
type RegionFilter = 'all' | 'global' | 'japan';
type ViewMode = 'grid' | 'table';

interface SearchCatalogProps {
  slots: AbemaSlot[];
  loading: boolean;
  error: string | null;
  updatedAt: string | null;
  hasVodToken: boolean;
  favorites: string[];
  onToggleFavorite: (channelId: string) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  category: ChannelCategory;
  onCategoryChange: (c: ChannelCategory) => void;
  regionFilter: RegionFilter;
  onRegionFilterChange: (r: RegionFilter) => void;
  onRefresh: () => void;
  onSelectSlot: (slot: AbemaSlot) => void;
  onCopy: (text: string, label: string) => void;
  onExtractDirect: (input: string) => void;
}

const CATEGORIES: ChannelCategory[] = [
  'all',
  'anime',
  'news',
  'drama',
  'variety',
  'sports',
  'movie',
  'other',
];

export function SearchCatalog({
  slots,
  loading,
  error,
  updatedAt,
  hasVodToken,
  favorites,
  onToggleFavorite,
  searchQuery,
  onSearchQueryChange,
  category,
  onCategoryChange,
  regionFilter,
  onRegionFilterChange,
  onRefresh,
  onSelectSlot,
  onCopy,
  onExtractDirect,
}: SearchCatalogProps) {
  const [sortBy, setSortBy] = useState<SortOption>('views');
  const [freeCatchupOnly, setFreeCatchupOnly] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  // Optional VOD API search state
  const [vodResults, setVodResults] = useState<VodSearchItem[] | null>(null);
  const [vodLoading, setVodLoading] = useState(false);
  const [vodMessage, setVodMessage] = useState<string | null>(null);

  const nowSec = Math.floor(Date.now() / 1000);

  const filteredSlots = useMemo(() => {
    const tokens = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const list = slots.filter((slot) => {
      if (favOnly && !favorites.includes(slot.channelId)) return false;
      if (category !== 'all' && slot.category !== category) return false;
      if (regionFilter === 'global' && slot.regionPolicyLinear !== 0) return false;
      if (regionFilter === 'japan' && slot.regionPolicyLinear !== 1) return false;
      if (freeCatchupOnly && (!slot.timeshiftFreeEndAt || slot.timeshiftFreeEndAt <= nowSec)) {
        return false;
      }
      if (tokens.length > 0) {
        const haystack = [
          slot.title,
          slot.channelName,
          slot.channelId,
          slot.highlight || '',
          slot.content || '',
          slot.hashtag || '',
          slot.programId || '',
          slot.seriesId || '',
          ...slot.casts,
        ]
          .join(' ')
          .toLowerCase();
        return tokens.every((tok) => haystack.includes(tok));
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'views') {
      sorted.sort((a, b) => b.viewCount - a.viewCount);
    } else if (sortBy === 'comments') {
      sorted.sort((a, b) => b.commentCount - a.commentCount);
    } else if (sortBy === 'ending') {
      sorted.sort((a, b) => (a.endAt || Number.MAX_SAFE_INTEGER) - (b.endAt || Number.MAX_SAFE_INTEGER));
    } else {
      sorted.sort((a, b) => a.channelName.localeCompare(b.channelName, 'ja'));
    }
    return sorted;
  }, [slots, favOnly, favorites, category, regionFilter, freeCatchupOnly, searchQuery, sortBy, nowSec]);

  const featuredSlot = useMemo(() => {
    if (slots.length === 0) return null;
    return [...slots].sort((a, b) => b.viewCount - a.viewCount)[0];
  }, [slots]);

  const favoriteSlots = useMemo(() => {
    if (favorites.length === 0) return [];
    return slots.filter((s) => favorites.includes(s.channelId));
  }, [slots, favorites]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: slots.length };
    for (const s of slots) {
      counts[s.category] = (counts[s.category] || 0) + 1;
    }
    return counts;
  }, [slots]);

  const runVodSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    setVodLoading(true);
    setVodMessage(null);
    setVodResults(null);
    try {
      const res = await fetch(`/api/vod-search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!data.ok) {
        setVodMessage(data.message || 'VOD検索を実行できませんでした。');
      } else {
        setVodResults(data.items || []);
        if ((data.items || []).length === 0) {
          setVodMessage('該当するVODエピソードは見つかりませんでした。');
        }
      }
    } catch {
      setVodMessage('VOD検索APIへの接続に失敗しました。');
    } finally {
      setVodLoading(false);
    }
  };

  const resetFilters = () => {
    onSearchQueryChange('');
    onCategoryChange('all');
    onRegionFilterChange('all');
    setFreeCatchupOnly(false);
    setFavOnly(false);
    setVodResults(null);
    setVodMessage(null);
  };

  const isUrlLike = /^https?:\/\/abema\.tv\//i.test(searchQuery.trim());
  const isDefaultView =
    !searchQuery.trim() && category === 'all' && regionFilter === 'all' && !freeCatchupOnly && !favOnly;

  const formattedUpdated = useMemo(() => {
    if (!updatedAt) return '';
    try {
      return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(updatedAt));
    } catch {
      return '';
    }
  }, [updatedAt]);

  return (
    <div className="space-y-6">
      {/* Main Search Bar */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                onSearchQueryChange(e.target.value);
                if (vodResults) setVodResults(null);
                if (vodMessage) setVodMessage(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && isUrlLike) {
                  onExtractDirect(searchQuery.trim());
                } else if (e.key === 'Enter' && hasVodToken && searchQuery.trim()) {
                  runVodSearch();
                }
              }}
              placeholder="番組名・チャンネル・出演者・ABEMA URLを検索..."
              aria-label="番組検索"
              className="h-11 w-full rounded-md border border-[#1F2630] bg-[#11161D] pl-10 pr-10 text-sm text-[#F1F5F9] placeholder-[#64748B] transition-colors focus:border-[#00D67D] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  onSearchQueryChange('');
                  setVodResults(null);
                  setVodMessage(null);
                }}
                aria-label="検索をクリア"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#F1F5F9] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isUrlLike ? (
              <button
                type="button"
                onClick={() => onExtractDirect(searchQuery.trim())}
                className="h-11 rounded-md bg-[#00D67D] px-5 text-sm font-semibold text-[#041A10] transition-colors hover:bg-[#00BF6F] whitespace-nowrap cursor-pointer"
              >
                URLから抽出
              </button>
            ) : hasVodToken && searchQuery.trim() ? (
              <button
                type="button"
                onClick={runVodSearch}
                disabled={vodLoading}
                className="h-11 rounded-md border border-[#2E3744] bg-[#171D26] px-4 text-sm font-medium text-[#F1F5F9] transition-colors hover:bg-[#1E2631] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {vodLoading ? 'VOD検索中...' : 'VODも検索'}
              </button>
            ) : null}

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              title={formattedUpdated ? `最終更新 ${formattedUpdated} JST` : '番組表を更新'}
              className="inline-flex h-11 items-center gap-1.5 rounded-md border border-[#1F2630] bg-[#11161D] px-3.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#2E3744] hover:bg-[#171D26] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              更新
            </button>
          </div>
        </div>
      </section>

      {/* Featured Live Pickup Banner (only on clean home state) */}
      {isDefaultView && featuredSlot && !loading && (
        <section
          aria-label="注目の放送中番組"
          onClick={() => onSelectSlot(featuredSlot)}
          className="group relative grid cursor-pointer grid-cols-1 overflow-hidden rounded-xl border border-[#1F2630] bg-[#11161D] transition-colors hover:border-[#2E3744] md:grid-cols-12 md:items-stretch"
        >
          <div className="relative aspect-video w-full overflow-hidden bg-[#0B0F14] md:col-span-7 md:aspect-auto md:min-h-[260px]">
            <ThumbnailImage
              src={featuredSlot.thumbnailUrl}
              alt={featuredSlot.title}
              channelName={featuredSlot.channelName}
              className="h-full w-full transition-transform duration-500 group-hover:scale-[1.03]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent md:bg-gradient-to-r md:from-transparent md:via-transparent md:to-[#11161D]" />
            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
              <div
                className="h-full bg-[#00D67D]"
                style={{ width: `${getSlotProgress(featuredSlot.startAt, featuredSlot.endAt, nowSec)}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col justify-center gap-4 p-5 sm:p-7 md:col-span-5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8]">
              <span className="font-medium text-[#00D67D]">注目ライブ</span>
              <span aria-hidden="true">·</span>
              <span>{featuredSlot.channelName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatDurationRange(featuredSlot.startAt, featuredSlot.endAt)}
              </span>
            </div>

            <h2 className="font-display text-xl font-bold leading-snug text-[#F1F5F9] sm:text-2xl [text-wrap:balance]">
              {featuredSlot.title}
            </h2>

            <div className="text-xs text-[#94A3B8] font-mono tabular-nums">
              視聴 {formatCompactNumber(featuredSlot.viewCount)}
              <span className="mx-1.5" aria-hidden="true">·</span>
              コメント {formatCompactNumber(featuredSlot.commentCount)}
              {formatRemainingMinutes(featuredSlot.endAt, nowSec) && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{formatRemainingMinutes(featuredSlot.endAt, nowSec)}</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectSlot(featuredSlot);
                }}
                className="inline-flex items-center gap-2 rounded-md bg-[#00D67D] px-4 py-2 text-xs font-semibold text-[#041A10] transition-colors hover:bg-[#00BF6F] cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                ウォッチ・抽出を開く
              </button>
              {featuredSlot.playback.hls && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopy(featuredSlot.playback.hls!, `${featuredSlot.channelName} HLS URL`);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2E3744] bg-[#171D26] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] hover:bg-[#222B38] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  m3u8コピー
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Favorites Quick Row */}
      {isDefaultView && favoriteSlots.length > 0 && (
        <section aria-label="お気に入りチャンネル" className="space-y-3">
          <h2 className="text-sm font-semibold text-[#F1F5F9]">お気に入りチャンネル</h2>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {favoriteSlots.map((slot) => (
              <button
                key={slot.id}
                type="button"
                onClick={() => onSelectSlot(slot)}
                className="group w-56 shrink-0 overflow-hidden rounded-lg border border-[#1F2630] bg-[#11161D] text-left transition-colors hover:border-[#2E3744] cursor-pointer"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-[#0B0F14]">
                  <ThumbnailImage
                    src={slot.thumbnailUrl}
                    alt={slot.title}
                    channelName={slot.channelName}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-x-0 bottom-0 h-0.5 bg-black/50">
                    <div
                      className="h-full bg-[#00D67D]"
                      style={{ width: `${getSlotProgress(slot.startAt, slot.endAt, nowSec)}%` }}
                    />
                  </div>
                </div>
                <div className="p-2.5 space-y-0.5">
                  <div className="truncate text-[11px] font-medium text-[#00D67D]">
                    {slot.channelName}
                  </div>
                  <div className="line-clamp-1 text-xs text-[#F1F5F9]">{slot.title}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Filter bar: Categories + secondary filters */}
      <div className="flex flex-col gap-3 border-b border-[#1F2630] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
          {CATEGORIES.map((cat) => {
            const active = category === cat && !favOnly;
            const count = categoryCounts[cat] || 0;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setFavOnly(false);
                  onCategoryChange(cat);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#00D67D]/15 text-[#00D67D]'
                    : 'text-[#94A3B8] hover:bg-[#171D26] hover:text-[#F1F5F9]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
                <span className="ml-1.5 font-mono tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
          {favorites.length > 0 && (
            <button
              type="button"
              onClick={() => setFavOnly((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                favOnly
                  ? 'bg-[#00D67D]/15 text-[#00D67D]'
                  : 'text-[#94A3B8] hover:bg-[#171D26] hover:text-[#F1F5F9]'
              }`}
            >
              <Star className={`h-3 w-3 ${favOnly ? 'fill-current' : ''}`} aria-hidden="true" />
              お気に入り
              <span className="ml-0.5 font-mono tabular-nums opacity-70">{favorites.length}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={regionFilter}
            onChange={(e) => onRegionFilterChange(e.target.value as RegionFilter)}
            aria-label="地域フィルター"
            className="h-8 rounded-md border border-[#1F2630] bg-[#11161D] px-2.5 text-xs text-[#E2E8F0] focus:border-[#00D67D] focus:outline-none cursor-pointer"
          >
            <option value="all">地域: すべて</option>
            <option value="global">海外視聴可のみ</option>
            <option value="japan">国内限定のみ</option>
          </select>

          <button
            type="button"
            onClick={() => setFreeCatchupOnly((v) => !v)}
            className={`h-8 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              freeCatchupOnly
                ? 'border-[#00D67D]/50 bg-[#00D67D]/10 text-[#00D67D]'
                : 'border-[#1F2630] bg-[#11161D] text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            無料見逃しあり
          </button>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="並び替え"
            className="h-8 rounded-md border border-[#1F2630] bg-[#11161D] px-2.5 text-xs text-[#E2E8F0] focus:border-[#00D67D] focus:outline-none cursor-pointer"
          >
            <option value="views">視聴数順</option>
            <option value="comments">コメント数順</option>
            <option value="ending">終了が近い順</option>
            <option value="channel">チャンネル順</option>
          </select>

          <div className="flex items-center rounded-md border border-[#1F2630] bg-[#11161D] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="グリッド表示"
              className={`rounded p-1.5 transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#1E2631] text-[#F1F5F9]'
                  : 'text-[#64748B] hover:text-[#F1F5F9]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="テーブル表示"
              className={`rounded p-1.5 transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-[#1E2631] text-[#F1F5F9]'
                  : 'text-[#64748B] hover:text-[#F1F5F9]'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Summary line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
        <div className="tabular-nums">
          該当 <span className="font-mono font-semibold text-[#F1F5F9]">{filteredSlots.length}</span> 件
          <span className="mx-1.5" aria-hidden="true">·</span>
          配信中 <span className="font-mono text-[#E2E8F0]">{slots.length}</span> ch
          {formattedUpdated && (
            <>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono">{formattedUpdated} JST 更新</span>
            </>
          )}
        </div>
        {!isDefaultView && (
          <button
            type="button"
            onClick={resetFilters}
            className="text-[#00D67D] hover:underline cursor-pointer"
          >
            条件をリセット
          </button>
        )}
      </div>

      {/* VOD Search feedback if triggered */}
      {(vodMessage || (vodResults && vodResults.length > 0)) && (
        <section className="rounded-lg border border-[#1F2630] bg-[#11161D] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">VOD検索結果</h2>
            <button
              type="button"
              onClick={() => {
                setVodResults(null);
                setVodMessage(null);
              }}
              className="text-xs text-[#64748B] hover:text-[#F1F5F9] cursor-pointer"
            >
              閉じる
            </button>
          </div>
          {vodMessage && <p className="text-xs text-[#94A3B8]">{vodMessage}</p>}
          {vodResults && vodResults.length > 0 && (
            <div className="divide-y divide-[#1F2630]">
              {vodResults.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[#F1F5F9]">
                      {item.seriesTitle ? `${item.seriesTitle} — ${item.title}` : item.title}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-[#94A3B8]">
                      <span className="font-mono">{item.id}</span>
                      {item.isFree && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#00D67D]">無料</span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onExtractDirect(item.abemaUrl)}
                    className="rounded-md border border-[#2E3744] bg-[#171D26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#222B38] shrink-0 cursor-pointer"
                  >
                    抽出
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Error state */}
      {error && (
        <div className="rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-5 text-sm text-red-200">
          <p>{error}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="mt-3 rounded-md border border-red-800/70 bg-red-900/40 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-900/60 cursor-pointer"
          >
            再読み込み
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && slots.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="overflow-hidden rounded-lg border border-[#1F2630] bg-[#11161D]"
            >
              <div className="aspect-video w-full animate-pulse bg-[#171D26]" />
              <div className="space-y-2.5 p-3.5">
                <div className="h-3 w-1/2 animate-pulse rounded bg-[#171D26]" />
                <div className="h-4 w-5/6 animate-pulse rounded bg-[#171D26]" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-[#171D26]" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredSlots.length === 0 ? (
        <div className="rounded-lg border border-[#1F2630] bg-[#11161D] px-6 py-12 text-center">
          <p className="text-sm font-medium text-[#E2E8F0]">
            条件に一致する番組が見つかりませんでした
          </p>
          <p className="mt-1.5 text-xs text-[#94A3B8]">
            キーワードを変更するか、フィルターをリセットしてください。ABEMAのURLを直接貼り付けて「抽出」することもできます。
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 rounded-md bg-[#00D67D] px-4 py-2 text-xs font-semibold text-[#041A10] hover:bg-[#00BF6F] cursor-pointer"
          >
            フィルターをリセット
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredSlots.map((slot) => {
            const isFav = favorites.includes(slot.channelId);
            const pct = getSlotProgress(slot.startAt, slot.endAt, nowSec);
            return (
              <article
                key={slot.id}
                onClick={() => onSelectSlot(slot)}
                className="group flex cursor-pointer flex-col overflow-hidden rounded-lg border border-[#1F2630] bg-[#11161D] transition-colors hover:border-[#2E3744] hover:bg-[#141A22]"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-[#0B0F14]">
                  <ThumbnailImage
                    src={slot.thumbnailUrl}
                    alt={slot.title}
                    channelName={slot.channelName}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 to-transparent" />
                  <div className="absolute bottom-2 right-2 font-mono text-[11px] font-medium tabular-nums text-[#F1F5F9]">
                    {formatDurationRange(slot.startAt, slot.endAt)}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(slot.channelId);
                    }}
                    aria-label={isFav ? 'お気に入り解除' : 'お気に入り登録'}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-[#F1F5F9] backdrop-blur-sm transition-colors hover:bg-black/80 cursor-pointer"
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${isFav ? 'fill-[#00D67D] text-[#00D67D]' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  <div className="absolute inset-x-0 bottom-0 h-0.5 bg-black/45">
                    <div className="h-full bg-[#00D67D]" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 truncate text-xs text-[#94A3B8]">
                      <span className="truncate font-medium text-[#CBD5E1]">{slot.channelName}</span>
                      {slot.regionPolicyLinear === 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#00D67D] shrink-0">海外可</span>
                        </>
                      )}
                    </div>
                    <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-[#F1F5F9] group-hover:text-white">
                      {slot.title}
                    </h2>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 text-xs text-[#64748B]">
                    <div className="truncate font-mono tabular-nums">
                      視聴 {formatCompactNumber(slot.viewCount)}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      コメント {formatCompactNumber(slot.commentCount)}
                    </div>

                    {slot.playback.hls && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopy(slot.playback.hls!, `${slot.channelName} HLS URL`);
                        }}
                        title="HLS (m3u8) URLをコピー"
                        className="inline-flex items-center gap-1 rounded border border-[#1F2630] bg-[#0B0F14] px-2 py-1 font-mono text-[11px] text-[#94A3B8] transition-colors hover:border-[#2E3744] hover:text-[#00D67D] shrink-0 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        m3u8
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* High-density Table View */
        <div className="overflow-x-auto rounded-lg border border-[#1F2630] bg-[#11161D]">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1F2630] bg-[#0D1117] text-[#94A3B8]">
                <th className="w-10 px-3 py-2.5 text-center font-medium">★</th>
                <th className="px-4 py-2.5 font-medium">チャンネル</th>
                <th className="px-4 py-2.5 font-medium">番組タイトル</th>
                <th className="px-4 py-2.5 font-medium">時間</th>
                <th className="px-4 py-2.5 font-medium text-right">視聴数</th>
                <th className="px-4 py-2.5 font-medium">地域</th>
                <th className="px-4 py-2.5 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2630]">
              {filteredSlots.map((slot) => {
                const isFav = favorites.includes(slot.channelId);
                return (
                  <tr
                    key={slot.id}
                    onClick={() => onSelectSlot(slot)}
                    className="cursor-pointer transition-colors hover:bg-[#171D26]"
                  >
                    <td className="px-3 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(slot.channelId);
                        }}
                        aria-label={isFav ? 'お気に入り解除' : 'お気に入り登録'}
                        className="text-[#64748B] hover:text-[#00D67D] cursor-pointer"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${isFav ? 'fill-[#00D67D] text-[#00D67D]' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-2.5 font-medium text-[#CBD5E1]">
                      {slot.channelName}
                    </td>
                    <td className="max-w-[340px] truncate px-4 py-2.5 text-[#F1F5F9]">
                      {slot.title}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono tabular-nums text-[#94A3B8]">
                      {formatDurationRange(slot.startAt, slot.endAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums text-[#E2E8F0]">
                      {formatCompactNumber(slot.viewCount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[#94A3B8]">
                      {slot.regionPolicyLinear === 0 ? (
                        <span className="text-[#00D67D]">海外可</span>
                      ) : (
                        <span>国内限定</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {slot.playback.hls && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCopy(slot.playback.hls!, `${slot.channelName} HLS URL`);
                            }}
                            className="rounded border border-[#2E3744] bg-[#0B0F14] px-2.5 py-1 font-mono text-[11px] text-[#E2E8F0] hover:border-[#00D67D]/60 hover:text-[#00D67D] cursor-pointer"
                          >
                            HLSコピー
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectSlot(slot);
                          }}
                          className="rounded bg-[#00D67D]/15 px-2.5 py-1 text-[11px] font-medium text-[#00D67D] hover:bg-[#00D67D]/25 cursor-pointer"
                        >
                          開く
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
