/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ExtractorView } from './components/ExtractorView';
import { Header, type ActiveTab } from './components/Header';
import { M3u8Analyzer } from './components/M3u8Analyzer';
import { SearchCatalog } from './components/SearchCatalog';
import { Toast } from './components/Toast';
import { WatchView } from './components/WatchView';
import { WorkerSettings } from './components/WorkerSettings';
import { buildCliCommands } from './shared/abemaParser';
import {
  loadWorkerConfig,
  saveWorkerConfig,
  type WorkerConfig,
} from './shared/workerConfig';
import type {
  AbemaChannel,
  AbemaSlot,
  CatalogResponse,
  ChannelCategory,
  ExtractedStreamItem,
} from './shared/types';

const HISTORY_STORAGE_KEY = 'abema_stream_extract_history_v1';
const FAVORITES_STORAGE_KEY = 'abema_favorite_channels_v1';
const MAX_HISTORY_ITEMS = 25;

function loadJsonArray<T>(key: string, maxItems?: number): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return maxItems ? parsed.slice(0, maxItems) : parsed;
  } catch {
    return [];
  }
}

function saveJsonArray<T>(key: string, items: T[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function slotToExtractedItem(slot: AbemaSlot): ExtractedStreamItem {
  return {
    id: `slot_${slot.id}`,
    kind: 'slot',
    title: slot.title,
    subtitle: slot.channelName,
    channelId: slot.channelId,
    channelName: slot.channelName,
    slotId: slot.id,
    programId: slot.programId,
    seriesId: slot.seriesId,
    abemaUrl: slot.abemaUrl,
    thumbnailUrl: slot.thumbnailUrl,
    startAt: slot.startAt,
    endAt: slot.endAt,
    timeshiftFreeEndAt: slot.timeshiftFreeEndAt,
    regionPolicy: slot.regionPolicyLinear,
    highlight: slot.highlight,
    content: slot.content,
    casts: slot.casts,
    crews: slot.crews,
    copyrights: slot.copyrights,
    viewCount: slot.viewCount,
    commentCount: slot.commentCount,
    playback: slot.playback,
    commands: buildCliCommands({
      abemaUrl: slot.abemaUrl,
      hlsUrl: slot.playback.hls,
      outputName: `${slot.channelId}_${slot.id}`,
    }),
    extractedAt: new Date().toISOString(),
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('search');

  // Live catalog state
  const [channels, setChannels] = useState<AbemaChannel[]>([]);
  const [slots, setSlots] = useState<AbemaSlot[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [hasVodToken, setHasVodToken] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Shared search/filter state (used by M3U export too)
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<ChannelCategory>('all');
  const [regionFilter, setRegionFilter] = useState<'all' | 'global' | 'japan'>('all');

  // Watch / Favorites / Extractor / Analyzer state
  const [activeWatchSlot, setActiveWatchSlot] = useState<AbemaSlot | null>(null);
  const [favorites, setFavorites] = useState<string[]>(() =>
    loadJsonArray<string>(FAVORITES_STORAGE_KEY)
  );
  const [extractedItem, setExtractedItem] = useState<ExtractedStreamItem | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [history, setHistory] = useState<ExtractedStreamItem[]>(() =>
    loadJsonArray<ExtractedStreamItem>(HISTORY_STORAGE_KEY, MAX_HISTORY_ITEMS)
  );
  const [analyzerUrl, setAnalyzerUrl] = useState('');
  const [workerConfig, setWorkerConfig] = useState<WorkerConfig>(() => loadWorkerConfig());

  const effectiveWorkerUrl =
    workerConfig.enabled && workerConfig.baseUrl ? workerConfig.baseUrl : undefined;

  // Toast notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  const handleCopy = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(`${label} をコピーしました`);
      } catch {
        showToast('クリップボードへのコピーに失敗しました');
      }
    },
    [showToast]
  );

  const handleToggleFavorite = useCallback(
    (channelId: string) => {
      setFavorites((prev) => {
        const exists = prev.includes(channelId);
        const next = exists ? prev.filter((id) => id !== channelId) : [channelId, ...prev];
        saveJsonArray(FAVORITES_STORAGE_KEY, next);
        showToast(exists ? 'お気に入りを解除しました' : 'お気に入りに追加しました');
        return next;
      });
    },
    [showToast]
  );

  const fetchCatalog = useCallback(async (force = false) => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await fetch(force ? '/api/catalog?refresh=1' : '/api/catalog');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || `取得エラー (HTTP ${res.status})`);
      }
      const catalog = data as CatalogResponse;
      const nextSlots = catalog.slots || [];
      setChannels(catalog.channels || []);
      setSlots(nextSlots);
      setUpdatedAt(catalog.updatedAt || null);
      setHasVodToken(Boolean(catalog.hasVodToken));
      setActiveWatchSlot((prev) => {
        if (!prev) return nextSlots[0] || null;
        return nextSlots.find((s) => s.channelId === prev.channelId) || prev;
      });
    } catch (err) {
      setCatalogError(
        err instanceof Error ? err.message : 'ABEMAデータの取得に失敗しました。'
      );
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog(false);
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [fetchCatalog]);

  const pushHistory = useCallback((item: ExtractedStreamItem) => {
    setHistory((prev) => {
      const filtered = prev.filter(
        (existing) => !(existing.id === item.id && existing.abemaUrl === item.abemaUrl)
      );
      const next = [item, ...filtered].slice(0, MAX_HISTORY_ITEMS);
      saveJsonArray(HISTORY_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const handleSelectSlot = useCallback(
    (slot: AbemaSlot) => {
      setActiveWatchSlot(slot);
      setExtractedItem(slotToExtractedItem(slot));
      pushHistory(slotToExtractedItem(slot));
      setActiveTab('watch');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushHistory]
  );

  const handleExtract = useCallback(
    async (input: string): Promise<ExtractedStreamItem | null> => {
      setExtracting(true);
      setExtractError(null);
      try {
        const res = await fetch('/api/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setExtractError(data.message || 'ストリームの抽出に失敗しました。');
          return null;
        }
        const item = data.item as ExtractedStreamItem;
        setExtractedItem(item);
        pushHistory(item);
        showToast('ストリーム情報を抽出しました');
        return item;
      } catch {
        setExtractError('抽出APIへの接続に失敗しました。');
        return null;
      } finally {
        setExtracting(false);
      }
    },
    [pushHistory, showToast]
  );

  const handleExtractFromSearch = useCallback(
    async (input: string) => {
      setActiveTab('extract');
      await handleExtract(input);
    },
    [handleExtract]
  );

  const handleOpenAnalyzer = useCallback((url: string) => {
    setAnalyzerUrl(url);
    setActiveTab('analyzer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleExportM3u = useCallback(() => {
    const params = new URLSearchParams();
    if (category !== 'all') params.set('category', category);
    if (regionFilter !== 'all') params.set('region', regionFilter);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    const qs = params.toString();
    const url = `/api/export/m3u${qs ? `?${qs}` : ''}`;

    const a = document.createElement('a');
    a.href = url;
    a.download = `abema_${category}.m3u`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('M3Uプレイリストを書き出しました');
  }, [category, regionFilter, searchQuery, showToast]);

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    saveJsonArray(HISTORY_STORAGE_KEY, []);
    showToast('抽出履歴を消去しました');
  }, [showToast]);

  const handleSaveWorkerConfig = useCallback(
    (next: WorkerConfig) => {
      setWorkerConfig(next);
      saveWorkerConfig(next);
      showToast(
        next.enabled && next.baseUrl
          ? 'Worker 中継設定を保存して有効化しました'
          : 'Worker 中継設定を保存しました'
      );
    },
    [showToast]
  );

  return (
    <div className="min-h-screen bg-[#090C10] text-[#F1F5F9] flex flex-col">
      <Header
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onExportM3u={handleExportM3u}
        workerEnabled={Boolean(effectiveWorkerUrl)}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3.5 py-5 sm:px-6 sm:py-7 lg:px-8">
        {activeTab === 'search' && (
          <SearchCatalog
            slots={slots}
            loading={catalogLoading}
            error={catalogError}
            updatedAt={updatedAt}
            hasVodToken={hasVodToken}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            category={category}
            onCategoryChange={setCategory}
            regionFilter={regionFilter}
            onRegionFilterChange={setRegionFilter}
            onRefresh={() => fetchCatalog(true)}
            onSelectSlot={handleSelectSlot}
            onCopy={handleCopy}
            onExtractDirect={handleExtractFromSearch}
          />
        )}

        {activeTab === 'watch' && (
          <WatchView
            slots={slots}
            activeSlot={activeWatchSlot}
            favorites={favorites}
            workerBaseUrl={effectiveWorkerUrl}
            onToggleFavorite={handleToggleFavorite}
            onSelectSlot={handleSelectSlot}
            onCopy={handleCopy}
            onOpenAnalyzer={handleOpenAnalyzer}
          />
        )}

        {activeTab === 'extract' && (
          <ExtractorView
            sampleChannels={channels}
            history={history}
            workerBaseUrl={effectiveWorkerUrl}
            onClearHistory={handleClearHistory}
            onExtract={handleExtract}
            extracting={extracting}
            extractError={extractError}
            currentItem={extractedItem}
            onSelectHistoryItem={(item) => {
              setExtractedItem(item);
              setExtractError(null);
            }}
            onCopy={handleCopy}
            onOpenAnalyzer={handleOpenAnalyzer}
          />
        )}

        {activeTab === 'analyzer' && (
          <M3u8Analyzer
            initialUrl={analyzerUrl}
            workerBaseUrl={effectiveWorkerUrl}
            onCopy={handleCopy}
          />
        )}

        {activeTab === 'worker' && (
          <WorkerSettings
            config={workerConfig}
            onSaveConfig={handleSaveWorkerConfig}
            onCopy={handleCopy}
          />
        )}
      </main>

      <footer className="border-t border-[#1F2630] bg-[#090C10]">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-2 px-4 py-5 text-xs text-[#64748B] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span>既定では外部中継サーバーを使用しません。「Worker設定」からご自身の Cloudflare Worker を接続できます。</span>
          <span>非公式ツールです。ABEMAの利用規約・各配信条件を遵守してご利用ください。</span>
        </div>
      </footer>

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
